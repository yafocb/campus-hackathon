/*
 * 통합 테스트. 실제로 띄운 wrangler dev에 진짜 WebSocket으로 붙어서 확인한다.
 * 작은 정원으로 띄운 인스턴스를 쓴다 (ISLAND_CAP=3, MAX_ISLANDS=2, TEAM_CAP=2).
 *
 *   # 터미널 1
 *   npx wrangler dev --port 8788 --var ISLAND_CAP:3 --var MAX_ISLANDS:2 --var TEAM_CAP:2
 *   # 터미널 2
 *   npm run test:integration            (ROOM_WS로 주소를 바꿀 수 있다)
 *
 * 확인: 이동 전달 / 나감 / 재접속 중복 방지 / 섬 넘침과 빈자리 채우기 / 팀 가득 참 /
 *       잘못된 입력 막기(다른 사람은 정상) / 허용하지 않은 주소 거부 / 조용한 끊김(30초).
 */
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { PROTOCOL_VERSION, RoomClient, type Look } from '../../room-client/index.ts'
import { makeNodeWS, rawWS } from './nodews.ts'

const BASE = process.env.ROOM_WS ?? 'ws://localhost:8788'
const ORIGIN = 'http://localhost:5174'
const WS = makeNodeWS(ORIGIN)
const look: Look = { suit: 'varsity' }

let passed = 0
let failed = 0
const results: string[] = []
async function scenario(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    passed++
    results.push(`  ✔ ${name}`)
    console.log(`✔ ${name}`)
  } catch (e) {
    failed++
    results.push(`  ✗ ${name} — ${(e as Error).message}`)
    console.error(`✗ ${name}\n   ${(e as Error).message}`)
  }
}

const mk = (target: { kind: 'island' | 'team'; code?: string }, nick: string, uid?: string) =>
  new RoomClient({ url: BASE, target, nick, look, uid, WebSocketImpl: WS })

async function until(cond: () => boolean, ms = 5000, label = 'condition'): Promise<void> {
  const t0 = Date.now()
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error(`시간 초과: ${label}`)
    await sleep(25)
  }
}
const ready = (c: RoomClient, ms = 5000) => until(() => c.state === 'online', ms, 'online')

async function main() {
  // A. 두 사람이 서로의 이동과 나감을 본다
  await scenario('A. 이동이 다른 쪽에 따라오고, 닫으면 사라진다', async () => {
    const a = mk({ kind: 'island' }, '가')
    const b = mk({ kind: 'island' }, '나')
    a.connect()
    b.connect()
    await ready(a)
    await ready(b)
    await until(() => b.getPeers().some((p) => p.id === a.id), 4000, 'b가 a를 봄')
    // 섬 연결은 uid를 보내지 않는다 → 서버가 uid를 지어내지 않는다
    assert.equal(b.getPeers().find((p) => p.id === a.id)?.uid, undefined, '섬 사람에는 uid가 없다')
    a.move(100, 50, 0, 'walk')
    a.move(120, 60, 0, 'idle') // 멈춤 → 바로 전송
    await until(() => {
      const pa = b.getPeers().find((p) => p.id === a.id)
      return !!pa && Math.abs(pa.x - 120) < 2 && Math.abs(pa.y - 60) < 2
    }, 4000, 'b가 a의 마지막 위치를 받음')
    let left = false
    b.on('leave', (id) => {
      if (id === a.id) left = true
    })
    a.close()
    await until(() => left, 4000, 'b가 a의 나감을 봄')
    assert.ok(!b.getPeers().some((p) => p.id === a.id))
    b.close()
  })

  // B. 같은 비밀값으로 다시 붙으면 자리를 이어받고, 다른 사람 화면에 둘로 보이지 않는다
  await scenario('B. 재접속(이어받기)으로 한 명이 둘로 보이지 않는다', async () => {
    const obs = mk({ kind: 'island' }, '구경')
    const c1 = mk({ kind: 'island' }, '환')
    obs.connect()
    c1.connect()
    await ready(obs)
    await ready(c1)
    await until(() => obs.getPeers().some((p) => p.id === c1.id), 4000, 'obs가 c1을 봄')
    const token = c1.getResumeToken()!
    const idBefore = c1.id!
    const peerCountBefore = obs.getPeers().length

    // 다른 창이 같은 비밀값으로 붙는다 (raw 소켓)
    const dup = rawWS(`${BASE}/island/1`, ORIGIN)
    await new Promise<void>((res, rej) => {
      dup.on('open', () => {
        dup.send(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, nick: '환', look, resume: token }))
        res()
      })
      dup.on('error', rej)
    })
    await until(() => c1.state === 'replaced', 4000, 'c1이 이어받김(replaced)')
    await sleep(400)
    // 구경꾼에게는 여전히 같은 id 하나뿐 (중복 없음)
    assert.equal(obs.getPeers().length, peerCountBefore, '사람 수가 그대로')
    assert.ok(obs.getPeers().some((p) => p.id === idBefore), '같은 id가 그대로 있음')
    dup.close()
    obs.close()
  })

  // C. 섬이 차면 다음 섬으로, 빈자리가 나면 다시 앞 섬으로
  await scenario('C. 섬 넘침과 빈자리 채우기 (cap=3)', async () => {
    const first = [mk({ kind: 'island' }, 'p1'), mk({ kind: 'island' }, 'p2'), mk({ kind: 'island' }, 'p3')]
    first.forEach((c) => c.connect())
    for (const c of first) await ready(c)
    assert.deepEqual(first.map((c) => c.islandNo), [1, 1, 1], '처음 셋은 1번 섬')

    const fourth = mk({ kind: 'island' }, 'p4')
    fourth.connect()
    await until(() => fourth.islandNo === 2, 6000, '4번째는 2번 섬')
    assert.equal(fourth.islandNo, 2)

    // 1번 섬에 자리를 낸다
    first[0].close()
    await sleep(500)
    const fifth = mk({ kind: 'island' }, 'p5')
    fifth.connect()
    await until(() => fifth.islandNo === 1, 6000, '빈자리가 난 1번 섬')
    assert.equal(fifth.islandNo, 1, '빈자리부터 채운다')
    ;[...first.slice(1), fourth, fifth].forEach((c) => c.close())
  })

  // C2. 팀 작업실이 가득 차면 새로 열지 않고 가득 찼다고 알린다
  await scenario('C2. 팀 작업실 가득 참 (cap=2)', async () => {
    const t1 = mk({ kind: 'team', code: 'TEAM23' }, 't1')
    const t2 = mk({ kind: 'team', code: 'TEAM23' }, 't2')
    t1.connect()
    t2.connect()
    await ready(t1)
    await ready(t2)
    const t3 = mk({ kind: 'team', code: 'TEAM23' }, 't3')
    t3.connect()
    await until(() => t3.state === 'full', 5000, 't3는 가득 참')
    assert.equal(t3.state, 'full')
    ;[t1, t2, t3].forEach((c) => c.close())
  })

  // C3. 팀 방에서는 팀원 id(uid)를 서로 전해 준다 (섬에는 보내지 않는 값)
  await scenario('C3. 팀 방에서 팀원 id(uid)가 그대로 전해진다', async () => {
    const obs = mk({ kind: 'team', code: 'GHJK23' }, '봄', 'u-obs')
    const a = mk({ kind: 'team', code: 'GHJK23' }, '가', 'u-aaa')
    obs.connect()
    await ready(obs)
    a.connect()
    await ready(a)
    await until(() => obs.getPeers().some((p) => p.id === a.id), 4000, 'obs가 a를 봄')
    assert.equal(obs.getPeers().find((p) => p.id === a.id)?.uid, 'u-aaa', 'a의 uid가 그대로 전해짐')
    // 새로 들어온 obs가 welcome으로 받은 기존 사람(a)에도 uid가 실려 있다
    const obs2 = mk({ kind: 'team', code: 'GHJK23' }, '봄2', 'u-obs2')
    // 정원(cap=2)을 넘지 않게 obs를 먼저 비운다
    obs.close()
    await sleep(300)
    obs2.connect()
    await ready(obs2)
    await until(() => obs2.getPeers().some((p) => p.id === a.id), 4000, 'obs2가 a를 봄')
    assert.equal(obs2.getPeers().find((p) => p.id === a.id)?.uid, 'u-aaa', 'welcome에도 uid가 실림')
    a.close()
    obs2.close()
  })

  // C4. 섬에서는 uid를 보내도 서버가 버린다 (바뀌지 않는 id가 모르는 사람에게 퍼지지 않게)
  await scenario('C4. 섬에서는 uid를 보내도 버려진다', async () => {
    const obs = mk({ kind: 'island' }, '봄')
    const leak = mk({ kind: 'island' }, '샘', 'u-should-not-leak')
    obs.connect()
    leak.connect()
    await ready(obs)
    await ready(leak)
    await until(() => obs.getPeers().some((p) => p.id === leak.id), 4000, 'obs가 leak을 봄')
    assert.equal(obs.getPeers().find((p) => p.id === leak.id)?.uid, undefined, '섬에서는 uid가 버려진다')
    obs.close()
    leak.close()
  })

  // D. 잘못된 입력을 막는 동안 다른 사람은 정상으로 움직인다
  await scenario('D. 잘못된 입력을 막아도 다른 사람은 정상', async () => {
    const good1 = mk({ kind: 'island' }, 'g1')
    const good2 = mk({ kind: 'island' }, 'g2')
    good1.connect()
    good2.connect()
    await ready(good1)
    await ready(good2)
    await until(() => good2.getPeers().some((p) => p.id === good1.id), 4000)

    // 나쁜 소켓: 큰 메시지 + 깨진 JSON + 잘못된 버전 + 쓰레기 폭주
    const bad = rawWS(`${BASE}/island/1`, ORIGIN)
    let badClosed = false
    bad.on('close', () => (badClosed = true))
    await new Promise<void>((res) => bad.on('open', () => res()))
    bad.send('x'.repeat(5000)) // 너무 큼
    bad.send('{not json')
    bad.send(JSON.stringify({ t: 'hello', v: 999, nick: 'bad', look })) // 버전 불일치 → 닫힘
    for (let i = 0; i < 60; i++) bad.send('{"t":"move"}') // 쓰레기 폭주

    // 그동안 good1이 움직이면 good2가 받는다
    let got = 0
    good2.on('move', (m) => {
      if (m.id === good1.id) got++
    })
    for (let i = 0; i < 8; i++) {
      good1.move(10 * i, 5 * i, 0, 'walk')
      await sleep(120)
    }
    good1.move(100, 50, 0, 'idle')
    await until(() => got >= 3, 4000, 'good2가 good1의 이동을 계속 받음')
    await until(() => badClosed, 5000, '나쁜 소켓은 닫힘')
    assert.ok(got >= 3)
    assert.ok(badClosed)
    good1.close()
    good2.close()
  })

  // E. 허용하지 않은 주소에서의 연결은 거부
  await scenario('E. 허용하지 않은 주소 거부', async () => {
    const evil = rawWS(`${BASE}/island/1`, 'http://evil.example.com')
    const outcome = await new Promise<string>((res) => {
      evil.on('open', () => res('open'))
      evil.on('error', () => res('error'))
      evil.on('unexpected-response', () => res('rejected'))
      setTimeout(() => res('timeout'), 3000)
    })
    try {
      evil.close()
    } catch {
      /* 무시 */
    }
    assert.notEqual(outcome, 'open', '열리면 안 된다')
  })

  // F. 조용한 끊김: 신호가 끊긴 사람은 30초 안에 사라진다 (오래 걸림)
  if (process.env.SKIP_SLOW !== '1') {
    await scenario('F. 조용한 끊김은 30초 안에 사라진다', async () => {
      const obs = mk({ kind: 'island' }, '관찰')
      obs.connect()
      await ready(obs)
      const ghost = rawWS(`${BASE}/island/1`, ORIGIN)
      let ghostId = ''
      obs.on('join', (p) => (ghostId = p.id))
      await new Promise<void>((res) => ghost.on('open', () => res()))
      ghost.send(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, nick: '유령', look }))
      await until(() => !!ghostId, 4000, 'obs가 유령을 봄')
      // 유령은 ping을 보내지 않고 조용히 멈춘다. 소켓은 열어 둔 채(끊김 신호 없음)
      const t0 = Date.now()
      let gone = false
      obs.on('leave', (id) => {
        if (id === ghostId) gone = true
      })
      await until(() => gone, 35000, '유령이 사라짐')
      const took = (Date.now() - t0) / 1000
      console.log(`   (유령이 ${took.toFixed(1)}초 만에 사라짐)`)
      assert.ok(took <= 31, `30초 안에 사라져야 함 (실제 ${took.toFixed(1)}초)`)
      try {
        ghost.close()
      } catch {
        /* 무시 */
      }
      obs.close()
    })
  }

  console.log(`\n=== 통합 테스트: 통과 ${passed}, 실패 ${failed} ===`)
  results.forEach((r) => console.log(r))
  await sleep(300)
  process.exit(failed ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
