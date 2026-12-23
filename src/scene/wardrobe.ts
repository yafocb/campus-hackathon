import * as T from 'three'

export type Part = { id: string; slot: string; file: string; draw: [number, number, number, number, number] }
export type Catalog = { parts: Part[]; presets: { id: string; layers: string[] }[] }
let pending: Promise<Catalog> | undefined
export function catalog(): Promise<Catalog> {
  return (pending ??= fetch('/wardrobe/catalog.json').then((r) => r.json()))
}

const features = ['eyes', 'brows', 'mouth']
const clothes = ['hands', 'top', 'bottom', 'shoes']
const glasses = (p: Part) => p.slot === 'eyewear' || /amber-glasses|visor|goggles/.test(p.id)
export function select(parts: Part[], p: Part) {
  const remove = new Set([p.slot])
  if (p.slot === 'expression') features.forEach((s) => remove.add(s))
  if (features.includes(p.slot)) remove.add('expression')
  if (p.slot === 'hair' || p.slot === 'dye') remove.add(p.slot === 'hair' ? 'dye' : 'hair')
  if (p.slot === 'body') clothes.forEach((s) => remove.add(s))
  if (clothes.includes(p.slot)) remove.add('body')
  return [...parts.filter((q) => !remove.has(q.slot) && !(glasses(p) && glasses(q))), p]
}

export function resolve(c: Catalog, ids: string[]) {
  return ids
    .reduce<Part[]>((parts, id) => {
      const p = c.parts.find((p) => p.id === id)
      if (!p) throw Error(id)
      return select(parts, p)
    }, [])
    .sort((a, b) => a.draw[4] - b.draw[4])
}

type Pivots = Record<string, [number, number]>
export const pivots: Pivots = {
  chest: [256, 355],
  head: [256, 252],
  back: [256, 280],
  front: [256, 280],
  grip: [326, 366],
}
for (const s of [-1, 1]) {
  pivots['arm' + s] = [256 + s * 57, 275]
  pivots['elbow' + s] = [256 + s * 69, 325]
  pivots['hand' + s] = [256 + s * 70, 357]
  pivots['hip' + s] = [256 + s * 32, 360]
  pivots['knee' + s] = [256 + s * 32, 410]
  pivots['foot' + s] = [256 + s * 32, 460]
}

function region(slot: string, x: number, y: number) {
  const side = x < 256 ? -1 : 1
  if (slot === 'accessory' || slot === 'back' || slot === 'grip') return slot === 'accessory' ? 'front' : slot
  if (slot === 'neck') return 'front'
  if (slot === 'hands') return 'hand' + side
  if (slot === 'body' || slot === 'top') {
    if (y < 390 && Math.abs(x - 256) > Math.min(60, 49 + (y - 270) * 0.12))
      return (y < 325 ? 'arm' : y < 357 || slot === 'top' ? 'elbow' : 'hand') + side
    if (slot === 'top' || y < 365) return 'chest'
  }
  if (slot === 'body' || slot === 'bottom' || slot === 'shoes')
    return (slot === 'shoes' || y >= 460 ? 'foot' : y < 410 ? 'hip' : 'knee') + side
  return 'head'
}

// Generate two rounded surfaces and close their contours. UVs retain the original pixel art.
function volume(name: string, ctx: CanvasRenderingContext2D) {
  const [ox, oy] = pivots[name]
  const head = name === 'head',
    torso = name === 'chest'
  const step = 5,
    n = 103
  const pixels = ctx.getImageData(0, 0, 512, 512).data
  const mask = new Set<number>()
  let bottom = 0,
    left = 512,
    right = 0,
    top = 512
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      if (pixels[((j * step + 2) * 512 + i * step + 2) * 4 + 3] > 90) {
        mask.add(j * n + i)
        left = Math.min(left, i * step)
        right = Math.max(right, (i + 1) * step)
        top = Math.min(top, j * step)
        bottom = Math.max(bottom, (j + 1) * step)
      }
    }
  if (!mask.size) return
  // Chamfer the head perimeter, leaving the central facial features undistorted.
  const distance = new Float32Array(n * n)
  if (head) {
    for (const k of mask) distance[k] = Math.min(15, distance[k - 1] || 0, distance[k - n] || 0) + 1
    for (let k = n * n - 1; k >= 0; k--)
      if (distance[k])
        distance[k] = Math.min(distance[k], 1 + (distance[k + 1] || 0), 1 + (distance[k + n] || 0))
  }
  const xyz: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const verts = new Map<number, number>()
  const vertex = (i: number, j: number, b: number) => {
    const key = (j * (n + 1) + i) * 2 + b
    if (verts.has(key)) return verts.get(key)!
    const x = i * step,
      y = j * step
    const radius = head ? 133 : torso ? 68 : name === 'front' || name === 'back' ? 88 : 36
    const d = ((x - ox) / radius) ** 2 + (head ? ((y - 150) / 142) ** 2 : torso ? ((y - 312) / 98) ** 2 : 0)
    const edge = distance[j * n + i] || 0
    const depth = head
      ? 12 + 79 * Math.sqrt(1 - Math.max(0, 1 - edge / 13) ** 2)
      : (torso ? 48 : name === 'front' ? 13 : name === 'grip' ? 19 : 32) *
        Math.sqrt(Math.max(0.09, 1 - 0.87 * d))
    const index = xyz.length / 3
    xyz.push(x - ox, oy - y + (name.startsWith('foot') ? bottom - 500 : 0), (b ? -1 : 1) * depth)
    uv.push(x / 1024 + b * 0.5, 1 - y / 512)
    verts.set(key, index)
    return index
  }
  for (const k of mask) {
    const i = k % n,
      j = Math.floor(k / n)
    const corners = [
      [i, j],
      [i, j + 1],
      [i + 1, j + 1],
      [i + 1, j],
    ]
    const f = corners.map(([x, y]) => vertex(x, y, 0)),
      r = corners.map(([x, y]) => vertex(x, y, 1))
    indices.push(f[0], f[1], f[2], f[0], f[2], f[3], r[2], r[1], r[0], r[3], r[2], r[0])
    ;[-1, n, 1, -n].forEach((offset, a) => {
      if (mask.has(k + offset) && !(a === 0 && i === 0) && !(a === 2 && i === n - 1)) return
      const b = (a + 1) % 4
      // Duplicate rim vertices so the sides sample the nearest occupied texel.
      const start = xyz.length / 3
      for (const v of [f[a], r[a], r[b], f[b]]) {
        xyz.push(...xyz.slice(v * 3, v * 3 + 3))
        uv.push(((head ? 512 : 0) + i * step + 2) / 1024, 1 - (j * step + 2) / 512)
      }
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3)
    })
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  // Synthesize a hair-coloured rear cap without duplicating facial features.
  ctx.drawImage(ctx.canvas, 512, 0)
  if (head) {
    const sample = ctx.getImageData(228, top + 24, 56, 40).data
    let count = 0
    const rgb = [0, 0, 0]
    for (let i = 0; i < sample.length; i += 4)
      if (sample[i + 3] > 120) {
        count++
        for (let c = 0; c < 3; c++) rgb[c] += sample[i + c]
      }
    ctx.globalCompositeOperation = 'source-atop'
    const shade = ctx.createLinearGradient(0, top, 0, bottom)
    for (const [stop, light] of [
      [0, 1.12],
      [0.55, 0.92],
      [1, 0.62],
    ]) {
      const tone = rgb.map((v) => Math.round((light * v) / Math.max(1, count)))
      shade.addColorStop(stop, 'rgb(' + tone.join(',') + ')')
    }
    ctx.fillStyle = shade
    ctx.fillRect(512, 0, 512, 512)
  }
  // Crop the two atlas halves to this joint's occupied rectangle.
  const width = right - left,
    height = bottom - top
  const atlas = document.createElement('canvas')
  atlas.width = width * 2
  atlas.height = height
  const target = atlas.getContext('2d')!
  for (const offset of [0, 1])
    target.drawImage(ctx.canvas, left + offset * 512, top, width, height, offset * width, 0, width, height)
  const coords = geo.getAttribute('uv')
  for (let i = 0; i < coords.count; i++) {
    const x = coords.getX(i) * 1024
    const back = x >= 512
    coords.setXY(
      i,
      (x - left + (back ? width - 512 : 0)) / (2 * width),
      1 - ((1 - coords.getY(i)) * 512 - top) / height,
    )
  }
  const map = new T.CanvasTexture(atlas)
  map.colorSpace = T.SRGBColorSpace
  map.magFilter = map.minFilter = T.NearestFilter
  map.generateMipmaps = false
  return new T.Mesh(geo, new T.MeshLambertMaterial({ map, alphaTest: 0.35, side: T.DoubleSide }))
}

export async function build(parts: Part[]) {
  const images = await Promise.all(
    parts.map(async (p) => {
      const img = new Image()
      img.src = '/wardrobe/' + p.file
      await img.decode()
      return img
    }),
  )
  const layers = new Map<string, Array<(ctx: CanvasRenderingContext2D) => void>>()
  parts.forEach(({ slot, draw: [x, y, w, h, z] }, i) => {
    if (slot === 'accessory') slot = z < 10 ? 'back' : z === 34 ? 'grip' : z >= 70 ? 'head' : slot
    const masks = new Map<string, Path2D>()
    for (let row = 0; row < h; row++) {
      let start = 0
      while (start < w) {
        const key = region(slot, x + start, y + row)
        let end = start + 1
        while (end < w && region(slot, x + end, y + row) === key) end++
        if (!masks.has(key)) masks.set(key, new Path2D())
        masks.get(key)!.rect(x + start, y + row, end - start, 1)
        start = end
      }
    }
    for (const [key, path] of masks) {
      if (!layers.has(key)) layers.set(key, [])
      layers.get(key)!.push((ctx) => {
        ctx.save()
        ctx.clip(path)
        ctx.drawImage(images[i], x, y, w, h)
        ctx.restore()
      })
    }
  })
  // Reuse one scratch surface, keeping only the cropped joint textures.
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 512
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = false
  return Array.from(layers, ([key, draw]) => {
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, c.width, c.height)
    draw.forEach((fn) => fn(ctx))
    return { key, mesh: volume(key, ctx) }
  })
}
