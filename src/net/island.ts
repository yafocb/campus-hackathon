/*
 * 홈 섬에서 "진짜 다른 사람들"과 연결하는 가운데 지점.
 *
 * - 연결 코드(room-client)는 레포의 room-client/ 폴더에 있다. 이 파일은 그 코드를 앱 상태와 이어 준다.
 * - 섬 화면일 때만 붙고, 섬을 떠나면(방·대시보드 등) 끊는다. syncIsland()가 화면을 보고 켜고 끈다.
 * - 못 붙거나 한도가 차도 섬은 혼자 잘 돌아간다(오류를 던지지 않는다). 그때는 다른 사람이 안 보일 뿐이다.
 * - 내 움직임은 서버를 기다리지 않는다. 그리기는 campus.ts가 하고, 여기서는 사람 목록·위치만 들고 있는다.
 *
 * 받은 값은 그대로 그림 주소나 HTML에 넣지 않는다. 닉네임은 글자로만, 겉모습 id는 앱이 가진 목록으로만 그린다.
 */
import { Interpolator, RoomClient, type Action, type Look, type PeerState } from '../../room-client/index'
import { dollIn } from '../core/doll'
import { lookFor, suitOf } from '../state/growth'
import { me, profileOf, state } from '../state/store'

/** 서버 주소. 코드에 기본값을 두고, 빌드 때 VITE_ROOM_SERVER_URL로 바꿀 수 있다 */
const DEFAULT_URL = 'wss://mogak-room-server.spartzros.workers.dev'
const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ROOM_SERVER_URL
export const ROOM_URL = (envUrl && envUrl.trim()) || DEFAULT_URL

export interface IslandPeer {
  state: PeerState
  interp: Interpolator
}

const seed = (p: PeerState): IslandPeer => {
  const interp = new Interpolator()
  interp.push(p.x, p.y, performance.now())
  return { state: p, interp }
}

/** 지금 내 겉모습을 room-client가 보내는 형태로 만든다 (앱 상태에서 읽는다) */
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

class IslandNet {
  private client: RoomClient | null = null
  /** 지금 섬에 있는 다른 사람들 */
  readonly peers = new Map<string, IslandPeer>()
  /** 머리 위에 잠깐 뜨는 감정표현 (id → 그림글자·사라질 시각) */
  readonly emotes = new Map<string, { e: string; until: number }>()
  private lastLookKey = ''

  get online(): boolean {
    return this.client?.state === 'online'
  }
  get islandNo(): number | null {
    return this.client?.islandNo ?? null
  }
  /** 섬에 있는 사람 수(나 포함). 안 붙었으면 0 */
  get count(): number {
    return this.online ? this.peers.size + 1 : 0
  }

  /** 섬에 들어올 때 한 번 붙는다. 이미 붙어 있으면(화면 다시 그리기 등) 아무것도 하지 않는다 */
  connect(nick: string, look: Look): void {
    if (this.client) return
    this.lastLookKey = JSON.stringify(look)
    const client = new RoomClient({ url: ROOM_URL, target: { kind: 'island' }, nick, look })
    this.client = client
    client.on('ready', ({ peers }) => {
      this.peers.clear()
      this.emotes.clear()
      for (const p of peers) this.peers.set(p.id, seed(p))
    })
    client.on('join', (p) => this.peers.set(p.id, seed(p)))
    client.on('move', (m) => {
      const peer = this.peers.get(m.id)
      if (!peer) return
      peer.state.x = m.x
      peer.state.y = m.y
      peer.state.dir = m.dir
      peer.state.a = m.a
      peer.interp.push(m.x, m.y, performance.now())
    })
    client.on('dress', ({ id, look: lk }) => {
      const peer = this.peers.get(id)
      if (peer) peer.state.look = lk
    })
    client.on('emote', ({ id, e }) => this.emotes.set(id, { e, until: performance.now() + 2500 }))
    client.on('leave', (id) => {
      this.peers.delete(id)
      this.emotes.delete(id)
    })
    client.connect()
  }

  /** 섬을 떠날 때 끊는다. 다른 사람 화면에서 나는 사라진다 */
  disconnect(): void {
    if (!this.client) return
    this.client.close()
    this.client = null
    this.peers.clear()
    this.emotes.clear()
    this.lastLookKey = ''
  }

  /** 지금 내 자리·바라보는 쪽·동작을 알린다 (room-client가 초당 4번으로 묶고, 안 바뀌면 안 보낸다) */
  send(x: number, y: number, face: number, moving: boolean): void {
    this.client?.move(Math.round(x), Math.round(y), face < 0 ? -1 : 1, moving ? 'walk' : ('idle' as Action))
  }

  /** 겉모습이 바뀌었으면 알린다 (안 바뀌었으면 보내지 않는다) */
  setLook(look: Look): void {
    const key = JSON.stringify(look)
    if (key === this.lastLookKey) return
    this.lastLookKey = key
    this.client?.setLook(look)
  }
}

export const island = new IslandNet()

/** 화면에 맞춰 섬 연결을 켜고 끈다. main의 render가 그릴 때마다 한 번 부른다 (ambience와 같은 방식) */
export const syncIsland = (): void => {
  if (state.screen === 'campus') {
    island.connect(me().name, myLook())
    island.setLook(myLook())
  } else {
    island.disconnect()
  }
}
