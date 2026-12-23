/*
 * 섬과 팀 작업실이 함께 쓰는 연결 층.
 *
 * - 연결 코드(room-client)는 레포의 room-client/ 폴더에 있다. 이 파일은 그 코드를 앱 상태와 이어 준다.
 * - 한 화면에서만 붙고, 떠나면 끊는다. 켜고 끄는 판단(어느 화면에서 붙을지)은 island.ts·team.ts가 한다.
 * - 못 붙거나 한도가 차도 앱은 혼자 잘 돌아간다(오류를 던지지 않는다). 그때는 다른 사람이 안 보일 뿐이다.
 * - 내 움직임은 서버를 기다리지 않는다. 그리기는 화면 쪽이 하고, 여기서는 사람 목록·위치만 들고 있는다.
 *
 * 받은 값은 그대로 그림 주소나 HTML에 넣지 않는다. 닉네임은 글자로만, 겉모습 id는 앱이 가진 목록으로만 그린다.
 */
import { Interpolator, RoomClient, type Action, type Emote, type Look, type PeerState, type RoomTarget } from '../../room-client/index'
import { dollIn } from '../core/doll'
import { lookFor, suitOf } from '../state/growth'
import { me, profileOf } from '../state/store'

/** 서버 주소. 코드에 기본값을 두고, 빌드 때 VITE_ROOM_SERVER_URL로 바꿀 수 있다 */
const DEFAULT_URL = 'wss://mogak-room-server.spartzros.workers.dev'
const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ROOM_SERVER_URL
export const ROOM_URL = (envUrl && envUrl.trim()) || DEFAULT_URL

/** 받은 감정표현이 떠 있는 시간(ms) */
export const EMOTE_MS = 2500
/**
 * 감정표현이 사라질 시각. 반드시 벽시계(Date.now)로 적는다.
 * 이름표(tags.ts)와 포즈(space.ts)·로컬 emotes 표(growth.ts)가 모두 Date.now로 견주기 때문이다.
 * performance.now로 적으면 값이 훨씬 작아 받자마자 "이미 지난 것"이 되어 화면에 안 뜬다.
 */
export const emoteUntil = (now = Date.now()): number => now + EMOTE_MS

export interface NetPeer {
  state: PeerState
  interp: Interpolator
  /** 마지막으로 움직인 때(ms). 한 사람이 여러 기기로 붙었을 때 "마지막에 움직인 쪽"을 고르는 데 쓴다 */
  lastMoveAt: number
}

/** 지금 내 겉모습을 room-client가 보내는 형태로 만든다 (앱 상태에서 읽는다). 섬·방이 함께 쓴다 */
export const myLook = (): Look => {
  const id = me().id
  const p = profileOf(id)
  const look: Look = { suit: suitOf(id) }
  const doll = dollIn(lookFor(id))
  if (doll && doll.length) look.doll = doll
  if (p.wear.color) look.color = p.wear.color
  if (p.wear.badge) look.badge = p.wear.badge
  return look
}

/**
 * 한 장소(섬 또는 팀 작업실 하나)와의 연결. 붙을 대상(target)이 달라지면 끊고 다시 붙는다.
 * 섬은 대상이 늘 같고, 팀 작업실은 초대 코드·나의 id(uid)가 바뀌면 다른 대상이 된다.
 */
export class RoomNet {
  private client: RoomClient | null = null
  /** 지금 이 장소에 있는 다른 사람들 */
  readonly peers = new Map<string, NetPeer>()
  /** 머리 위에 잠깐 뜨는 감정표현 (id → 그림글자·사라질 시각) */
  readonly emotes = new Map<string, { e: string; until: number }>()
  private lastLookKey = ''
  /** 지금 붙어 있는(또는 붙으려는) 대상의 표식. 달라지면 다시 붙는다 */
  private sig = ''

  get online(): boolean {
    return this.client?.state === 'online'
  }
  get islandNo(): number | null {
    return this.client?.islandNo ?? null
  }
  /** 이 장소에 있는 사람 수(나 포함). 안 붙었으면 0 */
  get count(): number {
    return this.online ? this.peers.size + 1 : 0
  }

  /**
   * 이 대상에 붙어 있도록 맞춘다. 같은 대상에 이미 붙어 있으면(화면 다시 그리기 등) 아무것도 하지 않고,
   * 대상이 달라졌으면(팀 작업실에서 다른 프로젝트로) 끊고 새로 붙는다. look은 setLook으로 따로 맞춘다.
   */
  protected ensure(target: RoomTarget, nick: string, look: Look, uid?: string): void {
    const sig = `${target.kind}:${target.code ?? ''}:${uid ?? ''}`
    if (this.client && sig === this.sig) return
    if (this.client) this.disconnect()
    this.sig = sig
    this.lastLookKey = JSON.stringify(look)
    const client = new RoomClient({ url: ROOM_URL, target, nick, look, uid })
    this.client = client
    client.on('ready', ({ peers }) => {
      this.peers.clear()
      this.emotes.clear()
      for (const p of peers) this.peers.set(p.id, this.seed(p))
    })
    client.on('join', (p) => this.peers.set(p.id, this.seed(p)))
    client.on('move', (m) => {
      const peer = this.peers.get(m.id)
      if (!peer) return
      peer.state.x = m.x
      peer.state.y = m.y
      peer.state.dir = m.dir
      peer.state.a = m.a
      peer.interp.push(m.x, m.y, performance.now())
      peer.lastMoveAt = performance.now()
    })
    client.on('dress', ({ id, look: lk }) => {
      const peer = this.peers.get(id)
      if (peer) peer.state.look = lk
    })
    client.on('emote', ({ id, e }) => this.emotes.set(id, { e, until: emoteUntil() }))
    client.on('leave', (id) => {
      this.peers.delete(id)
      this.emotes.delete(id)
    })
    client.connect()
  }

  private seed(p: PeerState): NetPeer {
    const interp = new Interpolator()
    interp.push(p.x, p.y, performance.now())
    return { state: p, interp, lastMoveAt: performance.now() }
  }

  /** 이 장소를 떠날 때 끊는다. 다른 사람 화면에서 나는 사라진다 */
  disconnect(): void {
    if (!this.client) return
    this.client.close()
    this.client = null
    this.peers.clear()
    this.emotes.clear()
    this.lastLookKey = ''
    this.sig = ''
  }

  /**
   * 섬에서 쓰는 보내기: 좌표를 정수로 반올림하고 걷기/서 있기만 보낸다.
   * 섬은 좌표 단위가 커서(수백) 반올림해도 티가 안 난다.
   */
  send(x: number, y: number, face: number, moving: boolean): void {
    this.client?.move(Math.round(x), Math.round(y), face < 0 ? -1 : 1, moving ? 'walk' : ('idle' as Action))
  }

  /**
   * 작업실에서 쓰는 보내기: 좌표가 -12~12쯤이라 반올림하면 한 걸음씩 튄다. 소수 둘째 자리까지 보내고,
   * 걷기·뛰기·앉아서 일하기·서 있기를 그대로 보낸다. (room-client가 초당 4번으로 묶고, 안 바뀌면 안 보낸다)
   */
  sendPose(x: number, y: number, face: number, a: Action): void {
    const round2 = (n: number) => Math.round(n * 100) / 100
    this.client?.move(round2(x), round2(y), face < 0 ? -1 : 1, a)
  }

  /** 감정표현을 다른 사람에게 보낸다 (👋 👏 ❤️ ☕) */
  sendEmote(e: Emote): void {
    this.client?.emote(e)
  }

  /** 겉모습이 바뀌었으면 알린다 (안 바뀌었으면 보내지 않는다) */
  setLook(look: Look): void {
    const key = JSON.stringify(look)
    if (key === this.lastLookKey) return
    this.lastLookKey = key
    this.client?.setLook(look)
  }
}
