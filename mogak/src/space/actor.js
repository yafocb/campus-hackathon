import { DoubleSide, Group, MathUtils, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three'
import { FRAME, FRAMES, POSES, SIT_KEEP, TALL, UNIT, loadBacks, loadSuit, newPaper, setPaper, showBack, standPaper } from './sprites.js'

/** 넓은 공간의 반쪽 길이 (방마다 bounds 로 다시 좁힌다) */
const HALL_HALF = 13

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
    this.shade = floorRing([0, 0.84], '#05060d', 0.35, 0.06)
    /** 앉은 방향. null 이면 서 있다 */
    this.sitting = null
    this.back = null
    this.suit = ''
    this.pose = 'idle'
    this.time = Math.random() * 2
    this.left = false
    this.drawn = ''
    this.ring.material.color.set(e)
    this.group.add(this.shade, this.ring, this.paper)
    this.warp(t)
  }
  wear(e, t) {
    this.ring.material.color.set(e)
    if (t !== this.suit) {
      this.suit = t
      if (this.back) showBack(this.back, t)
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
    this.show(e, t, a, this.speed > 6)
  }
  /** 지금 자세를 그린다. dt 초, stretch 는 카메라 각도 보정 */
  show(dt, stretch, moving, running) {
    const { sitting } = this
    const at = this.group.position
    this.ring.visible = this.shade.visible = !sitting
    const still = sitting ? 'idle' : this.busy ? 'work' : 'idle'
    this.play(moving ? (running ? 'run' : 'walk') : (this.mood ?? still), dt)
    standPaper(this.paper, stretch)
    // 앉아서 일할 때는 타자를 치듯 살짝 들썩인다
    const typing = sitting && this.busy && !this.mood && Math.sin(this.time * 1.7) > -0.4
    if (typing && Math.sin(this.time * 17) > 0.2) this.paper.position.y -= UNIT * 0.8 * stretch
    const turned = sitting === 'back' && !this.mood
    if (turned && !this.back) this.turn()
    if (this.back) {
      this.back.visible = turned
      this.back.scale.y = stretch * SIT_KEEP
      this.back.position.y = this.paper.position.y + ((1 - SIT_KEEP) / 2) * FRAME.h * UNIT * stretch
    }
    this.paper.visible = !turned && !!this.paper.material.map
    this.anchor.set(at.x, (TALL + 0.35) * stretch * this.group.scale.y + at.y, at.z)
  }
  /** 뒷모습 준비 */
  turn() {
    this.back = newPaper()
    this.group.add(this.back)
    loadBacks()
      .then((t) => {
        setPaper(this.back, t)
        showBack(this.back, this.suit)
      })
      .catch((e) => console.warn('뒷모습 그림을 읽지 못했습니다', e))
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
