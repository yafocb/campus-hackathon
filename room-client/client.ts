/**
 * 공용 공간 서버에 붙는 연결 코드. 앱과 시험 페이지가 그대로 가져다 쓴다.
 *
 * - 입장(hello) → 임시 id와 전원 상태(welcome)를 받는다.
 * - 이동은 초당 4번으로 묶어 보내고, 멈추면 바로 보내 마지막 위치가 어긋나지 않게 한다.
 * - 감정표현·옷 갈아입기·나가기를 보낸다.
 * - 다른 사람의 들어옴/움직임/옷 갈아입기/감정표현/나감과 연결 상태를 알린다.
 * - 끊기면 간격을 늘려 가며(지수 증가) 스스로 다시 붙는다. 섬이 가득 차면 다음 섬으로 넘어간다.
 * - 서버에 못 붙거나 무료 한도가 차도 멈추거나 오류를 던지지 않는다. 상태만 바꾼다.
 *
 * 화면 그리기는 이 코드가 하지 않는다. 받은 위치를 부드럽게 잇는 계산은 ./interpolate.ts에 따로 있다.
 */

import {
  byteLength,
  CLOSE,
  PING,
  PROTOCOL_VERSION,
  TIMING,
  type Action,
  type Emote,
  type Look,
  type MoveMsg,
  type PeerState,
  type ServerMsg,
} from './protocol'

/** 연결 상태 */
export type ConnState =
  | 'offline' // 끊김 (서버 꺼짐·아직 안 붙음). 앱은 혼자 돌아간다
  | 'connecting' // 붙는 중
  | 'online' // 붙음
  | 'replaced' // 다른 창이 같은 자리를 이어받음. 다시 붙지 않는다
  | 'full' // 섬 번호 상한에 닿았거나 팀 작업실이 가득 참

export interface RoomTarget {
  kind: 'island' | 'team'
  /** 팀 작업실 초대 코드 */
  code?: string
}

export interface RoomClientOptions {
  /** 웹소켓 주소 바탕. 예: ws://localhost:8787 또는 wss://room.example.workers.dev */
  url: string
  target: RoomTarget
  nick: string
  look: Look
  /**
   * 팀 작업실에서만: 내가 이 프로젝트의 누구인지(팀원 id). 섬에서는 넣지 않는다(개인정보 보호).
   * 넣으면 hello에 담겨 다른 사람 화면이 나를 알아보고, 내 다른 기기를 하나로 묶는다.
   */
  uid?: string
  /** 섬 번호 상한. 서버 설정(MAX_ISLANDS)과 맞춘다. 기본 50 */
  maxIsland?: number
  /** 테스트에서 WebSocket 구현을 바꿔 끼울 때 (기본: 전역 WebSocket) */
  WebSocketImpl?: typeof WebSocket
}

/** 위치·방향·동작 한 묶음 (보냄 여부 판단과 입장 시 제자리 표시에 쓴다) */
interface PosState {
  x: number
  y: number
  dir: number
  a: Action
}

/** 다른 사람의 움직임 한 건 */
export interface PeerMove {
  id: string
  x: number
  y: number
  dir: number
  a: Action
}

export interface RoomEvents {
  /** 연결 상태가 바뀜 */
  state: ConnState
  /** 입장해서 전원 상태를 받음 */
  ready: { self: PeerState; peers: PeerState[]; island: number | null; cap: number }
  /** 새 사람이 들어옴 */
  join: PeerState
  /** 다른 사람이 움직임 (서버 묶음을 한 건씩 풀어 전한다) */
  move: PeerMove
  /** 감정표현 */
  emote: { id: string; e: Emote }
  /** 옷 갈아입기 */
  dress: { id: string; look: Look }
  /** 나감 */
  leave: string
  /** 서버가 보낸 오류 */
  error: { code: string; msg?: string }
}

type Handler<K extends keyof RoomEvents> = (payload: RoomEvents[K]) => void

export class RoomClient {
  private readonly opts: Required<Pick<RoomClientOptions, 'url' | 'target' | 'maxIsland'>> & RoomClientOptions
  private readonly WS: typeof WebSocket

  private ws: WebSocket | null = null
  private _state: ConnState = 'offline'
  private wantOpen = false // connect()를 불렀고 아직 close()하지 않음

  private nick: string
  private look: Look
  /** 팀 방에서만 hello에 담는 팀원 id. 섬에서는 undefined (보내지 않는다) */
  private readonly uid: string | undefined
  private resume: { id: string; key: string } | null = null
  private selfId: string | null = null
  private island: number // 지금 붙으려는 섬 번호 (1부터)

  private peers = new Map<string, PeerState>()
  private listeners = new Map<keyof RoomEvents, Set<(p: unknown) => void>>()

  private backoff: number = TIMING.BACKOFF_MIN_MS
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private pingTimer: ReturnType<typeof setInterval> | null = null

  // 이동 묶어 보내기 (최대 초당 4번, 안 바뀌면 안 보냄, 마지막 상태는 꼭 전달)
  private moveTimer: ReturnType<typeof setTimeout> | null = null
  private pendingMove: MoveMsg | null = null
  /** 마지막으로 실제 보낸 위치·방향·동작. 같은 값이면 다시 보내지 않는다 */
  private lastSent: PosState | null = null
  /** hello에 실제로 실어 보낸 자리(at). 안 실었으면 null. welcome 뒤 lastSent를 이 값으로 맞춘다 */
  private helloAt: PosState | null = null
  /** move()로 마지막에 알린 지금 상태. 입장·재접속 때 hello에 담아 제자리에서 그려지게 한다 */
  private lastState: PosState | null = null
  /** 마지막으로 보낸 시각(ms). 이동 전송 속도를 초당 4번으로 막는다 */
  private lastSendAt = 0

  /** 보낸 메시지 수 (무료 한도 가늠용). ping은 서버가 자동 응답으로 받아 방을 깨우지 않는다 */
  readonly stats = { moves: 0, pings: 0, other: 0 }

  /** 마지막으로 서버가 보낸(또는 전송이 끊긴) 종료 코드. 시험·점검에서 끊김 원인을 센다 */
  private _lastCloseCode: number | null = null

  constructor(options: RoomClientOptions) {
    this.opts = { maxIsland: 50, ...options }
    this.WS = options.WebSocketImpl ?? (globalThis as { WebSocket?: typeof WebSocket }).WebSocket!
    this.nick = options.nick
    this.look = options.look
    this.uid = options.uid
    this.island = 1
  }

  /* ───────────── 상태·이벤트 ───────────── */

  get state(): ConnState {
    return this._state
  }

  getPeers(): PeerState[] {
    return [...this.peers.values()]
  }

  get id(): string | null {
    return this.selfId
  }

  /** 마지막 종료 코드 (끊긴 적 없으면 null). 시험·점검 스크립트가 끊김 종류를 센다 */
  get lastCloseCode(): number | null {
    return this._lastCloseCode
  }

  /**
   * 재접속 비밀값(id·key). 본인만 안다. 같은 페이지 안에서 잠깐 끊겼다 다시 붙을 때 쓰인다.
   * (연결 코드가 안에서 알아서 쓰므로 앱이 직접 쓸 일은 거의 없다)
   */
  getResumeToken(): { id: string; key: string } | null {
    return this.resume
  }

  /** 지금 몇 번째 섬인지 (섬일 때만, 입장 전엔 null) */
  get islandNo(): number | null {
    return this.opts.target.kind === 'island' && this._state === 'online' ? this.island : null
  }

  on<K extends keyof RoomEvents>(ev: K, fn: Handler<K>): () => void {
    let set = this.listeners.get(ev)
    if (!set) {
      set = new Set()
      this.listeners.set(ev, set)
    }
    set.add(fn as (p: unknown) => void)
    return () => this.off(ev, fn)
  }

  off<K extends keyof RoomEvents>(ev: K, fn: Handler<K>): void {
    this.listeners.get(ev)?.delete(fn as (p: unknown) => void)
  }

  private emit<K extends keyof RoomEvents>(ev: K, payload: RoomEvents[K]): void {
    const set = this.listeners.get(ev)
    if (!set) return
    for (const fn of [...set]) {
      try {
        ;(fn as Handler<K>)(payload)
      } catch {
        // 듣는 쪽의 오류가 연결을 멈추게 두지 않는다
      }
    }
  }

  private setState(s: ConnState): void {
    if (this._state === s) return
    this._state = s
    this.emit('state', s)
  }

  /* ───────────── 붙기·끊기 ───────────── */

  connect(): void {
    this.wantOpen = true
    this.clearReconnect()
    this.open()
  }

  /** 스스로 나간다. 서버에 bye를 보내고 다시 붙지 않는다 */
  close(): void {
    this.wantOpen = false
    this.clearReconnect()
    this.stopTimers()
    const ws = this.ws
    if (ws && ws.readyState === ws.OPEN) {
      this.safeSend(JSON.stringify({ t: 'bye' }))
      try {
        ws.close(CLOSE.BYE)
      } catch {
        /* 무시 */
      }
    }
    this.ws = null
    this.peers.clear()
    this.setState('offline')
  }

  /** 겉모습을 새로 쓰면 다음 입장에도 쓰이고, 지금 붙어 있으면 바로 알린다 */
  setLook(look: Look): void {
    this.look = look
    if (this._state === 'online') {
      this.stats.other++
      this.safeSend(JSON.stringify({ t: 'dress', look }))
    }
  }

  private open(): void {
    if (!this.wantOpen) return
    if (this.WS == null) {
      // WebSocket이 없는 환경. 조용히 오프라인으로 둔다
      this.setState('offline')
      return
    }
    this.setState('connecting')
    let ws: WebSocket
    try {
      ws = new this.WS(this.targetUrl())
    } catch {
      this.scheduleReconnect()
      return
    }
    this.ws = ws
    // 지난 소켓의 뒤늦은 이벤트가 새 소켓을 건드리지 않도록 identity로 거른다
    ws.onopen = () => {
      if (this.ws !== ws) return
      // 버전·닉네임·겉모습·(아는 경우) 지금 자리·(재접속이면) 비밀값을 보낸다.
      // at을 담으면 다른 사람 화면에서 (0,0) 구석이 아니라 제자리에서 바로 그려진다.
      // 담은 값(없으면 null)을 기억해 둔다 → welcome 뒤 lastSent를 "서버가 실제로 아는 자리"로 맞춘다.
      this.helloAt = this.lastState
      this.stats.other++
      this.safeSend(
        JSON.stringify({
          t: 'hello',
          v: PROTOCOL_VERSION,
          nick: this.nick,
          look: this.look,
          ...(this.uid && { uid: this.uid }),
          ...(this.helloAt && { at: this.helloAt }),
          ...(this.resume && { resume: this.resume }),
        }),
      )
    }
    ws.onmessage = (ev: MessageEvent) => {
      if (this.ws === ws) this.onMessage(ev.data)
    }
    ws.onerror = () => {
      /* onclose가 이어서 불린다 */
    }
    ws.onclose = (ev: CloseEvent) => {
      if (this.ws === ws) this.onClose(ev.code)
    }
  }

  /** 소켓을 조용히 버린다 (이벤트가 더 오지 않게 한다) */
  private drop(ws: WebSocket | null): void {
    if (!ws) return
    ws.onopen = null
    ws.onmessage = null
    ws.onclose = null
    ws.onerror = null
    try {
      ws.close()
    } catch {
      /* 무시 */
    }
  }

  private targetUrl(): string {
    const base = this.opts.url.replace(/\/+$/, '')
    if (this.opts.target.kind === 'team') return `${base}/team/${encodeURIComponent(this.opts.target.code ?? '')}`
    return `${base}/island/${this.island}`
  }

  private onClose(code: number): void {
    this.ws = null
    this._lastCloseCode = code
    this.stopTimers()
    // 이미 끝난 상태(가득 참·이어받김)면 닫힘 신호로 덮어쓰지 않는다
    if (this._state === 'full' || this._state === 'replaced') {
      this.peers.clear()
      return
    }
    if (code === CLOSE.TAKEN) {
      // 다른 창이 이어받았다. 비밀값으로 다시 붙지 않는다
      this.wantOpen = false
      this.resume = null
      this.peers.clear()
      this.setState('replaced')
      return
    }
    this.peers.clear()
    if (!this.wantOpen) {
      this.setState('offline')
      return
    }
    this.setState('offline')
    this.scheduleReconnect()
  }

  private scheduleReconnect(): void {
    if (!this.wantOpen || this.reconnectTimer) return
    const jitter = Math.random() * 0.3 + 0.85 // 0.85~1.15배
    const wait = Math.min(this.backoff, TIMING.BACKOFF_MAX_MS) * jitter
    this.backoff = Math.min(this.backoff * 2, TIMING.BACKOFF_MAX_MS)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.open()
    }, wait)
  }

  private clearReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.backoff = TIMING.BACKOFF_MIN_MS
  }

  /* ───────────── 받기 ───────────── */

  private onMessage(data: unknown): void {
    if (typeof data !== 'string') return // 서버는 글자만 보낸다
    if (data === 'pong') return // 자동 응답
    let msg: ServerMsg
    try {
      msg = JSON.parse(data) as ServerMsg
    } catch {
      return
    }
    switch (msg.t) {
      case 'welcome': {
        this.selfId = msg.id
        this.resume = { id: msg.id, key: msg.key }
        this.island = msg.island ?? this.island
        this.peers.clear()
        for (const p of msg.peers) this.peers.set(p.id, p)
        this.backoff = TIMING.BACKOFF_MIN_MS
        // 서버가 지금 아는 내 자리 = hello에 실어 보낸 at(없으면 null). lastSent를 그 값으로 맞춘다.
        // 연결이 첫 프레임보다 먼저 열려 at을 못 실었으면 null이라, 다음 move()가 진짜 자리를 꼭 한 번 보낸다.
        // (lastState로 맞추면, 그새 들어온 진짜 자리를 "이미 보냈다"고 착각해 서버에 (0,0)인 채로 남는다)
        this.lastSent = this.helloAt
        this.lastSendAt = 0
        this.setState('online')
        this.startPing()
        this.emit('ready', { self: msg.self, peers: msg.peers, island: msg.island, cap: msg.cap })
        break
      }
      case 'joined':
        this.peers.set(msg.peer.id, msg.peer)
        this.emit('join', msg.peer)
        break
      case 'moves':
        for (const m of msg.items) {
          const p = this.peers.get(m.id)
          if (p) {
            p.x = m.x
            p.y = m.y
            p.dir = m.dir
            p.a = m.a
          }
          this.emit('move', m)
        }
        break
      case 'emote':
        this.emit('emote', { id: msg.id, e: msg.e })
        break
      case 'dress': {
        const p = this.peers.get(msg.id)
        if (p) p.look = msg.look
        this.emit('dress', { id: msg.id, look: msg.look })
        break
      }
      case 'left':
        this.peers.delete(msg.id)
        this.emit('leave', msg.id)
        break
      case 'full':
        this.onFull(msg.kind, msg.exhausted)
        break
      case 'error':
        this.emit('error', { code: msg.code, msg: msg.msg })
        // 버전·형식 오류면 서버가 곧 닫는다. onclose가 뒤처리한다
        break
    }
  }

  private onFull(kind: 'island' | 'team', exhausted?: boolean): void {
    if (kind === 'island' && !exhausted && this.island < this.opts.maxIsland) {
      // 다음 섬으로 넘어가 바로 다시 붙는다 (재접속 대기 없이)
      this.island += 1
      this.resume = null // 이 섬에는 처음 들어가는 것이다
      const old = this.ws
      this.ws = null
      this.drop(old)
      this.clearReconnect()
      this.open()
      return
    }
    // 더는 들어갈 곳이 없다
    this.wantOpen = false
    this.setState('full')
  }

  /* ───────────── 보내기 ───────────── */

  /**
   * 지금 위치·방향·동작을 알린다. 앱은 프레임마다(초당 수십 번) 불러도 된다.
   *  - 지난번 보낸 값과 같으면 아무것도 보내지 않는다 → 가만히 서 있으면 메시지 0개.
   *  - 값이 바뀌면 보내되, 걷든 멈추든 초당 4번을 넘지 않게 묶는다(규칙 위반 끊김 방지).
   *  - 마지막으로 바뀐 값은 늦어도 한 묶음 안에 꼭 전달돼 위치가 어긋나지 않는다.
   *  - 오프라인이면 지금 상태만 기억하고 조용히 무시한다 (앱은 혼자 계속 움직이고,
   *    다시 붙을 때 이 값을 hello에 담아 제자리에서 그려진다).
   */
  move(x: number, y: number, dir: number, a: Action): void {
    const next: PosState = { x, y, dir, a }
    this.lastState = next
    // 입장(welcome)이 끝나 online일 때만 보낸다. 그 전(connecting)에는 기억만 한다.
    // 다음 입장/재접속의 hello가 이 값(at)으로 제자리를 맞추므로 미리 보낼 필요가 없다.
    if (this._state !== 'online') return
    if (this.lastSent && posEq(this.lastSent, next)) {
      // 지난번 보낸 값 그대로면 보낼 것이 없다 (예약돼 있던 묶음도 치운다)
      this.pendingMove = null
      return
    }
    this.pendingMove = { t: 'move', x, y, dir, a }
    this.scheduleFlush()
  }

  emote(e: Emote): void {
    this.stats.other++
    this.safeSend(JSON.stringify({ t: 'emote', e }))
  }

  /** 다음 전송을 예약한다. 이미 예약돼 있으면 그대로 둔다 (초당 4번 상한을 지킨다) */
  private scheduleFlush(): void {
    if (this.moveTimer) return
    const wait = Math.max(0, TIMING.MOVE_INTERVAL_MS - (Date.now() - this.lastSendAt))
    this.moveTimer = setTimeout(() => {
      this.moveTimer = null
      this.flushMove()
    }, wait)
  }

  private flushMove(): void {
    const m = this.pendingMove
    if (!m) return
    const next: PosState = { x: m.x, y: m.y, dir: m.dir, a: m.a }
    this.pendingMove = null
    if (this.lastSent && posEq(this.lastSent, next)) return // 그새 같은 값이 됨
    this.lastSent = next
    this.lastSendAt = Date.now()
    this.stats.moves++
    this.safeSend(JSON.stringify(m))
  }

  private startPing(): void {
    this.stopPing()
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === this.ws.OPEN) {
        this.stats.pings++
        this.safeSend(PING)
      }
    }, TIMING.PING_INTERVAL_MS)
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer)
      this.pingTimer = null
    }
  }

  private stopTimers(): void {
    this.stopPing()
    if (this.moveTimer) {
      clearTimeout(this.moveTimer)
      this.moveTimer = null
    }
    this.pendingMove = null
  }

  private safeSend(data: string): void {
    const ws = this.ws
    if (!ws || ws.readyState !== ws.OPEN) return
    if (byteLength(data) > 4096) return // 서버 한도를 넘는 것은 보내지 않는다
    try {
      ws.send(data)
    } catch {
      // 보내다 끊기면 onclose가 뒤처리한다
    }
  }
}

/** 두 위치·방향·동작이 같은지 */
function posEq(a: PosState, b: PosState): boolean {
  return a.x === b.x && a.y === b.y && a.dir === b.dir && a.a === b.a
}
