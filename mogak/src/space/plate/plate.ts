import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
  type Texture,
} from 'three'
import type { Cover, PlateDef, Pt } from './types.ts'
import { TILT, WalkMap } from './walk.ts'

const PITCH = (40 * Math.PI) / 180
const RISE = Math.cos(PITCH)
/** 그림 50픽셀이 3D 공간의 1 */
export const PPU = 50

const loadImage = async (url: string) => {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

const lineAt = (line: readonly Pt[], x: number) => {
  if (x <= line[0][0]) return line[0][1]
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1]
    const [x1, y1] = line[i]
    if (x <= x1) return y0 + ((x - x0) / (x1 - x0 || 1)) * (y1 - y0)
  }
  return line[line.length - 1][1]
}

const asTexture = (canvas: HTMLCanvasElement) => {
  const t: Texture = new CanvasTexture(canvas)
  t.colorSpace = SRGBColorSpace
  t.magFilter = t.minFilter = LinearFilter
  t.generateMipmaps = false
  return t
}

/**
 * 그림 한 장을 기존 Three.js 화면에 방으로 올린다.
 * 그림은 맨 뒤에 깔고, 가구 윤곽만 오려 바닥 자리에 세워서 캐릭터를 자연스럽게 가린다.
 */
export class PlateRoom {
  readonly group = new Group()
  readonly walk: WalkMap
  readonly ready: Promise<void>
  private laptops = new Map<string, Mesh>()
  private lit = new Set<string>()
  private gone = false

  constructor(readonly def: PlateDef) {
    this.walk = new WalkMap(def)
    this.ready = this.build()
  }

  /** 그림 좌표의 바닥 자리 → 3D 좌표 */
  world([u, v]: Pt, height = 0) {
    const { w, floor } = this.def.size
    return new Vector3((u - w / 2) / PPU, height / PPU / RISE, (v - floor / 2) / PPU / TILT)
  }

  /** 3D 좌표 → 그림 좌표 */
  image(p: Vector3): Pt {
    const { w, floor } = this.def.size
    return [p.x * PPU + w / 2, p.z * PPU * TILT + floor / 2 - p.y * PPU * RISE]
  }

  /** 멀리 있을수록 조금 작게 */
  scaleAt(v: number) {
    const { far, near } = this.def.scale
    const k = Math.min(1.15, Math.max(-0.1, (v - far[0]) / (near[0] - far[0])))
    return far[1] + (near[1] - far[1]) * k
  }

  /** 이 방의 캐릭터 크기 (카페가 1). 손이 닿는 거리도 여기에 맞춘다 */
  get size() {
    const { far, near } = this.def.scale
    return Math.min(1, Math.max(0.68, (far[1] + near[1]) / 2 / 1.45))
  }

  /** 걷는 속도의 배율. 캐릭터가 작은 방도 자리까지 오래 걸리지 않게 조금만 늦춘다 */
  get pace() {
    return this.def.pace ?? Math.max(0.94, this.size)
  }

  /** 그림이 아직 안 열렸어도 기억해 두었다가 열리면 보여 준다 */
  showLaptop(id: string, on: boolean) {
    if (on) this.lit.add(id)
    else this.lit.delete(id)
    const mesh = this.laptops.get(id)
    if (mesh) mesh.visible = on
  }

  private async build() {
    const { def } = this
    const [image, laptops] = await Promise.all([loadImage(def.image), def.laptops ? loadImage(def.laptops.image) : null])
    if (this.gone) return
    const canvas = document.createElement('canvas')
    canvas.width = def.size.w
    canvas.height = def.size.h
    canvas.getContext('2d')!.drawImage(image, 0, 0)
    const plate = new Mesh(
      new PlaneGeometry(def.size.w / PPU, def.size.h / PPU),
      new MeshBasicMaterial({ map: asTexture(canvas), depthTest: false, depthWrite: false, fog: false }),
    )
    // 카메라와 마주 보게 눕혀 맨 뒤에 둔다
    const far = 60
    const down = (def.size.h - def.size.floor) / 2 / PPU
    plate.rotation.x = -PITCH
    plate.position.set(0, -down * RISE - far * TILT, down * TILT - far * RISE)
    plate.renderOrder = -10
    this.group.add(plate)
    for (const cover of def.covers) this.group.add(this.cover(cover, image))
    if (def.laptops && laptops)
      for (const [id, p] of Object.entries(def.laptops.parts)) {
        const c = document.createElement('canvas')
        c.width = p.w
        c.height = p.h
        c.getContext('2d')!.drawImage(laptops, p.x, p.y, p.w, p.h, 0, 0, p.w, p.h)
        const [x, y] = p.at
        const mesh = this.stand(c, x, y, def.laptops.base)
        mesh.visible = this.lit.has(id)
        this.laptops.set(id, mesh)
        this.group.add(mesh)
      }
  }

  private cover({ cut, base, leafy, holes, key }: Cover, image: HTMLImageElement) {
    const all = leafy ? [...cut, ...leafy.pot] : cut
    const x0 = Math.min(...all.map((p) => p[0])) - 1
    const y0 = Math.min(...all.map((p) => p[1])) - 1
    const w = Math.max(...all.map((p) => p[0])) - x0 + 1
    const h = Math.max(...all.map((p) => p[1])) - y0 + 1
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const g = canvas.getContext('2d', { willReadFrequently: true })!
    const paint = (shape: readonly Pt[]) => {
      g.save()
      g.beginPath()
      shape.forEach(([x, y], i) => (i ? g.lineTo(x - x0, y - y0) : g.moveTo(x - x0, y - y0)))
      g.closePath()
      g.clip()
      g.drawImage(image, -x0, -y0)
      g.restore()
    }
    paint(cut)
    if (holes) {
      g.globalCompositeOperation = 'destination-out'
      for (const hole of holes) {
        g.beginPath()
        hole.forEach(([x, y], i) => (i ? g.lineTo(x - x0, y - y0) : g.moveTo(x - x0, y - y0)))
        g.fill()
      }
      g.globalCompositeOperation = 'source-over'
    }
    if (key) {
      const pixels = g.getImageData(0, 0, w, h)
      const d = pixels.data
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue
        const [r, , b] = [d[i], d[i + 1], d[i + 2]]
        // 금빛이거나, 금빛 안에서 하얗게 빛나는 곳
        if (key === 'gold') d[i + 3] = (r > 150 && r - b > 62) || (r > 238 && r - b > 24) ? 255 : 0
        else d[i + 3] = Math.min(235, Math.max(0, (d[i + 1] - 95) * 1.7))
      }
      g.putImageData(pixels, 0, 0)
    }
    if (leafy) {
      const pixels = g.getImageData(0, 0, w, h)
      const d = pixels.data
      for (let i = 0; i < d.length; i += 4) if (d[i + 1] * 1.04 < d[i] || d[i + 1] < d[i + 2] * 1.02) d[i + 3] = 0
      g.putImageData(pixels, 0, 0)
      paint(leafy.pot)
    }
    return this.stand(canvas, x0, y0, base, key === 'glow')
  }

  /** 오린 그림을 바닥 선을 따라 세운다. 비스듬한 가구도 앞뒤 순서가 맞게 세로로 잘게 나눈다. */
  private stand(canvas: HTMLCanvasElement, x0: number, y0: number, base: readonly Pt[], glow = false) {
    const { width: w, height: h } = canvas
    const columns = Math.max(1, Math.ceil(w / 8))
    const position: number[] = []
    const uv: number[] = []
    const index: number[] = []
    for (let i = 0; i <= columns; i++) {
      const k = i / columns
      const x = x0 + w * k
      const foot = lineAt(base, x)
      const at = this.world([x, foot])
      for (const [y, v] of [[y0, 1], [y0 + h, 0]]) {
        position.push(at.x, (foot - y) / PPU / RISE, at.z)
        uv.push(k, v)
      }
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    geometry.setIndex(index)
    const look = glow ? { transparent: true, depthWrite: false } : { alphaTest: 0.5 }
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ map: asTexture(canvas), side: DoubleSide, fog: false, ...look }))
    mesh.frustumCulled = false
    return mesh
  }

  laptopsOff() {
    for (const id of [...this.lit]) this.showLaptop(id, false)
  }

  dispose() {
    this.gone = true
    for (const mesh of this.group.children as Mesh[]) {
      mesh.material.map?.dispose()
      mesh.material.dispose()
      mesh.geometry.dispose()
    }
    this.group.clear()
  }
}
