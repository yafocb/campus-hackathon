import { DoubleSide, Group, MathUtils, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three'
import { HALL_HALF } from './office.js'
import { FRAMES, POSES, TALL, loadSuit, newPaper, setPaper, standPaper } from './sprites.js'

export const floorRing = (n, e, t, i) => {
  const s = new MeshBasicMaterial({ color: e, transparent: true, opacity: t, side: DoubleSide, depthWrite: false })
  const r = new Mesh(new RingGeometry(...n, 40), s)
  r.rotation.x = -Math.PI / 2
  r.position.y = i
  return r
}

export class Actor {
  constructor(e, t) {
    this.group = new Group()
    this.anchor = new Vector3()
    this.target = new Vector3()
    this.speed = 4.5
    this.bounds = { x: HALL_HALF - 1, z: HALL_HALF - 1 }
    this.block = 0
    this.busy = false
    this.paper = newPaper()
    this.ring = floorRing([0.86, 1], '#ffffff', 0.85, 0.07)
    this.suit = ''
    this.pose = 'idle'
    this.time = Math.random() * 2
    this.left = false
    this.drawn = ''
    this.ring.material.color.set(e)
    this.group.add(floorRing([0, 0.84], '#05060d', 0.35, 0.06), this.ring, this.paper)
    this.warp(t)
  }
  wear(e, t) {
    this.ring.material.color.set(e)
    if (t !== this.suit) {
      this.suit = t
      loadSuit(t)
        .then((i) => {
          if (this.suit === t) {
            setPaper(this.paper, i)
          }
        })
        .catch((i) => console.warn('캐릭터 그림을 읽지 못했습니다', i))
    }
  }
  get working() {
    return this.pose === 'work'
  }
  warp(e) {
    this.group.position.copy(e)
    this.target.copy(e)
  }
  update(e, t) {
    const i = this.group.position
    const s = this.target.clone().sub(i)
    const r = s.length()
    const a = r > 0.02
    if (a) {
      if (Math.abs(s.x) > 0.01) {
        this.left = s.x < 0
      }
      i.add(s.normalize().multiplyScalar(Math.min(r, e * this.speed)))
    }
    if (Math.hypot(i.x, i.z) < this.block) {
      const f = Math.atan2(i.z, i.x) + e * 0.8
      i.x = Math.cos(f) * this.block
      i.z = Math.sin(f) * this.block
    }
    i.x = MathUtils.clamp(i.x, -this.bounds.x, this.bounds.x)
    i.z = MathUtils.clamp(i.z, -this.bounds.z, this.bounds.z)
    this.play(a ? (this.speed > 6 ? 'run' : 'walk') : (this.mood ?? (this.busy ? 'work' : 'idle')), e)
    standPaper(this.paper, t)
    this.anchor.set(i.x, (TALL + 0.35) * t * this.group.scale.y, i.z)
  }
  play(e, t) {
    this.time = e === this.pose ? this.time + t : 0
    this.pose = e
    const { row: i, fps: s } = POSES[e]
    const r = Math.floor(this.time * s) % FRAMES
    const a = this.left && (e === 'walk' || e === 'run')
    const o = `${i},${r},${a}`
    if (o === this.drawn) return
    this.drawn = o
    const f = Object.keys(POSES).length
    const [l, c] = a ? [r + 1, r] : [r, r + 1]
    const h = this.paper.geometry.attributes.uv
    ;[
      [l, i],
      [c, i],
      [l, i + 1],
      [c, i + 1],
    ].forEach(([p, d], v) => h.setXY(v, p / FRAMES, 1 - d / f))
    h.needsUpdate = true
  }
  moveBy(e, t) {
    this.target.set(
      MathUtils.clamp(this.group.position.x + e, -this.bounds.x, this.bounds.x),
      0,
      MathUtils.clamp(this.group.position.z + t, -this.bounds.z, this.bounds.z),
    )
  }
  moveTo(e) {
    this.target.copy(e)
  }
}
