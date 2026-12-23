/**
 * 방 하나(Durable Object). 섬이든 팀 작업실이든 같은 class를 쓰고, 장소 정보는 Worker가 헤더로 넘긴다.
 *
 * - WebSocket Hibernation API로 연결을 받는다. 아무도 움직이지 않으면 방은 잠들 수 있다.
 * - 살아 있다는 신호(ping)는 자동 응답(pong)으로 받아 방을 깨우지 않는다.
 * - 조용히 끊긴 사람은 알람이 돌며 30초 안에 치운다. 방이 비면 알람도 멈춘다.
 * - 위치는 초당 4번씩 들어오지만, 방은 ~120ms마다 한 번만 묶어 전해 받는 쪽의 메시지 수를 줄인다.
 * - 보낸 사람은 연결을 보고 붙인다. 남의 캐릭터를 움직이거나 남의 이름으로 보낼 수 없다.
 * - 받은 메시지는 형식·크기·횟수를 검사한다. 한 사람의 이상한 메시지가 방 전체를 멈추지 않게 한다.
 * - 위치가 바뀔 때마다 저장소에 쓰지 않는다. 사람 목록과 마지막 위치는 연결에 붙여 둔 값(attachment)에
 *   담아 두므로 방이 잠들었다 깨어나도 남는다.
 */
import { DurableObject } from 'cloudflare:workers'
import {
  byteLength,
  cleanLook,
  cleanMove,
  cleanNick,
  cleanUid,
  CLOSE,
  isEmote,
  PING,
  PONG,
  PROTOCOL_VERSION,
  type Action,
  type ClientMsg,
  type Look,
  type PeerState,
  type ServerMsg,
} from '../../room-client/protocol.ts'
import type { Env } from './env.ts'

/** 조용히 끊긴 사람을 치우기까지 봐주는 시간 */
const STALE_MS = 20_000
/** 살아 있는지 훑는 알람 간격 */
const ALARM_MS = 8_000
/** 들어온 위치를 묶어 내보내는 간격 */
const FLUSH_MS = 120
/** 메시지 속도 제한 (초당 평균 MSG_REFILL개, 최대 MSG_CAP개까지 몰아서) */
const MSG_CAP = 25
const MSG_REFILL = 15
/** 이상·과다 메시지가 이만큼 쌓이면 연결을 끊는다 */
const STRIKE_MAX = 30

interface Meta {
  kind: 'island' | 'team'
  cap: number
  index: number
  maxIslands: number
}

/** 연결 하나에 붙여 두는 값. 방이 잠들었다 깨어나도 남는다 (최대 16KB) */
interface Att {
  /** 서버가 준 임시 id. 아직 hello 전이면 빈 문자열 */
  pid: string
  /** 재접속 비밀값 */
  key: string
  nick: string
  look: Look
  /** 팀 방에서만 함께 온 팀원 id. 섬에서는 없다(undefined). 뜻은 풀지 않고 그대로 전해 준다 */
  uid?: string
  x: number
  y: number
  dir: number
  a: Action
  connectedAt: number
  meta: Meta
}

/** 메시지 속도·이상 횟수. 방이 잠들면 비워진다(깨어나면 너그럽게 다시 시작) */
interface Bucket {
  tokens: number
  ts: number
  strikes: number
  strikeTs: number
}

export class Room extends DurableObject<Env> {
  private pending = new Map<string, { x: number; y: number; dir: number; a: Action }>()
  private flushTimer: ReturnType<typeof setTimeout> | null = null
  private buckets = new WeakMap<WebSocket, Bucket>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // ping → pong 자동 응답. 방을 깨우지 않고 요금도 매기지 않는다
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG))
    // 깨어났는데 사람이 있고 알람이 없으면 다시 건다
    ctx.blockConcurrencyWhile(async () => {
      if (this.ctx.getWebSockets().length > 0 && (await this.ctx.storage.getAlarm()) == null) {
        await this.ctx.storage.setAlarm(Date.now() + ALARM_MS)
      }
    })
  }

  /* ───────────── 입장 (WebSocket 업그레이드) ───────────── */

  async fetch(request: Request): Promise<Response> {
    const meta: Meta = {
      kind: (request.headers.get('x-room-kind') as 'island' | 'team') ?? 'island',
      cap: Number(request.headers.get('x-room-cap')) || 30,
      index: Number(request.headers.get('x-room-index')) || 0,
      maxIslands: Number(request.headers.get('x-room-max-islands')) || 50,
    }

    const pair = new WebSocketPair()
    const client = pair[0]
    const server = pair[1]
    this.ctx.acceptWebSocket(server)
    // hello 전까지는 pid 없는 대기 상태
    const att: Att = { pid: '', key: '', nick: '', look: { suit: '' }, x: 0, y: 0, dir: 0, a: 'idle', connectedAt: Date.now(), meta }
    server.serializeAttachment(att)

    return new Response(null, { status: 101, webSocket: client })
  }

  /* ───────────── 메시지 받기 ───────────── */

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    try {
      if (typeof data !== 'string') return this.strike(ws)
      if (data === PING) return // 보통은 자동 응답이 가로채지만 혹시 오면 무시
      if (byteLength(data) > 4096) return this.strike(ws, true)
      if (!this.allow(ws)) return this.strike(ws)

      let msg: ClientMsg
      try {
        msg = JSON.parse(data) as ClientMsg
      } catch {
        return this.strike(ws, true)
      }
      if (!msg || typeof msg !== 'object' || typeof (msg as { t?: unknown }).t !== 'string') return this.strike(ws, true)

      const att = this.getAtt(ws)
      if (!att) return

      if (msg.t === 'hello') return await this.onHello(ws, att, msg)
      if (!att.pid) return this.strike(ws, true) // hello 전에는 다른 메시지를 받지 않는다

      switch (msg.t) {
        case 'move':
          return this.onMove(ws, att, msg)
        case 'emote':
          return this.onEmote(att, msg)
        case 'dress':
          return this.onDress(ws, att, msg)
        case 'bye':
          try {
            ws.close(CLOSE.BYE)
          } catch {
            /* 무시 */
          }
          return
        default:
          return this.strike(ws, true)
      }
    } catch {
      // 한 사람의 메시지 처리 중 생긴 오류가 방 전체를 멈추지 않게 삼킨다
    }
  }

  private async onHello(
    ws: WebSocket,
    att: Att,
    msg: { v?: unknown; nick?: unknown; look?: unknown; at?: unknown; resume?: unknown; uid?: unknown },
  ): Promise<void> {
    if (att.pid) return this.strike(ws, true) // 이미 입장함

    if (msg.v !== PROTOCOL_VERSION) {
      this.sendTo(ws, { t: 'error', code: 'version', msg: `server v${PROTOCOL_VERSION}` })
      return this.closeSoon(ws, CLOSE.VERSION)
    }
    const who = this.identify(msg)
    if ('error' in who) {
      this.sendTo(ws, { t: 'error', code: who.error })
      return this.closeSoon(ws, CLOSE.BAD_HELLO)
    }
    const nick = who.nick
    const look = cleanLook(msg.look)
    if (look == null) {
      this.sendTo(ws, { t: 'error', code: 'bad-look' })
      return this.closeSoon(ws, CLOSE.BAD_HELLO)
    }
    // 들어올 때 알려 준 지금 자리(있으면). 다른 사람 화면에서 (0,0) 구석이 아니라 제자리에 바로 그려진다.
    // 형식이 틀리면 무시하고 기본값(0,0)으로 둔다 (잘못된 hello로 끊지는 않는다)
    const spawn = cleanMove(msg.at)
    // 팀원 id는 팀 방에서만 받는다. 섬에서는 앱이 실수로 보내도 버려서, 바뀌지 않는 이 id가
    // 모르는 사람에게 퍼지지 않게 한다. 형식이 틀려도 입장을 막지 않는다(그대로 undefined).
    const uid = att.meta.kind === 'team' ? cleanUid(msg.uid) : undefined

    // 재접속: 같은 id·비밀값을 가진 연결이 아직 있으면 그 자리를 이어받는다
    const resume = this.readResume(msg.resume)
    if (resume) {
      const old = this.ctx.getWebSockets().find((w) => w !== ws && this.getAtt(w)?.pid === resume.id && this.getAtt(w)?.key === resume.key)
      if (old) {
        const oldAtt = this.getAtt(old)!
        // 자리를 이어받고, 이번에 보낸 닉네임·겉모습으로 갱신.
        // 끊긴 사이 앱은 혼자 움직였을 수 있으므로, 알려 준 지금 자리(at)가 있으면 그 값을 쓴다.
        const next: Att = {
          ...att,
          pid: oldAtt.pid,
          key: oldAtt.key,
          nick,
          look,
          uid,
          x: spawn?.x ?? oldAtt.x,
          y: spawn?.y ?? oldAtt.y,
          dir: spawn?.dir ?? oldAtt.dir,
          a: spawn?.a ?? oldAtt.a,
        }
        ws.serializeAttachment(next)
        // 옛 연결에게 "다른 창이 이어받음"을 알리고 닫는다 (옛 창은 비밀값으로 다시 붙지 않는다)
        try {
          old.close(CLOSE.TAKEN, 'taken over')
        } catch {
          /* 무시 */
        }
        this.sendTo(ws, this.welcome(next))
        // 겉모습이 바뀌었으면 나머지에게 알린다 (들어옴은 이미 아는 사람이라 보내지 않는다)
        if (JSON.stringify(oldAtt.look) !== JSON.stringify(look)) {
          this.broadcast({ t: 'dress', id: next.pid, look }, ws)
        }
        await this.armAlarm()
        return
      }
      // 이어받을 연결이 없다(이미 치워짐). 새 사람으로 들어온다
    }

    // 새 입장: 정원 확인
    const count = this.activeSockets().length
    if (count >= att.meta.cap) {
      if (att.meta.kind === 'island') {
        this.sendTo(ws, { t: 'full', kind: 'island', exhausted: att.meta.index >= att.meta.maxIslands })
      } else {
        this.sendTo(ws, { t: 'full', kind: 'team' })
      }
      return this.closeSoon(ws, CLOSE.FULL)
    }

    const pid = this.newPid()
    const key = crypto.randomUUID().replace(/-/g, '')
    const next: Att = {
      ...att,
      pid,
      key,
      nick,
      look,
      uid,
      x: spawn?.x ?? 0,
      y: spawn?.y ?? 0,
      dir: spawn?.dir ?? 0,
      a: spawn?.a ?? 'idle',
    }
    ws.serializeAttachment(next)
    this.sendTo(ws, this.welcome(next))
    this.broadcast({ t: 'joined', peer: this.peerOf(next) }, ws)
    await this.armAlarm()
  }

  private onMove(ws: WebSocket, att: Att, msg: unknown): void {
    const m = cleanMove(msg)
    if (!m) return this.strike(ws, true)
    att.x = m.x
    att.y = m.y
    att.dir = m.dir
    att.a = m.a
    ws.serializeAttachment(att) // 마지막 위치를 연결에 남겨 둔다 (저장소 쓰기가 아니다)
    this.pending.set(att.pid, m)
    this.scheduleFlush()
  }

  private onEmote(att: Att, msg: { e?: unknown }): void {
    if (!isEmote(msg.e)) return
    this.broadcast({ t: 'emote', id: att.pid, e: msg.e })
  }

  private onDress(ws: WebSocket, att: Att, msg: { look?: unknown }): void {
    const look = cleanLook(msg.look)
    if (!look) return this.strike(ws, true)
    att.look = look
    ws.serializeAttachment(att)
    this.broadcast({ t: 'dress', id: att.pid, look }, ws)
  }

  /* ───────────── 위치 묶어 보내기 ───────────── */

  private scheduleFlush(): void {
    if (this.flushTimer) return
    this.flushTimer = setTimeout(() => this.flush(), FLUSH_MS)
  }

  private flush(): void {
    this.flushTimer = null
    if (this.pending.size === 0) return
    const items = [...this.pending.entries()].map(([id, m]) => ({ id, x: m.x, y: m.y, dir: m.dir, a: m.a }))
    this.pending.clear()
    this.broadcast({ t: 'moves', items })
    // 다음 move가 들어오면 타이머를 다시 켠다. 아무도 안 움직이면 도는 타이머가 없다
  }

  /* ───────────── 끊김 ───────────── */

  async webSocketClose(ws: WebSocket, _code: number, _reason: string, _wasClean: boolean): Promise<void> {
    await this.onGone(ws)
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.onGone(ws)
  }

  private async onGone(ws: WebSocket): Promise<void> {
    const att = this.getAtt(ws)
    if (!att?.pid) return
    this.buckets.delete(ws)
    // 다른 연결이 같은 자리를 이어받았으면(새로고침·재접속) 나감으로 치지 않는다
    const takenOver = this.ctx.getWebSockets().some((w) => w !== ws && this.getAtt(w)?.pid === att.pid)
    if (!takenOver) {
      this.pending.delete(att.pid)
      this.broadcast({ t: 'left', id: att.pid })
    }
    if (this.activeSockets().length === 0) {
      // 방이 비었다. 알람을 멈춰 잠들 수 있게 한다
      if (this.flushTimer) {
        clearTimeout(this.flushTimer)
        this.flushTimer = null
      }
      await this.ctx.storage.deleteAlarm()
    }
  }

  /* ───────────── 살아 있는지 훑기 (알람) ───────────── */

  async alarm(): Promise<void> {
    try {
      const now = Date.now()
      for (const ws of this.ctx.getWebSockets()) {
        const att = this.getAtt(ws)
        if (!att) continue
        // 마지막 자동 응답(ping) 시각. 없으면 붙은 시각으로 본다
        const tsDate = this.ctx.getWebSocketAutoResponseTimestamp(ws)
        const last = tsDate ? tsDate.getTime() : att.connectedAt
        if (now - last > STALE_MS) {
          if (att.pid) {
            const takenOver = this.ctx.getWebSockets().some((w) => w !== ws && this.getAtt(w)?.pid === att.pid)
            if (!takenOver) {
              this.pending.delete(att.pid)
              this.broadcast({ t: 'left', id: att.pid })
            }
          }
          try {
            ws.close(1001, 'stale')
          } catch {
            /* 무시 */
          }
        }
      }
    } finally {
      // 사람이 남아 있으면 계속 돌고, 비면 멈춘다
      if (this.ctx.getWebSockets().length > 0) {
        await this.ctx.storage.setAlarm(Date.now() + ALARM_MS)
      }
    }
  }

  /**
   * ★ 로그인을 붙일 때 바꿀 단 한 곳 ★
   * 지금은 닉네임만 본다(닉네임만으로 들어오기). 나중에 네이버 로그인 등을 붙이면,
   * hello에 담겨 온 토큰을 여기서 확인해 진짜 사용자를 알아내면 된다. 서버의 다른 곳은 그대로 둔다.
   *   예) const user = await verifyToken(msg.token); if (!user) return { error: 'auth' }; return { nick: user.name }
   */
  private identify(msg: { nick?: unknown }): { nick: string } | { error: string } {
    const nick = cleanNick(msg.nick)
    if (nick == null) return { error: 'bad-nick' }
    return { nick }
  }

  /* ───────────── 도우미 ───────────── */

  private getAtt(ws: WebSocket): Att | null {
    try {
      return (ws.deserializeAttachment() as Att | null) ?? null
    } catch {
      return null
    }
  }

  private activeSockets(): WebSocket[] {
    return this.ctx.getWebSockets().filter((w) => {
      const a = this.getAtt(w)
      return !!a && !!a.pid
    })
  }

  private newPid(): string {
    const used = new Set(this.activeSockets().map((w) => this.getAtt(w)!.pid))
    for (let i = 0; i < 1000; i++) {
      const pid = Math.random().toString(36).slice(2, 10)
      if (!used.has(pid)) return pid
    }
    return crypto.randomUUID().slice(0, 8)
  }

  private readResume(raw: unknown): { id: string; key: string } | null {
    if (!raw || typeof raw !== 'object') return null
    const o = raw as { id?: unknown; key?: unknown }
    if (typeof o.id !== 'string' || typeof o.key !== 'string' || !o.id || !o.key) return null
    if (o.id.length > 48 || o.key.length > 64) return null
    return { id: o.id, key: o.key }
  }

  private peerOf(att: Att): PeerState {
    const peer: PeerState = { id: att.pid, nick: att.nick, x: att.x, y: att.y, dir: att.dir, a: att.a, look: att.look }
    // 팀 방에서만 함께 온 값. 섬에서는 undefined라 담기지 않는다
    if (att.uid) peer.uid = att.uid
    return peer
  }

  private welcome(self: Att): ServerMsg {
    const peers = this.activeSockets()
      .map((w) => this.getAtt(w)!)
      .filter((a) => a.pid !== self.pid)
      .map((a) => this.peerOf(a))
    return {
      t: 'welcome',
      v: PROTOCOL_VERSION,
      id: self.pid,
      key: self.key,
      island: self.meta.kind === 'island' ? self.meta.index : null,
      cap: self.meta.cap,
      self: this.peerOf(self),
      peers,
    }
  }

  private sendTo(ws: WebSocket, msg: ServerMsg): void {
    try {
      ws.send(JSON.stringify(msg))
    } catch {
      /* 무시 */
    }
  }

  private broadcast(msg: ServerMsg, except?: WebSocket): void {
    const text = JSON.stringify(msg)
    for (const w of this.activeSockets()) {
      if (w === except) continue
      try {
        w.send(text)
      } catch {
        /* 무시 */
      }
    }
  }

  private async armAlarm(): Promise<void> {
    if ((await this.ctx.storage.getAlarm()) == null) {
      await this.ctx.storage.setAlarm(Date.now() + ALARM_MS)
    }
  }

  private closeSoon(ws: WebSocket, code: number): void {
    try {
      ws.close(code)
    } catch {
      /* 무시 */
    }
  }

  /** 메시지 한 건을 받을 토큰이 있으면 true */
  private allow(ws: WebSocket): boolean {
    const now = Date.now()
    let b = this.buckets.get(ws)
    if (!b) {
      b = { tokens: MSG_CAP, ts: now, strikes: 0, strikeTs: now }
      this.buckets.set(ws, b)
    }
    b.tokens = Math.min(MSG_CAP, b.tokens + ((now - b.ts) / 1000) * MSG_REFILL)
    b.ts = now
    if (b.tokens < 1) return false
    b.tokens -= 1
    return true
  }

  /** 이상·과다 메시지를 셈한다. 많이 쌓이면 연결을 끊는다. bad=형식 위반 */
  private strike(ws: WebSocket, bad = false): void {
    const now = Date.now()
    let b = this.buckets.get(ws)
    if (!b) {
      b = { tokens: MSG_CAP, ts: now, strikes: 0, strikeTs: now }
      this.buckets.set(ws, b)
    }
    // 시간이 지나면 조금씩 잊어 준다 (초당 1점)
    b.strikes = Math.max(0, b.strikes - (now - b.strikeTs) / 1000)
    b.strikeTs = now
    b.strikes += bad ? 2 : 1
    if (b.strikes > STRIKE_MAX) {
      try {
        ws.close(CLOSE.POLICY, 'policy')
      } catch {
        /* 무시 */
      }
    }
  }
}
