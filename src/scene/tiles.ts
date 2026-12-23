import * as THREE from 'three'
import { FACES_RIGHT, HALL, HALL_EXIT, OFFICE, OFFICE_SCALE, ROOM, ruler, SEATS, SIZE, SLOPE, type Item, type Rug, type Shape } from './layouts'
import { createTileMotion } from './tileMotion'

/*
 * 2D 픽셀 그림으로 방(내 방, 팀 작업실)을 그린다. 원본 HTML과 같은 방식이다.
 * three.js를 쓰지만 입체 모델은 없다. 바닥·벽·가구는 모두 평면(빌보드)에 그린 그림이다.
 * 카메라는 직교(아이소메트릭)라 평면들이 비스듬한 픽셀 방처럼 보인다.
 *
 * 무엇을 어디에 놓는지는 layouts.ts의 배치표에 있고, 여기는 그리는 방법만 있다.
 */

/** 아이소메트릭 기울기(40도). 평면을 눕힐 때와 높이 보정에 쓴다 */
const ISO = (40 * Math.PI) / 180
const COS_ISO = Math.cos(ISO)
/**
 * 앉은 사람 그림을 위로 띄우는 높이(월드 단위) [역할 책상, 가운데 큰 책상]. 작업실마다 책상과 소품 그림이 달라 따로 맞춘다.
 * 크면 몸이 잘린 끝이 책상 뒤에서 드러나고, 작으면 얼굴이 가려진다. 둘 다 아닌 높이를 열두 자리에서 재서 정했다.
 */
const SIT_LIFT: Record<string, [number, number]> = {
  modern: [0.7, 0.95],
  fantasy: [0.5, 1.6],
  steam: [1.1, 0.5],
  cyber: [1.2, 1.35],
  sf: [0.95, 1.7],
  cafe: [0.7, 0.5],
}
/** 가운데 큰 책상에서 앉은 그림을 오른쪽으로 비켜 놓는 거리. 스팀펑크는 책상 가운데 램프가 어느 높이에서든 얼굴을 가린다 */
const LEAD_ASIDE: Record<string, number> = { steam: 0.9 }

/** 세계관별 색 7개 [어두움, 벽돌, 중간, 밝음, 하늘, 강조, 깊음] */
const PALETTE: Record<string, string[]> = {
  cafe: ['#24192d', '#723d38', '#bd6945', '#ffce79', '#141634', '#805782', '#44305c'],
  fantasy: ['#2d1532', '#73383a', '#c67f50', '#ffd675', '#1a153d', '#9d618e', '#46326a'],
  modern: ['#533347', '#bd6251', '#ee9464', '#ffebbc', '#4198cb', '#ffd2ad', '#7c7395'],
  steam: ['#251924', '#693b32', '#ae5e35', '#ffd281', '#3c2948', '#f8995d', '#88555a'],
  cyber: ['#110f2d', '#372152', '#8f3a98', '#39f6ff', '#0d102b', '#912f97', '#422165'],
  sf: ['#2d2948', '#666485', '#c2bacb', '#ff9237', '#070e2b', '#473e85', '#292971'],
}

/** 세계관별 밝은 포인트 색(조명·무늬)과 어두운 바탕 색(바닥·테두리) */
const LIGHT: Record<string, string> = { modern: '#fff1ce', steam: '#e79843', fantasy: '#ffcc70', sf: '#ff7819', cyber: '#41e5fb', cafe: '#ffbf59' }
const DARK: Record<string, string> = { modern: '#7f4554', steam: '#362133', fantasy: '#40203c', sf: '#343454', cyber: '#100f2c', cafe: '#251931' }

/** 크기를 정해 2D 캔버스 컨텍스트를 만든다 */
const ctx2d = (w: number, h: number): CanvasRenderingContext2D => {
  const c = document.createElement('canvas')
  c.width = Math.round(w)
  c.height = Math.round(h)
  return c.getContext('2d')!
}

/** 같은 그림이 매번 같게 나오도록 하는 씨앗 난수 */
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

/* ───────────────────────── 캔버스에 그리는 배경·벽·바닥 ───────────────────────── */

/** 방 뒤로 보이는 배경(하늘, 별, 달, 건물/나무 실루엣)을 1440×1040 캔버스에 그린다 */
function drawBackdrop(world: string): CanvasRenderingContext2D {
  const [c0, , , c3, c4, c5, c6] = PALETTE[world]
  const W = 1440
  const H = 1040
  const mid = H / 2
  const g = ctx2d(W, H)
  const rand = rng(173)
  const sky = g.createLinearGradient(0, mid - 174, 0, mid + 100)
  sky.addColorStop(0, c4)
  sky.addColorStop(0.46, c5)
  sky.addColorStop(1, c0)
  g.fillStyle = sky
  g.fillRect(0, 0, W, H)
  // 별
  for (let i = 0; i < 960; i++) {
    const x = ~~(rand() * W)
    const y = mid - ~~(rand() * 310)
    g.fillStyle = i % 4 ? '#fff5ee88' : '#fff5ee'
    g.fillRect(x, y, 1, 1)
    if (i % 27 === 0) {
      g.fillRect(x - 2, y, 5, 1)
      g.fillRect(x, y - 2, 1, 5)
    }
  }
  // 달 / 행성
  const r = world === 'sf' ? 61 : 15
  const cx = W / 2 + 182
  const cy = mid - 73
  const halo = g.createRadialGradient(cx, cy, 0, cx, cy, r * 2.5)
  halo.addColorStop(0, '#fff9cba6')
  halo.addColorStop(1, '#fff5bc00')
  g.fillStyle = halo
  g.fillRect(cx - r * 3, cy - r * 3, r * 6, r * 6)
  for (let u = -r; u <= r; u++) {
    const g2 = Math.round(Math.sqrt(r * r - u * u))
    g.fillStyle = world === 'sf' ? (u < 0 ? '#4998d6' : '#4163ad') : world === 'cyber' ? '#ff83d9' : '#fff5c2'
    if (!(world === 'cyber' && u > 0 && u % 4 === 0)) {
      g.fillRect(cx - g2, cy + u, g2 * 2 + 1, 1)
      if (world === 'sf') {
        g.fillStyle = '#a3e4ff90'
        g.fillRect(cx - g2, cy + u, Math.min(g2 * 2, ~~(rand() * 9 + 3)), 1)
        if (rand() < 0.47) g.fillRect(cx - g2 + ~~(rand() * g2), cy + u, ~~(rand() * g2), 1)
      }
    }
  }
  if (world === 'sf') return g
  // 건물/나무 실루엣 3겹
  for (let layer = 0; layer < 3; layer++) {
    const col = [c6, c4, c0][layer]
    if ((g.fillStyle = col), world === 'fantasy' || world === 'modern') {
      for (let x = 0; x < W; x += 3) {
        const top = mid + layer * 29 - 25 + Math.floor(16 * Math.sin(x * 0.032 + layer) + 6 * Math.cos(x * 0.09) + rand() * 7)
        g.fillStyle = col
        g.fillRect(x, top, 4, H - top)
        if (world === 'fantasy' && rand() < 0.33) {
          const tall = 9 + ~~(rand() * 20)
          for (let d = 0; d < tall; d++) {
            const y = Math.round(d * 0.31 + (d % 7) * 0.4)
            g.fillRect(x - y, top - tall + d, y * 2, 1)
          }
        }
        if (world === 'modern') {
          const rad = 6 + Math.floor(rand() * 11)
          g.fillStyle = ['#839896', '#4b7776', '#314354'][layer]
          g.fillRect(x, top, 4, H - top)
          for (let d = -rad; d < rad; d++) {
            const y = ~~Math.sqrt(rad * rad - d * d)
            g.fillRect(x - y, top + d, y * 2, 1)
          }
        }
      }
    } else {
      for (let x = 0; x < W; ) {
        const bw = 13 + ~~(rand() * 25)
        const top = mid + layer * 46 - 78 * rand() - 6 - (layer === 0 && Math.abs(x - W / 2) < 93 ? 24 : 0)
        g.fillStyle = col
        g.fillRect(x, ~~top, bw, H - top + 1)
        g.fillRect(x + 4, ~~top - 4, bw - 10, 4)
        if (rand() < 0.45) g.fillRect(x + 6, ~~top - 13, world === 'steam' ? 5 : 1, 12)
        if (world === 'cyber') {
          g.fillStyle = rand() > 0.5 ? '#0ccedf' : '#fa39b2'
          g.fillRect(x + 2, ~~top + 2, 2, 19)
        }
        for (let wy = ~~top + 5; wy < mid + 143; wy += 6)
          for (let wx = x + 4; wx < x + bw - 2; wx += 5) {
            g.fillStyle = rand() > 0.76 ? c3 + 'b0' : '#9e96ca28'
            g.fillRect(wx, wy, 2, 3)
          }
        x += bw + ~~(rand() * 4)
      }
    }
  }
  const haze = g.createLinearGradient(0, mid - 54, 0, mid + 142)
  haze.addColorStop(0, '#120e2500')
  haze.addColorStop(1, '#120e25da')
  g.fillStyle = haze
  g.fillRect(0, mid - 54, W, mid + 54)
  return g
}

/** 벽 한 면을 가로 len칸, 높이 high칸으로 그린다. window면 유리창을 내서 바깥 풍경이 비친다 */
function drawWall(world: string, len: number, high: number, window: boolean): CanvasRenderingContext2D {
  const [c0, c1, c2, c3] = PALETTE[world]
  const g = ctx2d(len * 44, high * 44)
  const W = g.canvas.width
  const H = g.canvas.height
  const rand = rng(77)
  const metal = world === 'sf' || world === 'cyber'
  const px = (x: number, y: number, w: number, h: number, col: string) => {
    g.fillStyle = col
    g.fillRect(Math.round(x), Math.round(y), Math.ceil(w), h)
  }
  px(0, 0, W, H, c0)
  const bh = metal ? 28 : 11
  const bw = metal ? 54 : 25
  for (let y = 0; y < H; y += bh)
    for (let x = -((y / bh) % 2) * (bw / 2); x < W; x += bw) {
      px(x, y, bw - 1, bh - 1, c1)
      px(x, y, bw - 1, 1, c2)
      px(x, y, bw - 1, bh - 1, rand() > 0.5 ? '#08041533' : '#ffffff0b')
      if (metal) px(x + 3, y + 3, 2, 2, c3)
    }
  if (window) {
    const ww = W - 38
    const hh = H - 52
    px(15, 10, ww + 8, hh + 11, c0)
    g.clearRect(19, 15, ww, hh)
    const panes = Math.max(3, Math.round(len / 1.7))
    for (let i = 1; i < panes; i++) {
      const x = 19 + (ww * i) / panes
      px(x - 3, 15, 6, hh, c0)
      px(x - 2, 15, 1, hh, c2)
    }
    px(19, 15 + hh * 0.18, ww, 3, c0)
    if (high > 4) px(19, 15 + hh * 0.62, ww, 3, c0)
    px(19, 17 + hh, ww, 3, c3)
    // 카페 창가에는 매단 등을 단다
    if (world === 'cafe') {
      const lamps = Math.max(3, Math.round(len / 3.6))
      for (let n = 0; n < lamps; n++) {
        const x = ((n + 0.5) / lamps) * W
        const y = high > 4 ? 26 : 0
        px(x - 1, 9, 2, 31 + y, c0)
        px(x - 3, 35 + y, 6, 6, c3)
        for (let i = 0; i < 10; i++) px(x - 4 - i, 40 + y + i, 8 + i * 2, 1, i === 9 ? c3 : c0)
        px(x - 5, 50 + y, 10, 4, '#fff6d9')
        const glow = g.createRadialGradient(x, 52 + y, 0, x, 52 + y, 34)
        glow.addColorStop(0, '#ffdf82ae')
        glow.addColorStop(1, '#ff993300')
        g.fillStyle = glow
        g.fillRect(x - 34, 18 + y, 68, 68)
      }
    }
  }
  for (let x = 0; x < W; x += 24) {
    px(x, H - 29, 23, 28, c1)
    px(x + 2, H - 26, 20, 19, c0)
    px(x + 4, H - 24, 16, 16, c1)
    px(x + 5, H - 23, 14, 1, c2)
  }
  // 양 끝 기둥. 옆 벽과 만나는 자리를 가린다
  for (const x of [1, W - 14]) {
    px(x, 2, 13, H - 2, c0)
    px(x + 2, 3, 8, H - 4, c1)
    px(x + 2, 3, 2, H - 4, c2)
    for (const y of [13, H - 35, H - 13]) {
      px(x, y, 12, 5, c0)
      px(x, y, 12, 2, c3)
    }
  }
  for (const y of [0, H - 7]) {
    px(0, y, W, 8, c0)
    px(0, y + 1, W, 3, c2)
    px(0, y + 1, W, 1, c3)
  }
  return g
}

/** 바닥 앞쪽 테두리를 가로 len칸 길이로 그린다 */
function drawRail(world: string, len: number): CanvasRenderingContext2D {
  const [c0, c1, c2, c3] = PALETTE[world]
  const g = ctx2d(len * 40, 26)
  const W = g.canvas.width
  g.fillStyle = c0
  g.fillRect(0, 0, W, 26)
  for (let x = 0; x < W; x += 32) {
    g.fillStyle = c1
    g.fillRect(x, 3, 31, 15)
    g.fillStyle = c2
    g.fillRect(x, 3, 31, 3)
    g.fillStyle = c3
    g.fillRect(x, 1, 32, 1)
    g.fillRect(x + 14, 10, 3, 3)
    g.fillStyle = '#09051d66'
    g.fillRect(x, 16, 32, 6)
  }
  return g
}

/* ───────────────────────── 그림 불러오기 ───────────────────────── */

/** 그림 파일을 Vite가 URL로 묶는다. 이름은 확장자를 뺀 파일 이름이다 ('cyber-8', 'fa-05', 'floor-steam') */
const files = import.meta.glob('../assets/{tiles,furniture,floor}/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const URLS = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -5), url]))

const loader = new THREE.TextureLoader()
const arts = new Map<string, THREE.Texture>()
/** 그림이 실제로 로드됐을 때 풀리는 약속 (그 위에 그리거나 크기를 잴 때 기다린다) */
const artReady = new WeakMap<THREE.Texture, Promise<void>>()

/** 그림 한 장을 불러온다. 한 번 부르면 캐시한다 */
const loadArt = (name: string): THREE.Texture => {
  let tex = arts.get(name)
  if (!tex) {
    let done!: () => void
    const ready = new Promise<void>((r) => (done = r))
    tex = loader.load(URLS[name], () => done())
    artReady.set(tex, ready)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.magFilter = THREE.NearestFilter
    arts.set(name, tex)
  }
  return tex
}

/* ───────────────────────── 평면(빌보드) 올리기 ───────────────────────── */

type Flat = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>

const PLANE = new THREE.PlaneGeometry(1, 1)

/** 그림 한 장을 평면에 올려 장면에 더한다. flat이면 바닥에 눕힌다(바닥·러그·빛) */
const billboard = (group: THREE.Object3D, map: THREE.Texture, x: number, y: number, z: number, sx: number, sy: number, flat = false): Flat => {
  const mat = new THREE.MeshBasicMaterial({ map, fog: false, alphaTest: 0.44 })
  const mesh = new THREE.Mesh(PLANE, mat)
  mesh.scale.set(sx, flat ? sy : sy / COS_ISO, 1)
  mesh.position.set(x, y, z)
  if (flat) mesh.rotation.x = -Math.PI / 2
  group.add(mesh)
  return mesh
}

/** 캔버스에 그린 그림을 평면에 올린다 */
const canvasBillboard = (group: THREE.Object3D, ctx: CanvasRenderingContext2D, x: number, y: number, z: number, sx: number, sy: number, flat = false): Flat => {
  const tex = new THREE.CanvasTexture(ctx.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.NearestFilter
  const mesh = billboard(group, tex, x, y, z, sx, sy, flat)
  mesh.material.addEventListener('dispose', () => tex.dispose())
  return mesh
}

/** 부드러운 원형 빛 텍스처 (조명·강조광에 깐다) */
const glowCtx = ctx2d(128, 128)
const glowGrad = glowCtx.createRadialGradient(64, 64, 0, 64, 64, 64)
glowGrad.addColorStop(0, 'white')
glowGrad.addColorStop(0.48, '#ffffff94')
glowGrad.addColorStop(1, '#ffffff00')
glowCtx.fillStyle = glowGrad
glowCtx.fillRect(0, 0, 128, 128)
const GLOW = new THREE.CanvasTexture(glowCtx.canvas)

/** 바닥에 눕힌 둥근 빛. ground면 더하기 혼합(바닥빛), 아니면 보통 혼합(그림자) */
const glowPlane = (group: THREE.Object3D, x: number, z: number, sx: number, sy: number, color: string, opacity: number, ground = false): Flat => {
  const mesh = billboard(group, GLOW, x, ground ? 0.035 : 0.018, z, sx, sy, true)
  Object.assign(mesh.material, { alphaTest: 0, transparent: true, depthWrite: false, opacity, blending: ground ? THREE.AdditiveBlending : THREE.NormalBlending })
  mesh.material.color.set(color)
  mesh.renderOrder = ground ? -3 : -2
  return mesh
}

/* ───────────────────────── 바닥 ───────────────────────── */

/** 타일 결의 기울기. 바닥 마름모가 가구 그림의 기울기와 맞는다 */
const GRAIN = 0.83

/** 바닥 그림 한 장이 덮는 마름모의 반 너비 */
const FLOOR_SPAN: Record<string, number> = { fantasy: 10.4, modern: 12, steam: 12.8, cyber: 11.6, sf: 11.6, cafe: 11, grass: 10 }

/** 바닥 위에 함께 까는 그림 */
const CARPET: Record<string, string> = { fantasy: 'carpet-fantasy', steam: 'carpet-steam', modern: 'floor-grass' }

/** 쉼터에 까는 둥근 깔개의 [바탕, 무늬] 색 */
const RUG: Record<string, [string, string]> = {
  fantasy: ['#2f5448', '#f0b94f'], modern: ['#c9705a', '#fff1ce'], steam: ['#6d2b34', '#eba04a'],
  cyber: ['#2a1650', '#ff4fc8'], sf: ['#4b4c68', '#ff8a2b'], cafe: ['#2d5653', '#ffce79'],
}

/** 팔각형 바닥 윤곽을 그린다. inset만큼 안쪽으로 줄일 수 있다 */
const outline = (g: CanvasRenderingContext2D, { w, d, back, front }: Shape, inset = 0): void => {
  const x = w / 2 - inset
  const z = d / 2 - inset
  const cut = ([cx, cz]: [number, number]) => {
    const k = cz / cx
    const q = Math.sqrt(1 + k * k) - 1
    return [cx + inset * (q / k - 1), cz + inset * (q - k)]
  }
  const [bx, bz] = cut(back)
  const [fx, fz] = cut(front)
  g.beginPath()
  g.moveTo(-x, bz - z)
  g.lineTo(bx - x, -z)
  g.lineTo(x - bx, -z)
  g.lineTo(x, bz - z)
  g.lineTo(x, z - fz)
  g.lineTo(x - fx, z)
  g.lineTo(fx - x, z)
  g.lineTo(-x, z - fz)
  g.closePath()
}

/** 바닥 한 장: 이음매 없는 타일 + 길과 깔개 + 가장자리 그늘 + 테두리 */
function drawFloor(group: THREE.Object3D, world: string, shape: Shape, office: boolean, exit: THREE.Vector3, rugs: Rug[] = []): void {
  const PX = 48
  const { w, d } = shape
  const g = ctx2d(w * PX, d * PX)
  const mesh = canvasBillboard(group, g, 0, 0, 0, w, d, true)
  const names = [`floor-${world}`, ...(CARPET[world] ? [CARPET[world]] : [])]
  const texs = names.map(loadArt)
  let gone = false
  mesh.material.addEventListener('dispose', () => {
    gone = true
  })

  /** 그림을 마름모 결에 맞춰 이음매 없이 깐다 */
  const lay = (name: string) => {
    const img = loadArt(name).image as HTMLImageElement
    const k = FLOOR_SPAN[name.slice(6)] / img.width
    g.save()
    g.transform(k, -k * GRAIN, k, k * GRAIN, 0, 0)
    g.fillStyle = g.createPattern(img, 'repeat')!
    const r = (w + d) / k
    g.fillRect(-r, -r, r * 2, r * 2)
    g.restore()
  }
  /** 양탄자를 (x1,z1)에서 (x2,z2)까지 곧게 잇는다 */
  const strip = (name: string, x1: number, z1: number, x2: number, z2: number, wide: number) => {
    const img = loadArt(name).image as HTMLImageElement
    const len = Math.hypot(x2 - x1, z2 - z1)
    const n = Math.max(1, Math.round(len / ((wide * img.width) / img.height)))
    g.save()
    g.translate(x1, z1)
    g.rotate(Math.atan2(z2 - z1, x2 - x1))
    for (let i = 0; i < n; i++) g.drawImage(img, (i * len) / n, -wide / 2, len / n + 0.03, wide)
    g.restore()
  }
  /** 양탄자를 둥글게 잇는다 */
  const ring = (name: string, r: number, wide: number) => {
    const img = loadArt(name).image as HTMLImageElement
    const n = Math.round((2 * Math.PI * r) / ((wide * img.width) / img.height))
    const steps = n * 32
    const arc = (2 * Math.PI * (r + wide / 2)) / steps + 0.03
    for (let i = 0; i < steps; i++) {
      g.save()
      g.rotate((i / steps) * Math.PI * 2)
      g.drawImage(img, ((i % 32) / 32) * img.width, 0, img.width / 32, img.height, -arc / 2, -r - wide / 2, arc, wide)
      g.restore()
    }
  }
  /** 지금 윤곽을 따라 선을 긋는다. glow면 네온처럼 번진다 */
  const line = (col: string, wide: number, glow = 0) => {
    g.save()
    g.lineJoin = 'round'
    g.strokeStyle = col
    g.lineWidth = wide
    g.shadowColor = col
    g.shadowBlur = glow * PX
    g.stroke()
    g.restore()
  }
  const circle = (r: number) => {
    g.beginPath()
    g.arc(0, 0, r, 0, Math.PI * 2)
  }
  /** 타일 결을 따르는 마름모. 이미 그린 윤곽에 이어 붙일 수 있다 */
  const diamond = (x: number, z: number, r: number) => {
    g.moveTo(x - r, z)
    g.lineTo(x, z - r * GRAIN)
    g.lineTo(x + r, z)
    g.lineTo(x, z + r * GRAIN)
    g.closePath()
  }

  const paint = () => {
    if (gone) return
    const [dark, light] = [DARK[world], LIGHT[world]]
    const front = d / 2
    g.setTransform(PX, 0, 0, PX, g.canvas.width / 2, g.canvas.height / 2)
    g.imageSmoothingQuality = 'high'
    g.save()
    outline(g, shape)
    g.clip()

    if (world === 'modern') {
      // 광장: 둘레는 잔디, 안쪽은 돌길
      lay('floor-grass')
      // 내 방은 돌길이 앞 끝까지 이어지고, 작업실은 포탈 쪽으로만 길이 난다
      const plaza: Shape = office ? { w: w - 6.4, d: d - 6.4, back: [7, 2.4], front: [7, 2.4] } : { w: w - 4.4, d: d + 1, back: [2.6, 3], front: [5, 4.2] }
      g.save()
      outline(g, plaza)
      g.clip()
      lay('floor-modern')
      g.restore()
      outline(g, plaza)
      line('#7f455466', 0.3)
      line(light, 0.16)
      if (office) {
        g.save()
        g.beginPath()
        g.rect(-3.6, front - 3.6, 7.2, 6)
        g.clip()
        lay('floor-modern')
        g.restore()
        for (const s of [-1, 1]) {
          g.beginPath()
          g.moveTo(s * 3.6, front - 3.2)
          g.lineTo(s * 3.6, front)
          line('#7f455466', 0.3)
          line(light, 0.16)
        }
      }
      if (office) {
        // 조형물을 두르는 라벤더빛 돌길
        g.save()
        for (const [mode, col] of [['color', '#8f74c8'], ['multiply', '#e2d3f5']] as [GlobalCompositeOperation, string][]) {
          g.globalCompositeOperation = mode
          g.fillStyle = col
          g.beginPath()
          diamond(0, 0.4, 7.9)
          diamond(0, 0.4, 5.9)
          g.fill('evenodd')
        }
        g.restore()
        for (const r of [7.9, 5.9]) {
          g.beginPath()
          diamond(0, 0.4, r)
          line('#7f455455', 0.2)
          line('#fff1ce', 0.09)
        }
      }
    } else lay(`floor-${world}`)

    if (world === 'fantasy') {
      if (office) {
        strip('carpet-fantasy', 0, front, 0, 5.6, 2.8)
        strip('carpet-fantasy', 0, -5.6, 0, -front, 2.8)
        ring('carpet-fantasy', 6.1, 2.1)
      } else {
        circle(3.5)
        g.fillStyle = '#2f5448'
        g.fill()
        ring('carpet-fantasy', 2.85, 1.3)
      }
    }
    if (world === 'steam') {
      if (office) {
        const [x, z] = [7.3, 7.3 * GRAIN]
        strip('carpet-steam', 0, front, 0, z, 2.6)
        const at: [number, number][] = [[-x, 0], [0, -z], [x, 0], [0, z]]
        at.forEach(([x1, z1], i) => strip('carpet-steam', x1, z1, ...at[(i + 1) % 4], 2))
        for (const [px, pz] of at) {
          g.beginPath()
          diamond(px, pz, 1.55)
          g.fillStyle = '#25565c'
          g.fill()
          line('#7a4a22', 0.3)
          line('#f0b04e', 0.2)
        }
      } else {
        g.beginPath()
        diamond(0, 0, 4.9)
        g.fillStyle = '#25565c'
        g.fill()
        line('#7a4a22', 0.26)
        line('#f0b04e', 0.16)
        const at: [number, number][] = [[-3.7, 0], [0, -3.7 * GRAIN], [3.7, 0], [0, 3.7 * GRAIN]]
        at.forEach(([x1, z1], i) => strip('carpet-steam', x1, z1, ...at[(i + 1) % 4], 1.1))
      }
    }
    if (world === 'cafe') {
      g.fillStyle = '#28142b3d'
      g.fillRect(-w / 2, -front, w, d)
      if (office) {
        circle(5.6)
        g.fillStyle = '#5d2b36'
        g.fill()
        line('#2a1420', 0.24)
        for (const [r, t] of [[5.25, 0.14], [4.9, 0.05], [3.9, 0.05]]) {
          circle(r)
          line('#f0b565', t)
        }
      } else {
        circle(3.5)
        g.fillStyle = '#5d2b36'
        g.fill()
        line('#2a1420', 0.16)
        for (const [r, t] of [[3.25, 0.1], [2.95, 0.04], [2.2, 0.04]]) {
          circle(r)
          line('#f0b565', t)
        }
      }
    }
    if (world === 'cyber' || world === 'sf') {
      const cy = world === 'cyber'
      if (cy) {
        // 젖은 바닥에 비친 네온
        g.save()
        g.globalCompositeOperation = 'lighter'
        const rand = rng(31)
        for (let i = 0; i < w * 0.8; i++) {
          const x = (rand() - 0.5) * w
          const z = (rand() - 0.5) * d
          const h = 2 + rand() * 4
          const wash = g.createLinearGradient(0, z - h, 0, z + h)
          const col = rand() > 0.5 ? '#c02a9a' : '#1f7fb8'
          wash.addColorStop(0, col + '00')
          wash.addColorStop(0.5, col + '4a')
          wash.addColorStop(1, col + '00')
          g.fillStyle = wash
          g.fillRect(x, z - h, 0.3 + rand() * 0.7, h * 2)
        }
        g.restore()
      }
      const main = cy ? '#ff46c4' : '#f58a2c'
      const loop: Shape = office ? { w: 15.6, d: 13, back: [4.4, 3.4], front: [4.4, 3.4] } : { w: w * 0.62, d: d * 0.52, back: [1.6, 1.1], front: [1.6, 1.1] }
      const lane = 2.7
      g.save()
      if (office) {
        g.beginPath()
        g.rect(-w, -d, w * 2, d + loop.d / 2 - 0.35)
        g.rect(-w, loop.d / 2 - 0.4, w - lane, 1)
        g.rect(lane, loop.d / 2 - 0.4, w, 1)
        g.clip()
      }
      if (!cy) g.setLineDash([0.9, 0.32])
      outline(g, loop)
      line(main, cy ? 0.12 : 0.24, cy ? 0.35 : 0)
      g.setLineDash([])
      if (!cy) {
        outline(g, loop, 0.55)
        line('#8a8396', 0.07)
      }
      g.restore()
      if (office) {
        // 포탈로 난 길
        for (const s of [-1, 1]) {
          g.beginPath()
          g.moveTo(s * lane, loop.d / 2)
          g.lineTo(s * lane, front)
          if (!cy) g.setLineDash([0.9, 0.32])
          line(main, cy ? 0.12 : 0.24, cy ? 0.35 : 0)
          g.setLineDash([])
        }
      }
      if (cy && office) {
        circle(4.5)
        line('#37e6ff', 0.1, 0.35)
      }
    }

    const [base, trim] = RUG[world]
    // 책상마다 까는 작은 깔개. 가운데 무늬와 같은 모양이다
    if (office && world !== 'modern')
      for (const [x, z] of SEATS) {
        if (!x) continue
        g.save()
        g.translate(x, z + 0.4)
        const mark = (r: number) => {
          if (world === 'steam') {
            g.beginPath()
            diamond(0, 0, r * 1.25)
          } else if (world === 'cyber' || world === 'sf') outline(g, { w: r * 2.1, d: r * 1.9, back: [r * 0.6, r * 0.5], front: [r * 0.6, r * 0.5] })
          else circle(r)
        }
        mark(2.25)
        g.fillStyle = world === 'steam' ? '#25565c' : world === 'cafe' ? '#5d2b36' : world === 'sf' ? '#6d6a8455' : world === 'cyber' ? '#2a165099' : base
        g.fill()
        line(dark + (world === 'sf' ? '66' : ''), 0.13)
        mark(2.05)
        line(trim, world === 'cyber' ? 0.07 : 0.11, world === 'cyber' ? 0.25 : 0)
        g.restore()
      }

    // 포탈 밑의 받침. 밝은 바닥에서도 빛나는 고리가 보인다
    {
      const r = office ? 2.05 : 1.45
      const col = office ? '#ffc65a' : '#5ff5c0'
      for (const [k, w2, fill] of [[1, 0.1, '#1c1030c4'], [0.8, 0.05, '']] as [number, number, string][]) {
        g.beginPath()
        g.ellipse(exit.x, exit.z, r * k, r * 0.78 * k, 0, 0, Math.PI * 2)
        if (fill) {
          g.fillStyle = fill
          g.fill()
        }
        line(col, w2, 0.3)
      }
    }

    // 쉼터 깔개
    if (!office && world !== 'modern') rugs = [[2.7 - w / 2, 2.6, 5, 4]]
    for (const [x, z, rw, rd] of rugs) {
      for (const [k, col, t] of [[1, base, 0], [0.93, trim, 0.13], [0.86, trim, 0.045]] as [number, string, number][]) {
        g.beginPath()
        g.ellipse(x, z, (rw / 2) * k, (rd / 2) * k, 0, 0, Math.PI * 2)
        if (t) line(col, t, world === 'cyber' ? 0.25 : 0)
        else {
          g.fillStyle = col
          g.fill()
          line(dark, 0.14)
        }
      }
    }

    // 그늘: 뒷벽 밑과 가장자리만 살짝
    const vign = g.createRadialGradient(0, 0, w * 0.22, 0, 0, w * 0.6)
    vign.addColorStop(0, '#15072700')
    vign.addColorStop(1, '#15072775')
    g.fillStyle = vign
    g.fillRect(-w / 2, -front, w, d)
    const top = g.createLinearGradient(0, -front, 0, -front + 4)
    top.addColorStop(0, '#130c27a8')
    top.addColorStop(1, '#13093600')
    g.fillStyle = top
    g.fillRect(-w / 2, -front, w, 4)
    g.restore()

    outline(g, shape)
    line(dark, office ? 0.42 : 0.21)
    line(light, office ? 0.12 : 0.065)
    mesh.material.map!.needsUpdate = true
  }
  Promise.all(texs.map((t) => artReady.get(t))).then(paint)
}

/* ───────────────────────── 방 한 채를 세운다 ───────────────────────── */

/** 막는 타원 하나 (가구가 차지하는 자리) */
export interface Block {
  x: number
  z: number
  rx: number
  rz: number
}

export interface Room {
  group: THREE.Group
  /** 팀 작업실에서 한 사람 책상을 놓는다. lead는 뒤 가운데의 큰 책상 */
  desk: (x: number, z: number, lead: boolean) => void
  /** 매 프레임: 먼지 입자, 포탈, 카메라 앞 가구 투명도를 갱신한다 */
  tick: (player: THREE.Vector3, time: number) => void
  /** 지금 누군가 앉아 있는 책상 자리들(나·팀원·가상 팀원). 그 책상은 반투명해지지 않고 하반신을 가려, 앉은 사람이 떠 보이지 않게 한다 */
  setSeated: (positions: THREE.Vector3[]) => void
  /** 그 자리에 앉은 사람 그림을 옮길 거리(월드 단위). y는 위로, x는 오른쪽으로. 얼굴이 책상과 소품에 가리지 않게 한다 */
  sitOffsetAt: (pos: THREE.Vector3) => { x: number; y: number }
  /** 내 방 가구 하나를 그림으로 놓는다. 그릴 수 있으면 true */
  furniture: (id: string, x: number, z: number, turn: number, neighbor: boolean) => boolean
  /** 물건 밑에 깔리는 접지 그림자 */
  contact: (x: number, z: number, w: number) => Flat
  /** 가구가 막는 자리 */
  blocks: Block[]
  /** 섬으로 나가는 포탈 자리 */
  exit: THREE.Vector3
}

/** 등과 빛무리 색 */
const HUE: Record<string, string> = { modern: '#ffbe88', fantasy: '#ffc34d', steam: '#ff9133', cyber: '#17ddff', sf: '#68dcff', cafe: '#ff953d' }

/** 포탈 그림 한 장에 든 칸 수 */
const PORTAL = { cols: 6, rows: 4, fps: 5 }

/** 방 한 채를 평면 그림으로 세운다. office면 팀 작업실, 아니면 내 방 */
export const buildRoom = (world: string, shape: Shape = HALL, office = true): Room => {
  const group = new THREE.Group()
  const plan = office ? OFFICE[world] : ROOM[world]
  const hue = HUE[world]
  const modern = world === 'modern'
  // 움직이는 가구 그림을 제자리에서 움직이게 하는 관리자(방마다 하나)
  const motion = createTileMotion()
  const fadeList: Flat[] = []
  const glowList: [Flat, number][] = []
  const blocks: Block[] = []
  /** 역할 책상의 그림과 그 앉는 자리 */
  const deskMeshes: { mesh: Flat; x: number; z: number; lead: boolean }[] = []
  /** 지금 앉아 있는 사람들의 책상 자리 (그 책상은 투명해지지 않게 둔다) */
  let seatedAt: THREE.Vector3[] = []
  const half = shape.w / 2
  const back = -shape.d / 2
  const front = shape.d / 2

  // 바깥 풍경
  const far = canvasBillboard(group, drawBackdrop(world), 0, -16 * Math.tan(ISO) + (office ? 9.5 / COS_ISO : 0), -16, office ? 108 : 72, office ? 78 : 52)
  far.material.depthWrite = false
  far.renderOrder = -10

  // 섬으로 나가는 포탈 자리. 작업실은 앞 가운데, 내 방은 앞 오른쪽이다
  const exit = new THREE.Vector3(office ? HALL_EXIT[0] : half - 2.3, 0, office ? HALL_EXIT[1] : front - 2.2)
  drawFloor(group, world, shape, office, exit, plan.rugs)

  /** 벽 한 칸을 그려 세운다 */
  const wall = (x1: number, z1: number, x2: number, z2: number, window = false) => {
    const len = Math.hypot(x2 - x1, z2 - z1)
    const mesh = canvasBillboard(group, drawWall(world, len, plan.wall, window), (x1 + x2) / 2, plan.wall / (2 * COS_ISO), (z1 + z2) / 2, len + 0.018, plan.wall)
    mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1)
  }
  /** 바닥 앞쪽 두께 */
  const rim = (x1: number, z1: number, x2: number, z2: number) => {
    const len = Math.hypot(x2 - x1, z2 - z1)
    const high = office ? 1 : 0.64
    const mesh = canvasBillboard(group, drawRail(world, len), (x1 + x2) / 2, -high / (2 * COS_ISO), (z1 + z2) / 2, len + 0.018, high)
    mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1)
  }
  const [bx, bz] = shape.back
  const [fx, fz] = shape.front
  wall(bx - half, back, half - bx, back, plan.window)
  wall(-half, back + bz, bx - half, back)
  wall(half - bx, back, half, back + bz)
  rim(-half, front - fz, fx - half, front)
  rim(fx - half, front, half - fx, front)
  rim(half - fx, front, half, front - fz)

  /** 바닥을 비추는 불빛. 바닥 밖으로 새지 않게 가장자리까지만 퍼진다 */
  const glow = (x: number, z: number, w: number, d: number, color: string, opacity: number) => {
    const mesh = glowPlane(group, x, z, Math.min(w, (half - Math.abs(x)) * 2), Math.min(d, (front - Math.abs(z)) * 2), color, opacity, true)
    glowList.push([mesh, opacity])
  }

  /** 그림 한 장을 세워 놓는다 */
  const place = ({ art, x, z, w, y = 0, lean, turn = false, lamp = false, soft = false }: Item): Flat => {
    const wide = w ?? SIZE[art] * (office ? OFFICE_SCALE : 1)
    const tex = loadArt(art)
    const mesh = billboard(group, tex, x, 0, z, wide, 1)
    motion.attach(art, mesh.material, tex, artReady.get(tex))
    mesh.visible = false
    // 왼쪽 가구는 오른쪽을, 오른쪽 가구는 왼쪽을 본다. 비스듬한 벽에 붙는 것은 벽과 같은 쪽으로 기울게 뒤집는다
    const slope = SLOPE[art] ?? 0
    const flip = lean ? slope * lean < 0 : (Math.abs(x) > 0.5 && FACES_RIGHT.has(art) === x > 0) !== turn
    if (flip) mesh.scale.x = -wide
    artReady.get(tex)!.then(() => {
      const h = (wide * tex.image.height) / tex.image.width
      mesh.position.y = (h * 0.5 + y - 0.06) / COS_ISO
      mesh.scale.y = h / COS_ISO
      // 벽이나 난간에 붙는 그림은 바닥선이 벽과 나란하도록 펴고, 바닥선 한가운데를 자리에 맞춘다
      if (lean !== undefined && slope) {
        mesh.position.y -= (Math.abs(slope) * wide * 0.5) / COS_ISO
        mesh.updateMatrix()
        mesh.matrix.elements[1] = (wide * ((flip ? -lean : lean) - slope)) / COS_ISO
        mesh.matrixAutoUpdate = false
      }
      mesh.visible = true
    })
    if (y === 0) {
      glowPlane(group, x, z - 0.16 * wide, wide * 1.12, wide * 0.62, '#1b0929', 0.62)
      // 앞 가장자리의 난간과 화분은 사람이 그 뒤로 지나간다
      if (!soft && z < front - 1) blocks.push({ x, z: z - wide * 0.17, rx: wide * 0.42, rz: wide * 0.18 })
    }
    if (lamp) glow(x, z - 0.3, wide * 3.4, wide * 2.6, hue, modern || world === 'sf' ? 0.2 : 0.32)
    // 카메라 앞을 가리는 가구는 가까우면 반투명해진다 (tick에서 조절)
    if (z > back + 2.4) {
      mesh.material.transparent = true
      mesh.material.alphaTest = 0.08
      mesh.renderOrder = 10 + z
      fadeList.push(mesh)
    }
    return mesh
  }
  const items = office ? OFFICE[world].items : ROOM[world].items(half, back, front, ruler(shape, 1))
  items.forEach(place)
  if (office) glowPlane(group, 0, 0.4, 11, 9, hue, modern || world === 'sf' ? 0.12 : 0.26, true)

  // 포탈. 작업실은 금빛, 내 방은 초록빛으로 섬 지도의 포탈과 맞춘다
  const portalArt = loadArt(office ? 'portal-office' : 'portal-room')
  const pw = office ? 3.3 : 2.4
  const ph = (pw * 204) / 150
  const portal = billboard(group, portalArt, exit.x, 0, exit.z + (ph * 48) / 204 / Math.sin(ISO), pw, ph)
  portal.visible = false
  Object.assign(portal.material, { transparent: true, alphaTest: 0.02, depthWrite: false })
  portal.position.y = ph / 2 / COS_ISO
  portal.renderOrder = 10 + portal.position.z
  fadeList.push(portal)
  const portalMap = portalArt.clone()
  portal.material.addEventListener('dispose', () => portalMap.dispose())
  artReady.get(portalArt)!.then(() => {
    portalMap.image = portalArt.image
    portalMap.repeat.set(1 / PORTAL.cols, 1 / PORTAL.rows)
    portalMap.needsUpdate = true
    portal.material.map = portalMap
    portal.material.needsUpdate = true
    portal.visible = true
  })
  glow(exit.x, exit.z, pw * 2.2, pw * 1.6, office ? '#ffb347' : '#3ff0b0', modern || world === 'sf' ? 0.2 : 0.34)

  // 공중에 떠다니는 먼지/불씨 입자
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const count = office ? 56 : 18
  const geo = new THREE.BufferGeometry()
  const pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  geo.setAttribute('position', pos)
  const dust = new THREE.Points(
    geo,
    new THREE.PointsMaterial({ transparent: true, opacity: modern ? 0.86 : 0.68, depthWrite: false, size: modern ? 4 : 2, color: modern ? '#ffb4d2' : world === 'cyber' ? '#9dfdff' : '#ffeda4', sizeAttenuation: false }),
  )
  dust.frustumCulled = false
  dust.material.addEventListener('dispose', () => geo.dispose())
  group.add(dust)

  return {
    group,
    blocks,
    exit,
    desk: (x, z, lead) => {
      const art = lead ? OFFICE[world].lead : OFFICE[world].desk
      glowPlane(group, x, z, 5, 3.1, hue, 0.16, true)
      // 역할 책상은 좌우 상관없이 같은 방향으로 둔다. 안 그러면 책상의 높은 소품(화분 등)이 한쪽에서만 앉은 사람 상반신을 가린다
      const mesh = place({ art, x, z: z + 1.24, w: SIZE[art] * OFFICE_SCALE * (lead ? 1 : 1.06), turn: !lead && x < 0 })
      deskMeshes.push({ mesh, x, z, lead })
    },
    setSeated: (positions) => {
      seatedAt = positions
    },
    sitOffsetAt: (pos) => {
      const lead = deskMeshes.find((m) => Math.hypot(m.x - pos.x, m.z - pos.z) < 0.6)?.lead
      const [side, middle] = SIT_LIFT[world] ?? [1, 1]
      return lead ? { x: LEAD_ASIDE[world] ?? 0, y: middle } : { x: 0, y: side }
    },
    tick: (player, time) => {
      if (still) time = 0
      motion.tick(time)
      const n = Math.floor(time * PORTAL.fps) % (PORTAL.cols * PORTAL.rows)
      portalMap.offset.set((n % PORTAL.cols) / PORTAL.cols, 1 - (Math.floor(n / PORTAL.cols) + 1) / PORTAL.rows)
      for (let i = 0; i < count; i++) {
        const t = (i * 0.791 + time * (0.065 + 0.018 * (i % 4))) % 1
        pos.setXYZ(i, ((i * 0.382) % 1 - 0.5) * shape.w + Math.sin(i + time * 0.7) * 0.92, (modern ? 1 - t : t) * 6, ((i * 0.6197) % 1 - 0.5) * shape.d)
      }
      pos.needsUpdate = true
      glowList.forEach(([g, base], i) => {
        g.material.opacity = base * (1 + 0.18 * Math.sin(time * 2 + i))
      })
      // 누군가 앉아 있는 책상은 투명해지지 않고 하반신을 가린다(나·팀원·가상 팀원 모두. 내가 그 뒤를 지나가도 앉은 사람이 떠 보이지 않게)
      const seatMeshes = new Set<Flat>()
      for (const s of seatedAt) {
        const d = deskMeshes.find((d) => Math.hypot(d.x - s.x, d.z - s.z) < 0.6)?.mesh
        if (d) seatMeshes.add(d)
      }
      // 내 캐릭터 앞을 가리는 가구는 투명하게
      for (const m of fadeList) {
        if (seatMeshes.has(m)) {
          m.material.opacity += (1 - m.material.opacity) * 0.3
          continue
        }
        const dz = m.position.z - player.z
        const blocking = dz > 0 && dz * Math.sin(ISO) < m.scale.y * COS_ISO && Math.abs(m.position.x - player.x) < Math.abs(m.scale.x) * 0.45 + 0.43
        m.material.opacity += ((blocking ? (m === portal ? 0.7 : 0.32) : 1) - m.material.opacity) * 0.22
      }
    },
    furniture: (id, x, z, turn, neighbor) => {
      const art = ROOM[world].own[id]
      if (!art) return false
      place({ art, x, z: z + 0.42, w: neighbor ? Math.min(1.7, SIZE[art]) : undefined, turn: turn % 2 === 1, soft: true })
      return true
    },
    contact: (x, z, w) => glowPlane(group, x, z, w, w * 0.75, '#1b0929', 0.78),
  }
}

/* ───────────────────────── 트로피·수조 등 입체 소품 (원본 그대로) ───────────────────────── */

type ItemPart = ['box' | 'ball' | 'tube', string, [number, number, number], [number, number, number]]

/** 바닥 타일로 그릴 수 없는 소품만 작은 상자를 쌓아 만든다 (원본과 동일) */
const ITEMS: Record<string, ItemPart[]> = {
  tank: [['box', '#20242f', [1.2, 0.6, 0.6], [0, 0.3, 0]], ['box', '#4fd3ff', [1.1, 0.6, 0.5], [0, 0.9, 0]]],
  arcade: [['box', '#d8375a', [0.8, 1.7, 0.7], [0, 0.85, -0.1]], ['box', '#7cf3c4', [0.6, 0.45, 0.04], [0, 1.25, 0.27]]],
  piano: [['box', '#11141d', [1.4, 1.1, 0.5], [0, 0.55, -0.3]], ['box', '#e8edf7', [1.3, 0.06, 0.35], [0, 0.7, 0.1]]],
  stand: [['box', '#c9d2e6', [0.8, 0.9, 0.8], [0, 0.45, 0]], ['box', '#ffd23f', [0.84, 0.06, 0.84], [0, 0.9, 0]]],
  carpet: [['box', '#c22a4a', [1.55, 0.03, 1.55], [0, 0.03, 0]]],
  trophy: [
    ['box', '#412337', [0.84, 0.16, 0.59], [0, 0.09, 0]], ['box', '#815047', [0.73, 0.15, 0.51], [0, 0.22, 0]],
    ['box', '#ffe575', [0.42, 0.12, 0.06], [0, 0.21, 0.26]], ['box', '#ba6820', [0.54, 0.09, 0.4], [0, 0.34, 0]],
    ['box', '#ffd443', [0.19, 0.27, 0.19], [0, 0.47, 0]], ['box', '#ec8f27', [0.39, 0.13, 0.33], [0, 0.61, 0]],
    ['box', '#ffbe2a', [0.62, 0.32, 0.41], [0, 0.82, 0]], ['box', '#fff09e', [0.73, 0.09, 0.5], [0, 1, 0]],
    ['box', '#fffbe6', [0.07, 0.25, 0.05], [-0.17, 0.84, 0.215]],
    ...[-1, 1].flatMap((n): ItemPart[] => [
      ['box', '#ffcc3f', [0.23, 0.07, 0.09], [n * 0.41, 0.94, 0]],
      ['box', '#ffcc3f', [0.08, 0.24, 0.09], [n * 0.49, 0.84, 0]],
      ['box', '#e99c26', [0.22, 0.07, 0.09], [n * 0.4, 0.73, 0]],
    ]),
  ],
}

const ITEM_GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  ball: new THREE.SphereGeometry(1, 20, 14),
  tube: new THREE.CylinderGeometry(1, 1, 1, 20),
}

/** 소품 하나를 작은 상자들로 만든다 */
export const buildItem = (id: string): THREE.Group => {
  const group = new THREE.Group()
  for (const [shape, color, size, at] of ITEMS[id] ?? []) {
    const mesh = new THREE.Mesh(ITEM_GEO[shape], new THREE.MeshStandardMaterial({ color, roughness: 0.6 }))
    mesh.scale.set(...size)
    mesh.position.set(...at)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}
