/*
 * 로드 테스트. 실제로 띄운 wrangler dev(기본 정원: 섬 30명)에 진짜 WebSocket으로 붙는다.
 *
 *   # 터미널 1
 *   npm run dev:worker          (또는 npx wrangler dev --port 8787)
 *   # 터미널 2
 *   npm run load                (N·DURATION_S·ROOM_WS 환경변수로 조절)
 *
 * 확인(시험 #3): 한 섬에서 N명이 초당 4번 걷는다. 전달 지연의 중간값·95%, 빠진 메시지, 끊긴 연결을 잰다.
 *               31번째는 2번 섬으로 가고, 1번 섬에 자리가 나면 다음 사람은 1번 섬으로 간다.
 * 확인(시험 #7): 실제로 오간 메시지 수를 세어 하루 무료 한도로 몇 시간 쓸 수 있는지 계산한다.
 *
 * 주의: 로컬 Miniflare라 실제 네트워크 지연이 아니다. 서버 처리 + 묶어 보내는 지연(최대 ~120ms)을 반영한다.
 */
import { setTimeout as sleep } from 'node:timers/promises'
import { RoomClient, type Look } from '../../room-client/index.ts'
import { makeNodeWS } from './nodews.ts'

const BASE = process.env.ROOM_WS ?? 'ws://localhost:8787'
const ORIGIN = 'http://localhost:5174'
const N = Number(process.env.N ?? 30)
const DURATION_S = Number(process.env.DURATION_S ?? 180)
// 가만히 서 있는 사람 수. 이들은 초당 60번 같은 자리에서 move(idle)를 불러도 메시지를 거의 안 보내고 끊기지 않아야 한다
const STAND = Number(process.env.STAND ?? Math.min(5, Math.max(0, N - 2)))
const WS = makeNodeWS(ORIGIN)
const look: Look = { suit: 'varsity' }
const now = () => performance.now()

const mk = (nick: string) => new RoomClient({ url: BASE, target: { kind: 'island' }, nick, look, WebSocketImpl: WS })
async function until(cond: () => boolean, ms: number, label: string): Promise<void> {
  const t0 = Date.now()
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error(`시간 초과: ${label}`)
    await sleep(25)
  }
}
const percentile = (arr: number[], p: number) => {
  if (!arr.length) return NaN
  const s = [...arr].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]
}

async function main() {
  console.log(`로드 테스트: ${N}명, ${DURATION_S}초, ${BASE}`)

  // ── 섬 넘침과 빈자리 채우기 (정원 30 기준) ──
  console.log('\n[섬 넘침 확인]')
  const clients: RoomClient[] = []
  for (let i = 0; i < N; i++) clients.push(mk(`u${i}`))
  // 서 있는 사람: u0(관찰자)과 맨 끝(빈자리 채우기에서 바뀜)을 뺀 앞쪽 몇 명
  const standers = new Set<number>()
  for (let i = 1; i <= STAND && i < N - 1; i++) standers.add(i)
  const standPos = new Map<number, { x: number; y: number }>()
  for (const i of standers) {
    const pos = { x: 100 + i * 20, y: 300 }
    standPos.set(i, pos)
    // 붙기 전에 자리를 알려 제자리에서 그려지고(at), 첫 move도 0개가 되게 한다
    clients[i].move(pos.x, pos.y, 0, 'idle')
  }
  console.log(`  (그중 서 있는 사람 ${standers.size}명: ${[...standers].map((i) => 'u' + i).join(', ') || '없음'})`)
  clients.forEach((c) => c.connect())
  for (const c of clients) await until(() => c.state === 'online', 20000, `u 온라인`)
  const islandNos = clients.map((c) => c.islandNo)
  const allOnIsland1 = islandNos.every((n) => n === 1)
  console.log(`  ${N}명 모두 1번 섬: ${allOnIsland1 ? 'OK' : 'NO — ' + JSON.stringify(islandNos)}`)

  if (N >= 30) {
    const probe31 = mk('probe31')
    probe31.connect()
    await until(() => probe31.islandNo === 2, 8000, '31번째 2번 섬')
    console.log(`  31번째 → ${probe31.islandNo}번 섬 (기대: 2) ${probe31.islandNo === 2 ? 'OK' : 'NO'}`)
    probe31.close()

    // 1번 섬에 자리를 낸다. 나감이 서버에 반영될 때까지(관찰자 u0의 목록이 줄 때까지) 기다린 뒤 붙는다
    const peersBefore = clients[0].getPeers().length
    clients[N - 1].close()
    await until(() => clients[0].getPeers().length < peersBefore, 8000, '나감이 1번 섬에 반영됨')
    await sleep(300)
    const probe1 = mk('refill')
    probe1.connect()
    await until(() => probe1.islandNo === 1, 10000, '빈자리 1번 섬')
    console.log(`  자리 난 뒤 다음 사람 → ${probe1.islandNo}번 섬 (기대: 1) ${probe1.islandNo === 1 ? 'OK' : 'NO'}`)
    clients[N - 1] = probe1 // 다시 정원만큼
  } else {
    console.log(`  (섬 넘침 검사는 N>=30일 때만. 지금 N=${N} → 건너뜀)`)
  }

  await until(() => clients.every((c) => c.state === 'online'), 8000, '정원 유지')
  await sleep(500)
  const seen = clients[0].getPeers().length
  console.log(`  관찰자(u0)가 보는 다른 사람 수: ${seen} (기대: ${N - 1})`)

  // ── 3분(기본) 걷기 + 지연 측정 ──
  console.log(`\n[${DURATION_S}초 동안 모두 초당 4번 걷기]`)
  const sendTimes = new Map<string, number>() // `${id}:${x}:${y}` → 보낸 시각
  const latencies: number[] = []
  let received = 0
  let disconnects = 0

  // 관찰자: u0이 다른 사람의 이동을 받을 때 지연을 잰다
  clients[0].on('move', (m) => {
    const key = `${m.id}:${m.x}:${m.y}`
    const t = sendTimes.get(key)
    if (t !== undefined) {
      latencies.push(now() - t)
      sendTimes.delete(key)
      received++
    }
  })
  for (const c of clients) {
    c.on('state', (s) => {
      if (s === 'offline' || s === 'replaced') disconnects++
    })
  }

  // 각자 걷는다: 0.1초마다 위치를 바꾸며 move를 부른다 (연결 코드가 초당 4번으로 묶어 보낸다)
  const starts = clients.map(() => ({ x: Math.random() * 900 + 30, y: Math.random() * 540 + 30, a: Math.random() * Math.PI * 2 }))
  const endAt = Date.now() + DURATION_S * 1000
  let sentByOthers = 0
  const beforeMoves = clients.map((c) => c.stats.moves)

  // 서 있는 사람: 초당 60번 같은 자리에서 move(idle)를 부른다 (브라우저 매 프레임 흉내)
  const standTick = setInterval(() => {
    for (const i of standers) {
      const c = clients[i]
      if (c.state !== 'online') continue
      const p = standPos.get(i)!
      c.move(p.x, p.y, 0, 'idle')
    }
  }, 16)

  const tick = setInterval(() => {
    const t = Date.now() / 1000
    clients.forEach((c, i) => {
      if (c.state !== 'online') return
      if (standers.has(i)) return // 서 있는 사람은 standTick이 따로 돌본다
      const st = starts[i]
      // 완만한 원 궤도로 돌아다닌다 (좌표가 매번 달라 지연 측정 키가 겹치지 않게)
      st.a += 0.08
      const x = Math.round(Math.max(0, Math.min(960, st.x + Math.cos(st.a + t) * 40 + Math.cos(t) * 2)))
      const y = Math.round(Math.max(0, Math.min(600, st.y + Math.sin(st.a + t) * 40 + Math.sin(t) * 2)))
      const dir = Math.round(st.a * 100) / 100
      // u0이 받는 쪽이므로, 다른 사람이 보낸 좌표만 키로 기록한다
      if (i !== 0 && c.id) sendTimes.set(`${c.id}:${x}:${y}`, now())
      c.move(x, y, dir, 'walk')
    })
  }, 100)

  // 진행 상황
  while (Date.now() < endAt) {
    await sleep(15000)
    const left = Math.max(0, Math.round((endAt - Date.now()) / 1000))
    console.log(`  … ${left}초 남음, 지금까지 지연 샘플 ${latencies.length}개, 끊김 ${disconnects}`)
  }
  clearInterval(tick)
  clearInterval(standTick)
  // 서 있던 사람이 이 구간에 보낸 위치 수 (초당 60번 불렀어도 0에 가까워야 한다)
  const standMovesDuring = [...standers].reduce((a, i) => a + (clients[i].stats.moves - beforeMoves[i]), 0)
  // 걷던 사람만 멈춤
  clients.forEach((c, i) => {
    if (!standers.has(i)) c.move(0, 0, 0, 'idle')
  })
  await sleep(500)

  sentByOthers = clients.reduce((a, c, i) => a + (i === 0 || standers.has(i) ? 0 : c.stats.moves - beforeMoves[i]), 0)

  // ── 결과 ──
  const totalMoves = clients.reduce((a, c) => a + c.stats.moves, 0)
  const totalPings = clients.reduce((a, c) => a + c.stats.pings, 0)
  const totalOther = clients.reduce((a, c) => a + c.stats.other, 0)
  const med = percentile(latencies, 50)
  const p95 = percentile(latencies, 95)

  console.log(`\n=== 시험 #3 결과 (${N}명 · ${DURATION_S}초, 로컬 Miniflare) ===`)
  console.log(`  지연 샘플: ${latencies.length}개`)
  console.log(`  전달 지연 중간값: ${med.toFixed(1)} ms`)
  console.log(`  전달 지연 95%:   ${p95.toFixed(1)} ms`)
  console.log(`  관찰자가 받은 이동: ${received}개 / 다른 사람이 보낸 이동 ${sentByOthers}개`)
  const dropRate = sentByOthers ? (1 - received / sentByOthers) * 100 : 0
  console.log(`  빠진(또는 묶이며 합쳐진) 이동: ${(sentByOthers - received).toLocaleString()}개 (${dropRate.toFixed(1)}%)`)
  console.log(`  끊긴 연결: ${disconnects}`)
  if (standers.size) {
    const perStander = standMovesDuring / standers.size
    console.log(
      `  서 있는 사람 ${standers.size}명이 ${DURATION_S}초 동안 초당 60번 move(idle)를 불렀을 때 실제로 보낸 위치: ${standMovesDuring}개 (1인당 ${perStander.toFixed(2)}개)` +
        ` ${standMovesDuring === 0 ? 'OK (가만히=0개)' : perStander <= 1 ? 'OK (거의 0)' : 'NO — 너무 많음'}`,
    )
  }

  // ── 시험 #7: 무료 한도 계산 ──
  // 들어오는 메시지만 요금(요청 수)에 들어간다: 이동 + hello 등. ping은 자동 응답이라 방을 깨우지 않는다.
  // Cloudflare 무료: 하루 요청 100,000개. 들어오는 WebSocket 메시지는 20:1로 묶여 센다.
  const durH = DURATION_S / 3600
  const movesPerHour = (totalMoves / durH) * (25 / N) // 25명 기준으로 환산
  const pingsPerHour = (totalPings / durH) * (25 / N)
  // 알람: 방이 차 있는 동안 ALARM_MS(8초)마다 1회 → 시간당 450회
  const alarmsPerHour = 3600 / 8
  // 연결 생성은 한 번뿐이라 지속 사용에서는 무시할 수준
  const billedPerHour = movesPerHour / 20 + alarmsPerHour
  const hoursOnFree = 100000 / billedPerHour

  console.log(`\n=== 시험 #7: 무료 한도 (25명이 초당 4번 계속 걸을 때) ===`)
  console.log(`  측정: ${N}명이 ${DURATION_S}초 동안 이동 ${totalMoves.toLocaleString()}개, ping ${totalPings.toLocaleString()}개, 기타 ${totalOther}개`)
  console.log(`  환산(25명): 시간당 이동 ${Math.round(movesPerHour).toLocaleString()}개, ping ${Math.round(pingsPerHour).toLocaleString()}개`)
  console.log(`  요금 계산: 들어오는 이동 ${Math.round(movesPerHour).toLocaleString()}/시 ÷ 20 + 알람 ${alarmsPerHour}/시 = 약 ${Math.round(billedPerHour).toLocaleString()} 요청/시`)
  console.log(`  하루 100,000 요청 ÷ ${Math.round(billedPerHour).toLocaleString()}/시 ≈ ${hoursOnFree.toFixed(1)} 시간/일`)
  console.log(`  (ping은 자동 응답이라 요청 수에 넣지 않았다. 알람은 방 하나가 차 있는 동안 계속 돈다)`)

  clients.forEach((c) => c.close())
  await sleep(400)
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
