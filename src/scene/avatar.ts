import { Rig } from './rig'
import { catalog } from './wardrobe'
import * as THREE from 'three'
import { ROOM_HALF } from './room'

export class Avatar {
  group = new THREE.Group()
  /** 이름표를 붙일 머리 위 지점 */
  anchor = new THREE.Vector3()
  target = new THREE.Vector3()
  readonly rig = new Rig()
  private yaw = 0

  constructor(color: string, pos: THREE.Vector3, preset = 2, personal = false) {
    this.group.add(this.rig.root)
    void catalog().then(async c => {
      if (personal) {
        try {
          const ids = JSON.parse(localStorage.getItem('teamquest.outfit') ?? 'null')
          if (Array.isArray(ids) && ids.length) return await this.rig.dress(ids)
        } catch { /* Invalid or obsolete saved selection. */ }
      }
      await this.rig.dress(c.presets[preset].layers)
    }).catch(console.error)

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, side: THREE.DoubleSide }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.03
    this.group.add(ring)

    this.group.position.copy(pos)
    this.target.copy(pos)
  }

  /** 목표 지점으로 부드럽게 이동 + 걸을 때 살짝 들썩 */
  update(dt: number) {
    const p = this.group.position
    const d = this.target.clone().sub(p)
    const dist = d.length()
    if (dist > 0.02) {
      const step = Math.min(dist, dt * 4.5)
      p.add(d.normalize().multiplyScalar(step))
      this.yaw = Math.atan2(d.x, d.z)
    }
    this.rig.update(dt, dist <= .02 ? 'idle' : dist > .5 ? 'run' : 'walk', this.yaw)
    p.x = THREE.MathUtils.clamp(p.x, -ROOM_HALF + 1, ROOM_HALF - 1)
    p.z = THREE.MathUtils.clamp(p.z, -ROOM_HALF + 1, ROOM_HALF - 1)
    this.anchor.set(p.x, 1.65, p.z)
  }

  moveBy(dx: number, dz: number) {
    this.target.set(this.group.position.x + dx, 0, this.group.position.z + dz)
  }

  moveTo(v: THREE.Vector3) {
    this.target.copy(v)
  }
}
