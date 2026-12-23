import { CanvasTexture, Group, SRGBColorSpace, Sprite, SpriteMaterial } from 'three'
import { buildHall } from './hall.js'
import { buildProp, disposeGroup } from './props.js'

export const CELL = 1.6

export function cellCenter(n, e) {
  return { x: (n.x + 0.5 - e.w / 2) * CELL, z: (n.z + 0.5 - e.d / 2) * CELL }
}

export function roomBlocks(n, e) {
  return n
    .filter((t) => t.id !== 'carpet' && t.x < e.w && t.z < e.d)
    .map((t) => {
      const i = ['desk', 'shelf', 'piano', 'sofa', 'tank'].includes(t.id)
      const s = t.turn % 2 === 1 && ['tank', 'piano'].includes(t.id)
      const r = i ? 0.95 : t.id === 'lamp' ? 0.4 : 0.61
      return { ...cellCenter(t, e), rx: s ? 0.59 : r, rz: s ? r : i ? 0.59 : 0.48 }
    })
}

export function slide(n, e, t, i, s) {
  const r = (o, f, l, c) =>
    s.every((h) => {
      const p = (v, A) => ((v - h.x) / h.rx) ** 2 + ((A - h.z) / h.rz) ** 2
      const d = p(l, c)
      return d >= 1 || d > p(o, f)
    })
  const a = Math.max(1, Math.ceil(Math.hypot(t, i) / 0.12))
  for (let o = 0; o < a; o++) {
    if (r(n, e, n + t / a, e)) {
      n += t / a
    }
    if (r(n, e, n, e + i / a)) {
      e += i / a
    }
  }
  return { x: n, z: e }
}

export const trophyLabel = (n) => {
  const e = document.createElement('canvas')
  e.width = 512
  e.height = 96
  const t = e.getContext('2d')
  if (t) {
    t.fillStyle = 'rgba(16, 21, 37, 0.88)'
    t.fillRect(0, 0, 512, 96)
    t.fillStyle = '#fff1da'
    t.font = '48px Pixelroborobo, Pretendard, sans-serif'
    t.textAlign = 'center'
    t.textBaseline = 'middle'
    t.fillText(n, 256, 50, 480)
  }
  const i = new CanvasTexture(e)
  i.colorSpace = SRGBColorSpace
  const s = new Sprite(new SpriteMaterial({ map: i, transparent: true }))
  s.scale.set(2.4, 0.45, 1)
  return s
}

export class Room {
  constructor() {
    this.group = new Group()
    this.sig = ''
    this.blocks = []
  }
  move(e, t, i, s) {
    return slide(e, t, i, s, this.blocks)
  }
  sync({ room: e, trophies: t }, i, s) {
    const r = new Map(t.map((h) => [`trophy:${h.id}`, h.title]))
    const a = JSON.stringify([e, i, [...r], s.id])
    if (a === this.sig) return
    this.sig = a
    this.blocks = roomBlocks(e, i)
    disposeGroup(this.group)
    this.group.clear()
    const o = i.w * CELL
    const f = i.d * CELL
    const l = buildHall(s.id, o + 6.4, f + 2.8, true)
    const c = []
    this.tick = (h, p) => {
      l.tick(h, p)
      for (const { x: d, z: v, label: A } of c) {
        const m = Math.abs(d - h.x) < 1.35 && Math.abs((h.z - v) * 0.643 - 0.48) < 0.94
        A.visible = !m
      }
    }
    this.group.add(l.group)
    for (const h of e) {
      if (h.x >= i.w || h.z >= i.d) continue
      const p = r.get(h.id)
      const { x: d, z: v } = cellCenter(h, i)
      if (
        !p &&
        l.furniture(
          h.id,
          d,
          v,
          h.turn,
          e.some((m) => m.z === h.z && Math.abs(m.x - h.x) === 1),
        )
      )
        continue
      const A = buildProp(p === undefined ? h.id : 'trophy')
      A.position.set(d, 0, v)
      if (p !== undefined) {
        A.scale.setScalar(0.78)
        l.contact(d, v, 0.94)
      }
      A.rotation.y = (-h.turn * Math.PI) / 2
      if (p !== undefined) {
        const m = trophyLabel(p)
        m.position.y = 1.72
        A.add(m)
        c.push({ x: d, z: v, label: m })
      }
      this.group.add(A)
    }
  }
}
