import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RoomClient } from '../room-client/index'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** 진짜 소켓 대신 끼우는 가짜. 보낸 글을 모으고, onopen/onmessage를 손으로 울린다 */
class FakeWS {
  static last: FakeWS
  OPEN = 1
  readyState = 1
  sent: string[] = []
  onopen: (() => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  onclose: ((ev: { code: number }) => void) | null = null
  onerror: (() => void) | null = null
  constructor(public url: string) {
    FakeWS.last = this
  }
  send(d: string) {
    this.sent.push(d)
  }
  close() {
    this.readyState = 3
  }
}

const mkClient = () =>
  new RoomClient({
    url: 'wss://example.test',
    target: { kind: 'team', code: 'ABCDEF' },
    nick: '시험',
    look: { suit: 'hoodie' },
    uid: 'u-aa',
    WebSocketImpl: FakeWS as unknown as typeof WebSocket,
  })

const welcome = (ws: FakeWS) =>
  ws.onmessage!({
    data: JSON.stringify({ t: 'welcome', v: 2, id: 'srv1', key: 'k', island: null, cap: 20, self: { id: 'srv1', nick: '시험', x: 0, y: 0, dir: 1, a: 'idle', look: { suit: 'hoodie' } }, peers: [] }),
  })

const movesFrom = (ws: FakeWS) => ws.sent.map((s) => JSON.parse(s)).filter((m) => m.t === 'move')

// 느린 기기: 연결이 첫 프레임보다 먼저 열리면 hello에 자리(at)가 빠진다. 서버는 (0,0)으로 둔다.
// welcome 뒤 lastSent를 "hello에 실어 보낸 값"으로 맞춰야(여기선 없음=null) 다음 move가 진짜 자리를 꼭 한 번 보낸다.
test('hello에 at을 못 실었으면, 움직이지 않아도 진짜 자리를 서버에 꼭 한 번 보낸다', async () => {
  const client = mkClient()
  client.connect()
  const ws = FakeWS.last
  ws.onopen!() // 아직 move() 없음 → hello에 at 없음
  const hello = JSON.parse(ws.sent[0])
  assert.equal(hello.t, 'hello')
  assert.equal(hello.at, undefined, '첫 프레임 전이라 at을 못 실었다')
  client.move(5, 6, 1, 'walk') // welcome 전: 기억만(아직 online 아님)
  welcome(ws)
  client.move(5, 6, 1, 'walk') // 앱은 매 프레임 같은 자리를 보낸다 — 그래도 서버엔 한 번은 나가야 한다
  await sleep(300)
  const moves = movesFrom(ws)
  assert.ok(moves.length >= 1, '진짜 자리가 서버로 전해지지 않았다((0,0)에 남는 버그)')
  assert.deepEqual({ x: moves[0].x, y: moves[0].y }, { x: 5, y: 6 })
  client.close() // ping·재접속 타이머를 끈다(안 끄면 테스트 프로세스가 안 끝난다)
})

// 반대로, hello에 자리를 실어 보냈으면 서버가 이미 아는 자리라 같은 값을 또 보내지 않는다.
test('hello에 at을 실었으면, 같은 자리를 다시 보내지 않는다(불필요한 재전송 없음)', async () => {
  const client = mkClient()
  client.move(3, 4, 1, 'idle') // 첫 프레임이 열기 전에 자리를 이미 안다
  client.connect()
  const ws = FakeWS.last
  ws.onopen!()
  const hello = JSON.parse(ws.sent[0])
  assert.deepEqual(hello.at, { x: 3, y: 4, dir: 1, a: 'idle' }, 'hello에 지금 자리를 실어 보낸다')
  welcome(ws)
  client.move(3, 4, 1, 'idle') // 같은 자리
  await sleep(300)
  assert.equal(movesFrom(ws).length, 0, '서버가 이미 아는 자리는 다시 보내지 않는다')
  client.close()
})
