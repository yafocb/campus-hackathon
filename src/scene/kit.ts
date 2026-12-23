import * as THREE from 'three'

export type V3 = [number, number, number]

/** 크기 1짜리 기본 모양. size를 곱해 쓴다 */
const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  ball: new THREE.SphereGeometry(0.5, 16, 12),
  tube: new THREE.CylinderGeometry(0.5, 0.5, 1, 20),
  octa: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  cone: new THREE.ConeGeometry(0.5, 1, 14),
  gem: new THREE.OctahedronGeometry(0.5),
  hoop: new THREE.TorusGeometry(0.5, 0.016, 8, 48),
  donut: new THREE.TorusGeometry(0.5, 0.1, 10, 36),
}
export type Shape = keyof typeof GEO

/** lit: 조명을 받는 물건, glow: 스스로 빛나는 것, ghost: 비치는 빛 */
type Look = 'lit' | 'glow' | 'ghost'

const materialOf = (look: Look): THREE.Material =>
  look === 'lit'
    ? new THREE.MeshStandardMaterial({ roughness: 0.85 })
    : new THREE.MeshBasicMaterial(look === 'glow' ? {} : { transparent: true, opacity: 0.42, depthWrite: false })

/**
 * 기본 모양을 쌓아 공간을 만든다.
 * 같은 모양은 한 번에 그려서(InstancedMesh) 물건이 수백 개여도 폰에서 무겁지 않다.
 */
export class Kit {
  private parts = new Map<string, { at: THREE.Matrix4; color: string }[]>()
  private flats: THREE.Mesh[] = []
  private base = new THREE.Matrix4()
  private hand = new THREE.Object3D()

  private pose(at: V3, turn: V3, size: V3): THREE.Matrix4 {
    const h = this.hand
    h.position.set(...at)
    h.rotation.set(...turn)
    h.scale.set(...size)
    h.updateMatrix()
    return new THREE.Matrix4().multiplyMatrices(this.base, h.matrix)
  }

  add(shape: Shape, color: string, size: V3, at: V3, look: Look = 'lit', turn: V3 = [0, 0, 0]): this {
    const key = `${shape} ${look}`
    const list = this.parts.get(key) ?? []
    list.push({ at: this.pose(at, turn, size), color })
    this.parts.set(key, list)
    return this
  }

  /** 안에서 더한 것을 통째로 옮기고 돌린다 */
  place(x: number, z: number, turn: number, scale: number, draw: () => void, y = 0): this {
    const was = this.base
    this.base = this.pose([x, y, z], [0, turn, 0], [scale, scale, scale])
    draw()
    this.base = was
    return this
  }

  /** 바닥에 까는 고리. sides가 4면 마름모, 6이면 육각형 */
  ring(color: string, inner: number, outer: number, sides: number, look: Look = 'lit', y = 0.03): this {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(inner, outer, sides),
      look === 'lit' ? new THREE.MeshStandardMaterial({ color, roughness: 0.9 }) : new THREE.MeshBasicMaterial({ color }),
    )
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = y
    mesh.receiveShadow = true
    this.flats.push(mesh)
    return this
  }

  build(): THREE.Group {
    const g = new THREE.Group()
    for (const [key, list] of this.parts) {
      const [shape, look] = key.split(' ') as [Shape, Look]
      const mesh = new THREE.InstancedMesh(GEO[shape], materialOf(look), list.length)
      list.forEach((p, i) => {
        mesh.setMatrixAt(i, p.at)
        mesh.setColorAt(i, new THREE.Color(p.color))
      })
      mesh.castShadow = mesh.receiveShadow = look === 'lit'
      g.add(mesh)
    }
    for (const f of this.flats) g.add(f)
    return g
  }
}

/** 다시 지을 때 앞의 것을 치운다. 기본 모양은 함께 쓰므로 남긴다 */
export const dispose = (g: THREE.Object3D): void => {
  g.traverse((o) => {
    if (o instanceof THREE.Sprite) o.material.map?.dispose()
    if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) (o.material as THREE.Material).dispose()
    if (o instanceof THREE.InstancedMesh) o.dispose()
  })
}
