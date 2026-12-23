import { Group, Vector3 } from 'three'
import { roleOf } from '../domain/roles.js'
import { Actor } from './actor.js'
import { createInput } from './input.js'
import { moodOf } from './moods.js'
import { HALL_HALF, buildOffice } from './office.js'
import { RING_COLORS, disposeGroup } from './props.js'
import { CELL, Room } from './room.js'
import { Tags } from './tags.js'
import { PITCH, roomViewTarget, viewHeight } from './view.js'
import { createWorld } from './world.js'
import {
  DONE_BUBBLE,
  EMOTES,
  allTasks,
  bubbles,
  currentWorld,
  emote,
  hasUnlock,
  me,
  newLevel,
  profileOf,
  quest,
  roomSizeOf,
  setStatus,
  state,
  subProgress,
  suitOf,
} from '../state/store.js'
import { percent } from '../ui/dom.js'

export const EMOTE_POSES = { '👋': 'wave', '👏': 'joy', '❤️': 'joy', [DONE_BUBBLE]: 'joy' }

export const createSpace = (n, e) => {
  const t = createWorld(n)
  let i = new Group()
  let s = []
  let r
  let a = ''
  const o = new Room()
  t.scene.add(o.group)
  const f = createInput(() => p && !state.panel)
  const l = new Tags(e, t)
  const c = new Map()
  const h = new Map()
  for (const V of state.members) {
    const N = new Actor(V.avatarColor, new Vector3())
    t.scene.add(N.group)
    c.set(V.id, N)
    h.set(V.id, N.anchor)
  }
  l.sync(state.members)
  let p = false
  let d = []
  let v = true
  let A = ''
  let m = false
  const u = new Map()
  const g = new Map()
  const x = () => {
    g.clear()
    for (const V of state.members) {
      if (V.isMe) continue
      const N = s.filter((C) => ![...g.values()].includes(C))
      const _ = N.find((C) => C.role === V.role) ?? N[0]
      if (_) {
        g.set(V.id, _)
      }
    }
  }
  const P = (V) => {
    const N = state.project.topics.flatMap((_) => _.subs).filter((_) => _.role === V.role)
    return N.length ? N.reduce((_, C) => _ + subProgress(C.id), 0) / N.length : null
  }
  const R = (V) => allTasks().some((N) => N.ownerId === V.id && !N.done)
  const D = () => {
    const V = state.place === 'office'
    x()
    const N = roomSizeOf(state.host)
    d = V ? state.members : state.members.filter((_) => _.isMe || _.id === state.host)
    i.visible = V
    o.group.visible = !V
    for (const [_, C] of c) {
      const j = d.findIndex((K) => K.id === _)
      C.group.visible = j >= 0
      if (!(j < 0))
        if (V) {
          C.bounds = { x: HALL_HALF - 1.65, z: HALL_HALF - 3.7 }
          C.block = 3.3
          C.group.scale.setScalar(0.79)
          const K = d[j]
          const ve = g.get(K.id)
          C.busy = !!ve && R(K)
          u.set(K.id, 6 + Math.random() * 12)
          const q = ((j + 0.5) / d.length) * Math.PI * 2
          C.warp(
            K.isMe
              ? new Vector3(1.75, 0, 4.65)
              : C.busy
                ? ve.seat.clone()
                : new Vector3(Math.cos(q) * 5.4, 0, Math.sin(q) * 5.4),
          )
        } else {
          C.block = 0
          C.busy = false
          C.group.scale.setScalar(0.59)
          C.bounds = { x: (N.w * CELL) / 2 - 0.94, z: (N.d * CELL) / 2 - 0.94 }
          C.warp(new Vector3(j * 1.72 - 0.72, 0, (N.d * CELL) / 2 - 1.22))
        }
    }
  }
  const y = () => {
    if (state.panel) {
      f.reset()
    }
    const V = currentWorld()
    t.setMood(moodOf(V), state.place === 'room')
    if (state.place === 'office' && a !== V.id) {
      t.scene.remove(i)
      disposeGroup(i)
      ;({ group: i, desks: s, tick: r } = buildOffice(V))
      t.scene.add(i)
      a = V.id
      x()
    }
    const N = [state.place, state.host, me().id, state.current, roomSizeOf(state.host).w].join()
    if (N !== A) {
      A = N
      f.reset()
      v = true
      D()
    }
    for (const C of state.members) {
      c.get(C.id)?.wear(RING_COLORS[profileOf(C.id).wear.color ?? ''] ?? C.avatarColor, suitOf(C.id))
    }
    m = !!newLevel()
    if (state.place === 'room') {
      o.sync(profileOf(state.host), roomSizeOf(state.host), V)
    }
  }
  const S = (V) => {
    if (state.place === 'office')
      for (const N of state.members) {
        if (N.isMe) continue
        const _ = c.get(N.id)
        if (!_) continue
        const C = (u.get(N.id) ?? 0) - V
        u.set(N.id, C)
        if (C > 0) continue
        const j = g.get(N.id)
        _.busy = !_.busy && !!j && R(N)
        const K = Math.random() * Math.PI * 2
        const ve = 5 + Math.random() * 3.5
        _.moveTo(_.busy ? j.seat.clone() : new Vector3(Math.cos(K) * ve, 0, Math.sin(K) * ve))
        u.set(N.id, (_.busy ? 14 : 5) + Math.random() * 8)
      }
  }
  addEventListener('keydown', (V) => {
    if (!p || state.panel || V.repeat || V.isComposing || V.target?.closest?.('input, textarea, select')) return
    const N = EMOTES[Number(V.key) - 1]
    if (N) {
      emote(N)
    }
  })
  const w = () => {
    const V = c.get(me().id)
    if (!V || V.busy || state.place !== 'office' || quest().finishedAt) return
    const N = [...g.values()]
    return s
      .map((C) => ({ d: C, dist: C.seat.distanceTo(V.group.position) }))
      .filter(({ d: C, dist: j }) => j < 3.4 && !N.includes(C))
      .sort((C, j) => C.dist - j.dist)[0]?.d
  }
  const b = () => {
    const V = c.get(me().id)
    const N = w()
    if (!V || V.busy) return
    if (!N) return setStatus('잠깐 쉬는 중 ☕')
    V.busy = true
    V.moveTo(N.seat)
    const _ = allTasks().find((C) => !C.done && C.ownerId === me().id)
    setStatus(_ ? `${_.title} 하는 중` : `${roleOf(N.role).label} 자리에서 작업 중`)
  }
  l.onSit = b
  const I = new Vector3()
  const k = new Vector3(0, 9.6, 20)
  const O = new Vector3()
  const G = new Vector3()
  const Z = new Vector3(0, Math.sin(PITCH) * 24, Math.cos(PITCH) * 24)
  t.onFrame((V) => {
    const N = c.get(me().id)
    if (N) {
      const j = f.run && hasUnlock('run')
      N.speed = j ? 8 : 4.5
      const K = (j ? 11 : 6) / Math.max(1, Math.hypot(f.x, f.z))
      if (f.x || f.z) {
        N.busy = false
        if (state.place === 'room') {
          const ve = N.group.position
          const q = (V * N.speed) / Math.max(1, Math.hypot(f.x, f.z))
          const ee = o.move(ve.x, ve.z, f.x * q, f.z * q)
          N.moveBy(ee.x - ve.x, ee.z - ve.z)
        } else {
          N.moveBy(f.x * K * V * 2.2, f.z * K * V * 2.2)
        }
      }
      if (f.consumeInteract() && state.place === 'office' && !quest().finishedAt) {
        b()
      }
    }
    if (N) {
      const j = N.group.position
      const K = t.camera
      const ve = n.clientWidth || innerWidth
      const q = n.clientHeight || innerHeight
      const ee = ve / q
      const le = state.view === 2
      const re = state.place === 'room'
      const fe = roomSizeOf(state.host)
      const xe = viewHeight(ee, q, re, fe.w * CELL, fe.d * CELL, state.view)
      if (K.top !== xe / 2 || K.right !== (xe * ee) / 2) {
        K.top = xe / 2
        K.bottom = -K.top
        K.right = K.top * ee
        K.left = -K.right
        K.updateProjectionMatrix()
      }
      const ze = state.view === 0
      if (re) {
        G.set(...roomViewTarget(j.x, j.z, ee, q, fe.d * CELL, state.view))
      } else {
        const ye = ze ? Math.min(1, 0.75 / ee) : 1
        const Je = ze ? Math.max(-6, j.z * 0.61 - 3.8) : j.z
        G.set(le ? 0 : j.x * ye, 1.85, le ? 0 : Je)
      }
      const je = re ? o.tick : r
      je?.(j, performance.now() / 1e3)
      if (v || le) {
        O.copy(G)
      } else {
        O.lerp(G, 1 - Math.exp(-11 * V))
      }
      v = false
      k.copy(O).add(Z)
      K.position.copy(k)
      K.lookAt(O)
      K.updateMatrixWorld()
    }
    const _ = Math.hypot(k.y - O.y, k.z - O.z) / (k.z - O.z)
    for (const [j, K] of c) {
      const ve = bubbles.get(j)
      K.mood = ve && ve.until > Date.now() ? EMOTE_POSES[ve.text] : m && j === me().id ? 'joy' : undefined
      K.update(V, _)
      h.set(j, K.anchor)
    }
    const C = w()
    if (C) {
      const j = roleOf(C.role)
      const K = P(C)
      I.set(C.seat.x, 2.3 * _, C.seat.z)
      l.offer(I, `${j.emoji} ${j.label}${K === null ? '' : ` ${percent(K)}`}`)
    } else {
      l.offer(null)
    }
    l.update(d, h)
    S(V)
  })
  const Q = (V) => {
    if (!V) {
      f.reset()
      v = true
      A = ''
    }
    p = V
    n.hidden = !V
    e.hidden = !V
    if (V) {
      t.start()
    } else {
      t.stop()
    }
  }
  return {
    show: () => {
      y()
      Q(true)
    },
    hide: () => Q(false),
    attachJoystick: f.attachJoystick,
  }
}
