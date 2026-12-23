/*
 * "서버를 새로 올리면 무슨 일이 생기나" 확인 (시험 #2/#6과 비슷한, 배포 재시작 모사).
 * 30명이 걷는 도중에 서버 파일을 한 번 저장해 wrangler dev가 서버를 다시 켜게 만든다.
 *   - 전원이 한꺼번에 끊기는지 (앞서 본 60건 끊김의 원인 확인)
 *   - 끊긴 뒤 모두 스스로 다시 붙는지
 *   - 한 명도 둘로 보이지 않는지
 * 서버가 떠 있어야 한다: npx wrangler dev --port 8787
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { RoomClient, type Look } from '../../room-client/index.ts'
import { makeNodeWS } from './nodews.ts'

const BASE = process.env.ROOM_WS ?? 'ws://localhost:8787'
const WS = makeNodeWS('http://localhost:5174')
const look: Look = { suit: 'varsity' }
const N = 30
const mk = (n: string) => new RoomClient({ url: BASE, target: { kind: 'island' }, nick: n, look, WebSocketImpl: WS })
const until = async (f: () => boolean, ms: number, l: string) => {
  const t = Date.now()
  while (!f()) {
    if (Date.now() - t > ms) throw new Error('시간 초과: ' + l)
    await sleep(25)
  }
}

async function main() {
  const cs: RoomClient[] = []
  const offAt: number[] = []
  for (let i = 0; i < N; i++) {
    const c = mk('u' + i)
    c.on('state', (s) => {
      if (s === 'offline') offAt.push(Date.now())
    })
    cs.push(c)
    c.connect()
  }
  await until(() => cs.every((c) => c.state === 'online'), 20000, '30 온라인')
  await until(() => cs[0].getPeers().length === N - 1, 5000, '관찰자가 29명 봄')
  console.log(`30명 접속, 관찰자(u0)가 보는 사람 ${cs[0].getPeers().length}명`)

  // 걷기 시작
  const tick = setInterval(() => {
    const t = Date.now() / 1000
    cs.forEach((c, i) => {
      if (c.state === 'online') c.move(Math.round(480 + Math.cos(t + i) * 200), Math.round(300 + Math.sin(t + i) * 150), 0, 'walk')
    })
  }, 150)

  await sleep(6000)
  console.log('--- 서버 파일을 실제로 한 줄 바꿔 저장 (src/room.ts) → wrangler dev 재시작 유도 ---')
  const reloadAt = Date.now()
  const path = 'src/room.ts'
  const original = readFileSync(path, 'utf8')
  writeFileSync(path, original + '\n// reload-test marker (지움)\n')
  // 관찰이 끝나면 원래대로 되돌린다 (레포에 흔적을 남기지 않는다)
  const restore = () => writeFileSync(path, original)

  // 재시작으로 끊겼다가 다시 붙을 시간을 준다
  await until(() => offAt.length >= N - 2, 15000, '전원이 끊김').catch(() => {})
  const burst = offAt.filter((t) => t >= reloadAt - 500 && t <= reloadAt + 4000).length
  console.log(`끊긴 연결: 총 ${offAt.length}건, 그중 재시작 직후(±4초)에 몰린 것 ${burst}건`)

  // 모두 스스로 다시 붙기를 기다린다
  await until(() => cs.every((c) => c.state === 'online'), 20000, '전원 재접속').catch((e) => console.log('재접속 대기:', (e as Error).message))
  clearInterval(tick)
  await sleep(1500)

  const online = cs.filter((c) => c.state === 'online').length
  const peerIds = cs[0].getPeers().map((p) => p.id)
  const unique = new Set(peerIds)
  console.log(`재접속 후: 온라인 ${online}/${N}명`)
  console.log(`관찰자(u0)가 보는 사람: ${peerIds.length}명, 서로 다른 id ${unique.size}개 (둘로 보이면 이 둘이 다르다)`)
  console.log(`중복 없음: ${peerIds.length === unique.size ? 'OK' : 'NO — 중복 id 있음'}`)
  console.log(`기대: 온라인 ${N}, 관찰자가 보는 사람 ${N - 1}, 중복 0`)

  const ok = online === N && unique.size === N - 1 && peerIds.length === unique.size && burst >= N - 2
  console.log(`\n=== 결과: ${ok ? '통과' : '확인 필요'} ===`)
  console.log(ok ? '파일 저장 → 서버 재시작 → 전원 동시 끊김 → 전원 자동 재접속 → 중복 없음, 이 흐름이 확인됨' : '위 숫자를 보고 판단')

  restore() // room.ts를 원래대로 되돌린다
  console.log('(src/room.ts 원래대로 되돌림)')
  cs.forEach((c) => c.close())
  await sleep(1200)
  process.exit(ok ? 0 : 1)
}
main().catch((e) => {
  console.error(e)
  process.exit(1)
})
