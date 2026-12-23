import * as THREE from 'three'
import { FRAMES, newPaper, POSES, sheetOf, show, stand, TALL, type Pose } from './people'

const flat = (radius: [number, number], color: string, opacity: number, y: number) => {
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false })
  const m = new THREE.Mesh(new THREE.RingGeometry(...radius, 40), material)
  m.rotation.x = -Math.PI / 2
  m.position.y = y
  return m
}

/** 동작 그림을 세워 놓은 캐릭터. 3D 물건에 가려지고 앞뒤도 맞는다. 이름표/말풍선은 DOM으로 따로 붙인다. */
export class Avatar {
  group = new THREE.Group()
  /** 이름표를 붙일 머리 위 지점 */
  anchor = new THREE.Vector3()
  target = new THREE.Vector3()
  speed = 4.5
  /** 돌아다닐 수 있는 범위. 작업실과 내 방의 크기가 다르다. flat보다 바깥은 slope만큼 앞뒤가 좁아진다(비스듬히 자른 모서리) */
  bounds = { x: 12, z: 12, flat: 12, slope: 0 }
  /** 가운데 조형물의 반지름. 뚫고 지나가지 않고 돌아서 간다 */
  block = 0
  /** 자리에서 일하는 중. 걷다가 멈추면 노트북을 편다 */
  busy = false
  /** 책상에 앉아 일할 때 그림을 옮기는 거리(월드 단위). y는 위로, x는 오른쪽으로. 얼굴이 책상과 소품에 가리지 않게 자리마다 맞춘다 */
  sitOffset = { x: 0, y: 0 }
  /** 감정 표현이나 축하처럼 잠깐 하는 동작 */
  mood?: Pose
  private paper = newPaper()
  private ring = flat([0.86, 1], '#ffffff', 0.85, 0.07)
  private look = ''
  private pose: Pose = 'idle'
  private time = Math.random() * 2
  private left = false
  private drawn = ''

  constructor(color: string, pos: THREE.Vector3) {
    // 발밑 고리 — 누가 어디 있는지 바로 보이게
    this.ring.material.color.set(color)
    this.group.add(flat([0, 0.84], '#05060d', 0.35, 0.06), this.ring, this.paper)
    this.warp(pos)
  }

  /** 보여 줄 그림(옷 또는 꾸민 차림)과 발밑 고리 색을 바꾼다. suit은 꾸민 그림을 못 만들 때 쓸 원래 옷 */
  wear(color: string, look: string, suit?: string) {
    this.ring.material.color.set(color)
    if (look === this.look) return
    this.look = look
    sheetOf(look, suit)
      .then((map) => {
        // 빠르게 여러 번 바꿔도 가장 마지막으로 고른 그림만 보인다. 못 읽으면 지금 그림을 그대로 둔다
        if (this.look === look) show(this.paper, map)
      })
      .catch((e) => console.warn('캐릭터 그림을 읽지 못했습니다', e))
  }

  /** 책상에 앉아 노트북을 쓰는 중 */
  get working() {
    return this.pose === 'work'
  }

  /** 걷지 않고 바로 옮긴다 */
  warp(pos: THREE.Vector3) {
    this.group.position.copy(pos)
    this.target.copy(pos)
  }

  /** 목표 지점으로 이동하고 동작을 넘긴다. lean은 내려다보는 카메라에서도 키가 그대로 보이게 늘이는 비율 */
  update(dt: number, lean: number) {
    const p = this.group.position
    const d = this.target.clone().sub(p)
    const dist = d.length()
    const walking = dist > 0.02
    if (walking) {
      if (Math.abs(d.x) > 0.01) this.left = d.x < 0
      p.add(d.normalize().multiplyScalar(Math.min(dist, dt * this.speed)))
    }

    const far = Math.hypot(p.x, p.z)
    if (far < this.block) {
      const a = Math.atan2(p.z, p.x) + dt * 0.8
      p.x = Math.cos(a) * this.block
      p.z = Math.sin(a) * this.block
    }
    p.x = this.inX(p.x)
    p.z = this.inZ(p.x, p.z)

    this.play(walking ? (this.speed > 6 ? 'run' : 'walk') : (this.mood ?? (this.busy ? 'work' : 'idle')), dt)
    stand(this.paper, lean)
    // 책상에 앉아 일할 때는 그림을 옮겨 책상 위로 머리·몸통·손이 보이게 한다 (하반신은 책상이 가린다). 이름표도 같이 간다
    const seated = this.pose === 'work'
    const { x, y } = seated ? this.sitOffset : { x: 0, y: 0 }
    this.paper.position.x = x
    this.paper.position.y += y * lean
    this.ring.visible = !seated
    this.anchor.set(p.x + x * this.group.scale.x, (TALL + 0.35 + y) * lean * this.group.scale.y, p.z)
  }

  private play(pose: Pose, dt: number) {
    this.time = pose === this.pose ? this.time + dt : 0
    this.pose = pose
    const { row, fps } = POSES[pose]
    const col = Math.floor(this.time * fps) % FRAMES
    const flip = this.left && (pose === 'walk' || pose === 'run')
    const next = `${row},${col},${flip}`
    if (next === this.drawn) return
    this.drawn = next
    const rows = Object.keys(POSES).length
    const [l, r] = flip ? [col + 1, col] : [col, col + 1]
    const uv = this.paper.geometry.attributes.uv
    ;[[l, row], [r, row], [l, row + 1], [r, row + 1]].forEach(([x, y], i) => uv.setXY(i, x / FRAMES, 1 - y / rows))
    uv.needsUpdate = true
  }

  private inX(x: number) {
    return THREE.MathUtils.clamp(x, -this.bounds.x, this.bounds.x)
  }

  private inZ(x: number, z: number) {
    const max = this.bounds.z - Math.max(0, Math.abs(x) - this.bounds.flat) * this.bounds.slope
    return THREE.MathUtils.clamp(z, -max, max)
  }

  moveBy(dx: number, dz: number) {
    const x = this.inX(this.group.position.x + dx)
    this.target.set(x, 0, this.inZ(x, this.group.position.z + dz))
  }

  moveTo(v: THREE.Vector3) {
    this.target.copy(v)
  }
}
