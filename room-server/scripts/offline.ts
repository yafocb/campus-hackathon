/*
 * 시험 #6: 서버를 끄면 연결 코드가 오류 없이 상태만 바꾸고, 다시 켜면 스스로 붙는다.
 * 이 프로그램을 띄워 둔 채로, 중간에 wrangler dev를 껐다 켠다. 상태 변화만 찍는다.
 */
import { setTimeout as sleep } from 'node:timers/promises'
import { RoomClient, type Look } from '../../room-client/index.ts'
import { makeNodeWS } from './nodews.ts'

const BASE = process.env.ROOM_WS ?? 'ws://localhost:8787'
const WS = makeNodeWS('http://localhost:5174')
const look: Look = { suit: 'varsity' }
const SEC = Number(process.env.RUN_S ?? 45)

const c = new RoomClient({ url: BASE, target: { kind: 'island' }, nick: '테스터', look, WebSocketImpl: WS })
const t0 = Date.now()
const ts = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(5)
c.on('state', (s) => console.log(`[${ts()}s] 상태 → ${s}`))
c.on('error', (e) => console.log(`[${ts()}s] 서버 오류 메시지: ${JSON.stringify(e)}`))
process.on('uncaughtException', (e) => console.log(`[${ts()}s] ‼ 처리 안 된 예외: ${e.message}`))
process.on('unhandledRejection', (e) => console.log(`[${ts()}s] ‼ 처리 안 된 거부: ${e}`))

console.log('붙기 시작. 이 사이에 wrangler dev를 껐다 켜 보세요.')
c.connect()
await sleep(SEC * 1000)
console.log(`\n최종 상태: ${c.state} (예외 없이 상태만 바뀌었으면 통과)`)
c.close()
await sleep(300)
process.exit(0)
