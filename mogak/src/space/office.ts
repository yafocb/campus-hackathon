import { Vector3, type Scene } from 'three'
import type { Pt, Seat, Station } from './plate/types.ts'
import { PPU, PlateRoom } from './plate/plate.ts'
import { plateOf } from './plate/rooms/index.ts'
import { groundDistance } from './plate/walk.ts'
import { Signs } from './signs.ts'
import { allTasks, currentWorld, hasUnlock, me, progressOf, setStatus, state } from '../state/store.js'
import { useStation } from '../ui/facilities/index.ts'

/** space.js 가 만들어 둔 캐릭터. (actor.js) */
export interface ActorLike {
  group: { position: Vector3; scale: { setScalar(n: number): void } }
  sitting: 'front' | 'back' | null
  busy: boolean
  left: boolean
  show(dt: number, stretch: number, moving: boolean, running: boolean): void
}

interface InputLike {
  readonly x: number
  readonly z: number
  readonly run: boolean
  reset(): void
}

interface Member {
  id: string
  name: string
  isMe?: boolean
}

interface Walker {
  id: string
  actor: ActorLike
  at: Pt
  route: Pt[]
  arrive: (() => void) | null
  seat: Seat | null
  /** 의자로 오르내리는 짧은 동작 */
  hop: { from: Pt; to: Pt; t: number; end: () => void } | null
  /** 가상 팀원이 다음 행동까지 기다리는 시간 */
  wait: number
  running: boolean
}

/** 한 픽셀짜리 캐릭터 그림이 배율 1에서 차지하는 그림 픽셀 */
const SPRITE_UNIT = (3.4 / 116) * PPU
/** 바닥 픽셀로 잰 걷기·달리기 속도 (카페 기준. 캐릭터가 작은 방에서는 pace 만큼 줄인다) */
const WALK = 330
const RUN = 540
/** 의자에 이만큼 다가가야 앉을 수 있다 */
const SEAT_REACH = 78
const HOP = 0.26

export type Near = { kind: 'seat'; seat: Seat; by: string | null } | { kind: 'station'; station: Station } | null

/** 팀 작업실: 그림 룸 위에서 걷기, 앉기, 시설물 쓰기를 맡는다. */
export class Office {
  private room: PlateRoom | null = null
  private people = new Map<string, Walker>()
  private taken = new Map<string, string>()
  private signs: Signs
  private hint = 0
  near: Near = null

  constructor(
    private scene: Scene,
    private actors: Map<string, ActorLike>,
    private input: InputLike,
    layer: HTMLElement,
    private project: (v: Vector3) => { x: number; y: number; visible: boolean },
  ) {
    this.signs = new Signs(layer, project)
    this.signs.onUse = () => this.interact()
    this.signs.onAlso = () => this.openDesk()
  }

  get active() {
    return !!this.room
  }

  /** 세계관에 맞는 방을 준비한다. 같은 방이면 그대로 둔다. */
  prepare() {
    const def = plateOf(currentWorld().id)
    if (this.room?.def === def) return false
    if (this.room) {
      this.scene.remove(this.room.group)
      this.room.dispose()
    }
    const room = new PlateRoom(def)
    this.room = room
    this.scene.add(room.group)
    room.ready.catch((e) => console.error('작업실 그림을 열지 못했습니다', e))
    this.signs.setStations(
      def.stations,
      (s) => room.world(s.label),
      (s) => this.tapStation(s),
    )
    return true
  }

  /** 업무가 바뀔 때마다 불린다. 칠판 이름표에 지금 진행률을 적는다. */
  refresh() {
    this.signs.setValue('board', `${Math.round(progressOf() * 100)}%`)
  }

  setVisible(on: boolean) {
    if (this.room) this.room.group.visible = on
    if (!on) {
      this.signs.prompt(null)
      this.signs.update(false)
    }
  }

  /** 모두를 제자리에 놓는다 (처음 들어왔거나 프로젝트·보는 사람이 바뀌었을 때) */
  enter(members: Member[]) {
    const room = this.room!
    this.people.clear()
    this.taken.clear()
    room.laptopsOff()
    this.near = null
    const desks = room.def.seats.filter((s) => s.use === 'desk')
    const order = [0, 1, 3, 2, 4].map((i) => desks[i]).concat(desks.slice(5)).filter(Boolean)
    members.forEach((m, i) => {
      const actor = this.actors.get(m.id)
      if (!actor) return
      actor.sitting = null
      actor.busy = false
      const w: Walker = { id: m.id, actor, at: room.def.spawn, route: [], arrive: null, seat: null, hop: null, wait: 6 + Math.random() * 14, running: false }
      this.people.set(m.id, w)
      if (m.isMe) return
      const seat = this.hasWork(m.id) ? order.find((s) => !this.taken.has(s.id)) : undefined
      if (seat) {
        w.at = seat.at
        this.settle(w, seat)
      } else w.at = room.walk.nearest(room.def.strolls[i % room.def.strolls.length])
    })
  }

  private hasWork(id: string) {
    return allTasks().some((t: { ownerId?: string; done: boolean }) => t.ownerId === id && !t.done)
  }

  private get mine() {
    return this.people.get(me().id)
  }

  /** 내가 앉아 있는 자리 */
  get seated() {
    const w = this.mine
    return w?.seat && !w.hop ? w.seat : null
  }

  // ── 앉기와 일어나기 ────────────────────────────────

  private settle(w: Walker, seat: Seat) {
    this.taken.set(seat.id, w.id)
    w.seat = seat
    w.at = seat.at
    w.actor.sitting = seat.face
    w.actor.busy = seat.use === 'desk'
    if (seat.laptop && seat.use === 'desk') this.room!.showLaptop(seat.laptop, true)
  }

  private sit(w: Walker, seat: Seat, done?: () => void) {
    if (this.taken.has(seat.id)) return false
    this.taken.set(seat.id, w.id)
    this.go(w, seat.from, () => {
      w.actor.left = seat.at[0] < w.at[0]
      w.hop = {
        from: w.at,
        to: seat.at,
        t: 0,
        end: () => {
          this.settle(w, seat)
          done?.()
        },
      }
    })
    return true
  }

  private stand(w: Walker, done?: () => void) {
    const { seat } = w
    if (!seat || w.hop) return
    w.actor.sitting = null
    w.actor.busy = false
    if (seat.laptop) this.room!.showLaptop(seat.laptop, false)
    w.hop = {
      from: seat.at,
      to: this.room!.walk.nearest(seat.from),
      t: 0,
      end: () => {
        w.seat = null
        this.taken.delete(seat.id)
        done?.()
      },
    }
  }

  /** 가는 길에 마음을 바꾸면 맡아 둔 자리를 놓는다 */
  private cancel(w: Walker) {
    w.route = []
    w.arrive = null
    if (!w.seat && !w.hop) for (const [seat, id] of this.taken) if (id === w.id) this.taken.delete(seat)
  }

  private go(w: Walker, to: Pt, arrive: (() => void) | null = null) {
    w.route = this.room!.walk.path(w.at, to)
    w.arrive = arrive
    if (!w.route.length) {
      w.arrive = null
      arrive?.()
    }
  }

  // ── 상호작용 ───────────────────────────────────────

  /** 가장 가까운 것 하나만 고른다. 범위 밖이면 아무것도 고르지 않는다. */
  private look(): Near {
    const w = this.mine
    const room = this.room
    if (!w || !room || w.seat || w.hop) return null
    let best: Near = null
    let near = 1
    for (const seat of room.def.seats) {
      const d = groundDistance(w.at, seat.from) / (SEAT_REACH * room.pace)
      const by = this.taken.get(seat.id) ?? null
      if (d < near && by !== w.id) [near, best] = [d, { kind: 'seat', seat, by }]
    }
    for (const station of room.def.stations) {
      const d = Math.min(...station.at.map((p) => groundDistance(w.at, p))) / station.reach
      if (d < near) [near, best] = [d, { kind: 'station', station }]
    }
    return best
  }

  /** E: 앉아 있으면 일어나고, 아니면 가까운 자리나 시설물 하나를 쓴다. */
  interact() {
    const w = this.mine
    if (!w || state.panel) return
    if (w.seat) {
      if (!w.hop) {
        this.stand(w)
        setStatus('자리에서 일어났어요')
      }
      return
    }
    const near = this.look()
    if (!near) return
    if (near.kind === 'seat') {
      if (near.by) return
      this.sit(w, near.seat, () => {
        if (near.seat.use === 'lounge') return setStatus('편하게 앉아 쉬는 중 ☕')
        const task = allTasks().find((t: { ownerId?: string; done: boolean; title: string }) => !t.done && t.ownerId === me().id)
        setStatus(task ? `${task.title} 하는 중` : '자리에서 작업 중')
        this.openDesk()
      })
    } else useStation(near.station.kind)
  }

  /** 앉은 자리에서 내 담당 업무를 연다 */
  openDesk() {
    if (this.seated?.use === 'desk' && !state.panel) useStation('desk')
  }

  private tapStation(s: Station) {
    const w = this.mine
    if (!w || state.panel) return
    if (this.near?.kind === 'station' && this.near.station === s) return this.interact()
    const to = [...s.at].sort((a, b) => groundDistance(w.at, a) - groundDistance(w.at, b))[0]
    this.walkTo(to)
  }

  /** 바닥을 누르면 그 자리로 걸어간다 */
  walkTo(to: Pt) {
    const w = this.mine
    if (!w || w.hop || state.panel) return
    if (w.seat) {
      this.hint = 1.6
      return
    }
    this.cancel(w)
    this.go(w, this.room!.walk.nearest(to))
  }

  // ── 매 프레임 ──────────────────────────────────────

  frame(dt: number, stretch: number) {
    const room = this.room
    if (!room) return
    const mine = this.mine
    if (mine) this.steer(mine, dt)
    for (const w of this.people.values()) {
      if (w !== mine) this.live(w, dt)
      this.step(w, dt, stretch)
    }
    this.near = state.panel ? null : this.look()
    this.tell(dt)
  }

  private steer(w: Walker, dt: number) {
    const { x, z } = this.input
    if (!x && !z) return
    if (w.hop) return
    if (w.seat) {
      // 앉아 있을 때는 움직이지 않는다. 대신 일어나는 법을 알려 준다
      this.hint = 1.6
      return
    }
    this.cancel(w)
    w.running = this.input.run && hasUnlock('run')
    const speed = (w.running ? RUN : WALK) * this.room!.pace * dt
    const len = Math.max(1, Math.hypot(x, z))
    const next = this.room!.walk.slide(w.at, (x / len) * speed, (z / len) * speed)
    if (Math.abs(next[0] - w.at[0]) > 0.2) w.actor.left = next[0] < w.at[0]
    w.at = next
  }

  /** 가상 팀원: 할 일이 남았으면 주로 앉아 있고, 가끔 일어나 걷는다 */
  private live(w: Walker, dt: number) {
    if (w.hop || w.route.length) return
    w.wait -= dt
    if (w.wait > 0) return
    const { strolls, seats } = this.room!.def
    if (w.seat) {
      w.wait = 4 + Math.random() * 6
      return this.stand(w, () => this.go(w, strolls[Math.floor(Math.random() * strolls.length)]))
    }
    const seat = this.hasWork(w.id) && Math.random() < 0.75 ? seats.find((s) => s.use === 'desk' && !this.taken.has(s.id)) : undefined
    w.wait = seat ? 24 + Math.random() * 30 : 5 + Math.random() * 7
    if (seat) this.sit(w, seat)
    else this.go(w, strolls[Math.floor(Math.random() * strolls.length)])
  }

  private step(w: Walker, dt: number, stretch: number) {
    const room = this.room!
    let moving = false
    let lift = 0
    if (w.hop) {
      const h = w.hop
      h.t = Math.min(1, h.t + dt / HOP)
      const k = h.t * h.t * (3 - 2 * h.t)
      w.at = [h.from[0] + (h.to[0] - h.from[0]) * k, h.from[1] + (h.to[1] - h.from[1]) * k]
      lift = Math.sin(h.t * Math.PI) * 26 * room.pace
      if (h.t === 1) {
        w.hop = null
        h.end()
      }
    } else if (w.route.length) {
      let left = (w.id === me().id ? (w.running ? RUN : WALK) : 210) * room.pace * dt
      while (left > 0 && w.route.length) {
        const to = w.route[0]
        const far = groundDistance(w.at, to)
        if (Math.abs(to[0] - w.at[0]) > 1) w.actor.left = to[0] < w.at[0]
        if (far <= left) {
          w.at = to
          w.route.shift()
          left -= far
        } else {
          w.at = [w.at[0] + ((to[0] - w.at[0]) * left) / far, w.at[1] + ((to[1] - w.at[1]) * left) / far]
          left = 0
        }
      }
      moving = true
      if (!w.route.length) {
        const done = w.arrive
        w.arrive = null
        done?.()
      }
    } else moving = w.id === me().id && !w.seat && !state.panel && !!(this.input.x || this.input.z)
    const s = room.scaleAt(w.at[1])
    w.actor.group.position.copy(room.world(w.at, lift))
    w.actor.group.scale.setScalar(s / SPRITE_UNIT)
    w.actor.show(dt, stretch, moving, w.running)
  }

  private tell(dt: number) {
    const w = this.mine
    const room = this.room!
    this.hint = Math.max(0, this.hint - dt)
    /** 카페 캐릭터 기준의 높이를 이 자리의 캐릭터 크기에 맞춘다 */
    const head = (p: Pt, up: number) => room.world(p, (up * room.scaleAt(p[1])) / 1.45)
    let near: string | undefined
    if (!w || state.panel || w.hop) this.signs.prompt(null)
    else if (w.seat) {
      const desk = w.seat.use === 'desk'
      this.signs.prompt({
        at: head(w.at, 236),
        title: this.hint ? '앉아 있을 때는 움직일 수 없어요' : w.seat.name,
        verb: '일어나기',
        also: desk ? '내 업무 보기' : undefined,
      })
    } else if (this.near?.kind === 'seat') {
      const { seat, by } = this.near
      const who = by && state.members.find((m: Member) => m.id === by)
      this.signs.prompt(
        who
          ? { at: head(seat.at, 236), title: `${who.name}님이 쓰고 있는 자리예요` }
          : { at: head(seat.at, 150), title: seat.name, verb: '앉기' },
      )
    } else if (this.near?.kind === 'station') {
      const { station } = this.near
      near = station.id
      this.signs.prompt({ at: room.world(station.label), title: station.name, verb: station.verb })
    } else this.signs.prompt(null)
    const foot = w && this.project(room.world(w.at))
    const top = w && this.project(head(w.at, 168))
    this.signs.update(!state.panel, near, foot && top ? { x: foot.x, top: top.y, bottom: foot.y, half: (foot.y - top.y) * 0.24 } : undefined)
  }

  /** 카메라가 볼 자리: 그림 좌표의 중심과 세로 길이 */
  frameView(w: number, h: number, view: number) {
    const { size, show } = this.room!.def
    const ratio = w / h
    const dock = Math.min(150, h * 0.2)
    const wide = size.w / ratio
    const tall = ((show[1] - show[0]) * h) / Math.max(160, h - dock)
    let height = Math.min(wide, tall) / (this.room!.def.zoom ?? 1)
    const at = this.mine?.at ?? this.room!.def.spawn
    if (view === 2) {
      height = Math.max(tall, wide * 1.0)
      return { x: size.w / 2, y: show[0] + height / 2 - (height - tall) / 2, height }
    }
    if (view === 1) height /= 1.55
    const width = height * ratio
    const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)))
    const x = clamp(at[0], width / 2, size.w - width / 2)
    const y = clamp(at[1] - height * 0.06, height / 2, Math.max(height / 2, size.h - height / 2))
    return { x, y: view === 1 ? y : clamp(y, show[0] + height / 2, Math.max(show[0] + height / 2, size.h - height / 2)), height }
  }

  /** 그림 좌표를 3D 바닥 자리로 */
  place(p: Pt) {
    return this.room!.world(p)
  }

  get unit() {
    return PPU
  }

  get back() {
    return this.room?.def.back ?? '#050718'
  }
}
