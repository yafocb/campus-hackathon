// vendor/three.r171.js 에서 새 코드가 쓰는 부분만 적은 타입
export class Vector3 {
  constructor(x?: number, y?: number, z?: number)
  x: number
  y: number
  z: number
  set(x: number, y: number, z: number): this
  copy(v: Vector3): this
  clone(): Vector3
  add(v: Vector3): this
  sub(v: Vector3): this
  lerp(v: Vector3, t: number): this
  length(): number
  distanceTo(v: Vector3): number
}
export class Color {
  constructor(c?: string | number)
  set(c: string | number): this
}
export class Object3D {
  position: Vector3
  rotation: { x: number; y: number; z: number }
  scale: Vector3 & { setScalar(n: number): void }
  visible: boolean
  renderOrder: number
  frustumCulled: boolean
  children: Object3D[]
  add(...o: Object3D[]): this
  remove(...o: Object3D[]): this
  clear(): this
  traverse(fn: (o: Object3D) => void): void
  updateMatrixWorld(force?: boolean): void
}
export class Group extends Object3D {}
export class Scene extends Object3D {
  background: Color | null
  fog: unknown
}
export class Texture {
  constructor(image?: unknown)
  image: { width: number; height: number }
  colorSpace: string
  magFilter: number
  minFilter: number
  generateMipmaps: boolean
  needsUpdate: boolean
  dispose(): void
}
export class CanvasTexture extends Texture {}
export class TextureLoader {
  loadAsync(url: string): Promise<Texture>
}
export class BufferAttribute {
  constructor(a: ArrayLike<number>, size: number)
  setXY(i: number, x: number, y: number): this
  needsUpdate: boolean
}
export class BufferGeometry {
  attributes: Record<string, BufferAttribute>
  setAttribute(n: string, a: BufferAttribute): this
  setIndex(i: number[]): this
  dispose(): void
}
export class PlaneGeometry extends BufferGeometry {
  constructor(w?: number, h?: number)
}
export interface MaterialOptions {
  map?: Texture | null
  color?: string | number
  transparent?: boolean
  opacity?: number
  alphaTest?: number
  side?: number
  depthTest?: boolean
  depthWrite?: boolean
  fog?: boolean
}
export class MeshBasicMaterial {
  constructor(o?: MaterialOptions)
  map: Texture | null
  color: Color
  opacity: number
  needsUpdate: boolean
  dispose(): void
}
export class Mesh<G extends BufferGeometry = BufferGeometry, M = MeshBasicMaterial> extends Object3D {
  constructor(g?: G, m?: M)
  geometry: G
  material: M
}
export const DoubleSide: number
export const NearestFilter: number
export const LinearFilter: number
export const SRGBColorSpace: string
