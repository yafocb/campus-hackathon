import * as T from 'three'
import { build, catalog, pivots, resolve } from './wardrobe'

export type Motion = 'idle' | 'walk' | 'run' | 'wave' | 'work' | 'complete'
export class Rig {
  root = new T.Group()
  joints: Record<string, T.Group> = {}
  private version = 0
  private time = 0
  private phase = 0
  private stride = 0
  private meshes: Awaited<ReturnType<typeof build>> = []

  constructor() {
    this.root.scale.setScalar(1.45 / 500)
    const attach = (key: string, parent?: string, z = 0) => {
      const g = (this.joints[key] = new T.Group())
      const [x, y] = pivots[key],
        [px, py] = parent ? pivots[parent] : [256, 500]
      g.position.set(x - px, py - y, z)
      g.name = key
      ;(parent ? this.joints[parent] : this.root).add(g)
    }
    attach('chest')
    attach('head', 'chest')
    attach('front', 'chest', 55)
    attach('back', 'chest', -55)
    for (const s of [-1, 1]) {
      attach('arm' + s, 'chest')
      attach('elbow' + s, 'arm' + s)
      attach('hand' + s, 'elbow' + s)
      attach('hip' + s)
      attach('knee' + s, 'hip' + s)
      attach('foot' + s, 'knee' + s)
    }
    attach('grip', 'hand1', 29)
  }

  private release(items: typeof this.meshes) {
    for (const { mesh } of items)
      if (mesh) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
        mesh.material.map?.dispose()
        mesh.material.dispose()
      }
  }
  dispose() {
    this.version++
    this.release(this.meshes)
    this.meshes = []
  }

  async dress(ids: string[]) {
    const token = ++this.version
    const items = await build(resolve(await catalog(), ids))
    if (token !== this.version) return this.release(items)
    this.release(this.meshes)
    this.meshes = items
    for (const { key, mesh } of items)
      if (mesh) {
        mesh.castShadow = true
        this.joints[key].add(mesh)
      }
  }

  update(dt: number, motion: Motion, yaw: number) {
    const j = this.joints
    const diff = yaw - this.root.rotation.y
    this.root.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-13 * dt))
    this.time += dt
    const beat = this.time * Math.PI
    const run = motion === 'run'
    this.stride = T.MathUtils.damp(this.stride, run ? 1 : motion === 'walk' ? 0.62 : 0, 13, dt)
    const a = this.stride
    this.phase += (dt * Math.PI * 2 * (run ? 14 : 10)) / 8
    const swing = Math.sin(this.phase)
    const bounce = 6 * a * swing * swing
    const sit = motion === 'work'
    const hipY = sit ? 105 : 135 - bounce
    j.chest.position.y = hipY + 5 + 2 * Math.sin(beat)
    j.chest.rotation.set(sit ? 0.23 : 0.11 * a, 0.13 * a * swing, 0.025 * Math.cos(beat))
    j.head.rotation.set(
      -0.24 - 0.11 * a + 0.035 * Math.sin(beat + 0.4),
      -0.09 * a * swing,
      0.025 * Math.sin(beat),
    )
    for (const s of [-1, 1]) {
      const arm = j['arm' + s]
      const wave = motion === 'wave' && s === 1
      arm.rotation.set(
        sit ? -1 : 0.84 * s * a * swing - 0.09,
        0,
        s *
          (wave
            ? 1.75 + 0.32 * Math.sin(beat * 4)
            : motion === 'complete'
              ? 1.96
              : 0.08 + 0.03 * Math.sin(beat)),
      )
      j['elbow' + s].rotation.x = sit ? -0.55 + 0.2 * s * Math.sin(beat * 4) : -0.12 - 0.43 * a
      // Two-link sagittal IK with a flat planted sole and independent swing clearance.
      const z = sit ? 53 : s * 38 * a * swing
      const y = hipY - 40 - 32 * a * Math.max(0, s * Math.cos(this.phase)) ** 2
      const bend = Math.acos(Math.min(1, Math.hypot(z, y) / 100))
      const angle = -Math.atan2(z, y) - bend
      j['hip' + s].position.y = hipY
      j['hip' + s].rotation.x = angle
      j['knee' + s].rotation.x = 2 * bend
      j['foot' + s].rotation.x = -angle - 2 * bend
    }
  }
}
