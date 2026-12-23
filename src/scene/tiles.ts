import * as THREE from 'three'
import { createTileMotion } from './tileMotion'

/*
 * 2D 픽셀 그림으로 방(내 방, 팀 작업실)을 그린다. 원본 HTML과 같은 방식이다.
 * three.js를 쓰지만 입체 모델은 없다. 바닥·벽·가구는 모두 평면(빌보드)에 그린 그림이고,
 * 세계관별 타일 80장(src/assets/tiles/)과 캔버스에 직접 그린 그림을 올려 꾸민다.
 * 카메라는 직교(아이소메트릭)라 평면들이 비스듬한 픽셀 방처럼 보인다.
 *
 * 숫자와 배치는 원본과 그대로 맞춘다. 함수 이름만 읽을 수 있게 바꿨다.
 */

/** 아이소메트릭 기울기(40도). 평면을 눕힐 때와 높이 보정에 쓴다 */
const ISO = (40 * Math.PI) / 180
const COS_ISO = Math.cos(ISO)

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

/** cafe는 전용 타일이 없어 steam 타일을 빌려 쓴다 */
const tileWorld = (w: string) => (w === 'cafe' ? 'steam' : w)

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

/** 내 방 벽 한 면(벽돌/유리창)을 가로 len칸 길이의 캔버스에 그린다 */
function drawWall(world: string, len: number, railing: boolean): CanvasRenderingContext2D {
  const [c0, c1, c2, c3] = PALETTE[world]
  const g = ctx2d(len * 44, 132)
  const W = g.canvas.width
  const H = g.canvas.height
  const rand = rng(77)
  const metal = world === 'sf' || world === 'cyber'
  const window = !railing && ['cafe', 'cyber', 'sf'].includes(world)
  const px = (x: number, y: number, w: number, h: number, col: string) => {
    g.fillStyle = col
    g.fillRect(Math.round(x), y, Math.ceil(w), h)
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
    const ww = W - 19
    px(15, 10, ww - 19 + 8, 91, c0)
    g.clearRect(19, 15, ww - 19, 80)
    for (let i = 1; i < 7; i++) {
      const x = 19 + ((ww - 19) * i) / 7
      px(x - 3, 15, 6, 80, c0)
      px(x - 2, 15, 1, 80, c2)
    }
    px(19, 29, ww - 19, 3, c0)
    px(19, 97, ww - 19, 3, c3)
    if (world === 'cafe')
      for (const f of [0.24, 0.5, 0.76]) {
        const x = f * W
        px(x - 1, 9, 2, 31, c0)
        px(x - 3, 35, 6, 6, c3)
        for (let i = 0; i < 10; i++) px(x - 4 - i, 40 + i, 8 + i * 2, 1, i === 9 ? c3 : c0)
        px(x - 5, 50, 10, 4, '#fff6d9')
        const glow = g.createRadialGradient(x, 52, 0, x, 52, 34)
        glow.addColorStop(0, '#ffdf82ae')
        glow.addColorStop(1, '#ff993300')
        g.fillStyle = glow
        g.fillRect(x - 34, 18, 68, 68)
      }
  }
  for (let x = 0; x < W; x += 24) {
    px(x, 103, 23, 28, c1)
    px(x + 2, 106, 20, 19, c0)
    px(x + 4, 108, 16, 16, c1)
    px(x + 5, 109, 14, 1, c2)
  }
  for (const x of [1, W - 14]) {
    px(x, 2, 13, H - 2, c0)
    px(x + 2, 3, 8, H - 4, c1)
    px(x + 2, 3, 2, H - 4, c2)
    for (const y of [13, 97, 119]) {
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

/** 팀 작업실 난간/울타리를 가로 len칸 길이의 캔버스에 그린다 */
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

/* ───────────────────────── 타일 그림 80장 불러오기 ───────────────────────── */

/** src/assets/tiles/*.webp 를 Vite가 URL로 묶는다. 키는 '../assets/tiles/cyber-0.webp' 꼴 */
const tileUrls = import.meta.glob('../assets/tiles/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

const loader = new THREE.TextureLoader()
const tileCache = new Map<string, THREE.Texture>()
/** 각 타일 텍스처가 실제로 로드됐을 때 풀리는 약속 (그림을 그 위에 깔 때 기다린다) */
const tileReady = new WeakMap<THREE.Texture, Promise<void>>()

/** 세계관·번호로 타일 한 장을 불러온다. 한 번 부르면 캐시한다 */
const loadTile = (world: string, idx: number): THREE.Texture => {
  const key = world + '-' + idx
  let tex = tileCache.get(key)
  if (!tex) {
    let done!: () => void
    const ready = new Promise<void>((r) => (done = r))
    tex = loader.load(tileUrls['../assets/tiles/' + key + '.webp'], () => done())
    tileReady.set(tex, ready)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.magFilter = THREE.NearestFilter
    tileCache.set(key, tex)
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

/* ───────────────────────── 바닥(육각 타일)과 뒷벽 ───────────────────────── */

/** 바닥에 타일 두 장(0=기본, 1=강조)을 육각으로 깐다. isRoom이면 방 모양으로 잘라낸다 */
function drawFloor(group: THREE.Object3D, world: string, w: number, d: number, isRoom: boolean, shadow = false): void {
  const px = shadow ? 18 : 48
  const ctx = ctx2d(Math.round(w * px), Math.round(d * px))
  const base = loadTile(tileWorld(world), 0)
  const mark = loadTile(tileWorld(world), 1)
  const mesh = canvasBillboard(group, ctx, 0, 0, 0, w, d, true)
  if (shadow) {
    mesh.position.y = -2.05
    mesh.material.color.set(world === 'modern' ? '#9c9ca7' : '#897e98')
  }
  let gone = false
  mesh.material.addEventListener('dispose', () => {
    gone = true
  })
  const paint = () => {
    if (gone || !base.image || !mark.image) return
    const k = isRoom ? 0.57 : 1
    ctx.setTransform(px, 0, 0, px, ctx.canvas.width / 2, ctx.canvas.height / 2)
    ctx.imageSmoothingEnabled = true
    if (isRoom) {
      ctx.clearRect(-w / 2, -d / 2, w, d)
      const P = w / 2
      const R = d / 2
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(-P, -R + 1.6)
      ctx.lineTo(-P + 3.2, -R)
      ctx.lineTo(P - 3.2, -R)
      ctx.lineTo(P, -R + 1.6)
      ctx.lineTo(P, R - 1.25)
      ctx.lineTo(P - 2, R)
      ctx.lineTo(-P + 2, R)
      ctx.lineTo(-P, R - 1.25)
      ctx.closePath()
      ctx.clip()
    }
    ctx.fillStyle = DARK[world]
    ctx.fillRect(-w / 2, -d / 2, w, d)
    const warm = world === 'steam' || world === 'cafe'
    const modern = world === 'modern'
    const cw = (modern ? (isRoom ? 2.48 : 3.2) : warm ? 3.6 : world === 'cyber' ? 3.45 : 2.5) * k
    const ch = cw * 0.83
    for (let row = -Math.ceil(d / 2 / ch) - 1; row <= d / 2 / ch + 1; row++)
      for (let col = -Math.ceil(w / 4 / cw) - 1; col <= w / 4 / cw + 1; col++) {
        const tx = (2 * col + (row & 1)) * cw
        const ty = row * ch
        const edge = modern && (Math.abs(tx) > w / 2 - (isRoom ? 2.1 : 4.7) * k || Math.abs(ty) > d / 2 - 2 * k || (!isRoom && Math.hypot(tx, ty) < 3.6))
        const vent = (world === 'sf' || world === 'cyber') && tx === 0 && row === (isRoom ? 2 : 4)
        ctx.save()
        ctx.translate(tx, ty)
        ctx.transform(cw, -ch, cw, ch, 0, 0)
        if (vent) ctx.rotate(-Math.PI / 2)
        if (!vent && col * 3 + row * 7 & 2) ctx.rotate(Math.PI)
        ctx.drawImage((edge || vent ? mark : base).image, -0.506, -0.506, 1.012, 1.012)
        ctx.restore()
      }
    if (world === 'cafe' || world === 'cyber') {
      ctx.fillStyle = world === 'cafe' ? '#28142b55' : '#120f38a0'
      ctx.fillRect(-w / 2, -d / 2, w, d)
    }
    // 길(러너) 무늬
    if (!shadow && (world === 'fantasy' || warm)) {
      const rw = isRoom ? 3.55 : 3.7
      const step = world === 'fantasy' ? 2.4 : 5.8
      ctx.save()
      ctx.translate(0, isRoom ? -0.5 : 0)
      if (world === 'cafe' || (isRoom && world === 'steam')) ctx.rotate(Math.PI / 2)
      ctx.beginPath()
      ctx.rect(-rw / 2, isRoom ? -d * 0.3 : -d / 2, rw, isRoom ? d * 0.6 : d)
      ctx.clip()
      for (let p = 0; p < d / 2 + step; p += step)
        for (const s of [-1, 1]) {
          ctx.save()
          ctx.translate(0, s * p)
          ctx.rotate(Math.PI / 2)
          ctx.drawImage(mark.image, -step / 2, -rw / 2, step + 0.02, rw)
          ctx.restore()
        }
      ctx.restore()
    }
    // 팀 작업실 바닥 가운데의 원형 문장
    if (!isRoom && !shadow) {
      for (const [radius, lw, col] of [[4.35, 0.98, DARK[world]], [4.78, 0.09, LIGHT[world]], [3.91, 0.09, LIGHT[world]], [5, 0.046, DARK[world]]] as [number, number, string][]) {
        ctx.beginPath()
        ctx.arc(0, 0, radius, 0, Math.PI * 2)
        ctx.globalAlpha = modern ? 0.34 : 0.83
        ctx.strokeStyle = col
        ctx.lineWidth = lw
        ctx.stroke()
      }
      ctx.globalAlpha = 0.94
      ctx.fillStyle = LIGHT[world]
      for (let i = 0; i < 32; i++) {
        ctx.rotate(Math.PI / 16)
        ctx.save()
        ctx.translate(4.35, 0)
        ctx.rotate(Math.PI / 4)
        const s = i % 4 === 0 ? 0.31 : 0.095
        ctx.fillRect(-s / 2, -s / 2, s, s)
        ctx.restore()
      }
      ctx.globalAlpha = 1
    }
    const vign = ctx.createRadialGradient(0, 0, 1, 0, 0, w * 0.52)
    vign.addColorStop(0, '#15072700')
    vign.addColorStop(0.6, '#17093112')
    vign.addColorStop(1, '#18092d94')
    ctx.fillStyle = vign
    ctx.fillRect(-w / 2, -d / 2, w, d)
    const top = ctx.createLinearGradient(0, -d / 2, 0, -d / 2 + 4 * k)
    top.addColorStop(0, '#130c27c7')
    top.addColorStop(1, '#19093600')
    ctx.fillStyle = top
    ctx.fillRect(-w / 2, -d / 2, w, 4 * k)
    if (isRoom) {
      ctx.restore()
      ctx.lineJoin = 'round'
      ctx.lineWidth = 0.21
      ctx.strokeStyle = DARK[world]
      ctx.stroke()
      ctx.lineWidth = 0.065
      ctx.strokeStyle = LIGHT[world]
      ctx.stroke()
    }
    mesh.material.map!.needsUpdate = true
  }
  Promise.all([tileReady.get(base), tileReady.get(mark)]).then(paint)
}

/** 팀 작업실 뒷벽(타일 패널)과 아래 굽도리를 그린다 */
function drawBackWall(group: THREE.Object3D, world: string, w: number, d: number): void {
  const ctx = ctx2d(w * 30, 330)
  const lit = world === 'cafe' || world === 'cyber'
  const space = world === 'sf'
  const panel: Record<string, string[]> = {
    fantasy: ['#5b3239', '#64393d', '#683b40'],
    modern: ['#ad6054', '#b46552', '#c97556'],
    steam: ['#553036', '#452633', '#603b39'],
    sf: ['#746f90', '#524f73', '#666080'],
    cyber: ['#24204b', '#182045', '#352361'],
    cafe: ['#251e37', '#1a1935', '#262540'],
  }
  ctx.fillStyle = DARK[world]
  ctx.fillRect(0, 0, w * 30, 330)
  const bw = space ? 70 : lit ? 48 : 32
  const bh = space ? 64 : lit ? 92 : 14
  for (let r = 0; r < 330 / bh; r++)
    for (let c = -1; c < (w * 30) / bw; c++) {
      const x = c * bw + (r % 2) * (bw / 2)
      const y = r * bh
      ctx.fillStyle = panel[world][Math.abs(c + r * 13) % 3]
      ctx.fillRect(x, y, bw - 2, bh - 2)
      ctx.fillStyle = '#ffffff17'
      ctx.fillRect(x, y, bw - 2, 1)
      if (lit)
        for (let g = 0; g < 24; g++) {
          ctx.fillStyle = (c * 3 + r * 5 + g * 17) % 7 > 4 ? LIGHT[world] + 'bb' : '#5463aa47'
          ctx.fillRect(x + 3 + (g % 4) * 11, y + 4 + Math.floor(g / 4) * 15, 5, 8)
        }
    }
  for (let x = 0; x < w * 30; x += 148) {
    ctx.fillStyle = DARK[world]
    ctx.fillRect(x, 0, 10, 330)
    ctx.fillStyle = LIGHT[world] + '72'
    ctx.fillRect(x + 3, 0, 2, 330)
  }
  for (const y of [0, 305, 323]) {
    ctx.fillStyle = DARK[world]
    ctx.fillRect(0, y, w * 30, 8)
    ctx.fillStyle = LIGHT[world]
    ctx.fillRect(0, y, w * 30, 2)
  }
  canvasBillboard(group, ctx, 0, 11 / 2 / COS_ISO, -d / 2, w, 11)
  const base = ctx2d(w * 30, 48)
  base.fillStyle = DARK[world]
  base.fillRect(0, 0, w * 30, 48)
  for (let x = 0; x < w * 30; x += 38) {
    base.fillStyle = panel[world][(x / 38) % 3]
    base.fillRect(x, 5, 36, 22)
    base.fillStyle = LIGHT[world]
    base.fillRect(x, 0, 37, 2)
    base.fillRect(x + 16, 13, 3, 3)
  }
  canvasBillboard(group, base, 0, -0.8 / COS_ISO, d / 2, w, 1.6)
}

/* ───────────────────────── 세계관별 가구 타일 번호표 ───────────────────────── */

type TileRef = number | [string, number]
interface Furnish {
  wall: TileRef[]
  centre: TileRef
  desk: TileRef
  side: TileRef[]
  edge: TileRef[]
  light: TileRef
  hue: string
}

/** 각 세계관에서 벽/중앙/책상/옆/가장자리/조명에 쓰는 타일 번호와 빛 색 */
const FURNISH: Record<string, Furnish> = {
  modern: { wall: [4, 2, 2, 5], centre: 8, desk: 11, side: [5, 14, 10, 5], edge: [7, 12, 7], light: 6, hue: '#ffbe88' },
  fantasy: { wall: [2, 6, 2, 3], centre: 8, desk: 9, side: [3, 11, 5, 6], edge: [12, 15, 12], light: 13, hue: '#ffc34d' },
  steam: { wall: [2, 3, 4, 5], centre: 8, desk: 9, side: [5, 11, 6, 12], edge: [7, 15, 13], light: 14, hue: '#ff9133' },
  cyber: { wall: [4, 5, 2, 6], centre: 8, desk: 9, side: [5, 13, 12, 7], edge: [3, 15, 11], light: 14, hue: '#17ddff' },
  sf: { wall: [4, 2, 7, 6], centre: 8, desk: 9, side: [7, 11, 5, 6], edge: [3, 13, 14], light: 12, hue: '#68dcff' },
  cafe: {
    wall: [['modern', 4], ['fantasy', 6], ['modern', 2], ['fantasy', 6]], centre: ['modern', 9], desk: ['modern', 11],
    side: [['fantasy', 6], ['modern', 10], ['modern', 7], ['modern', 5]], edge: [['modern', 7], 10, ['fantasy', 15]], light: 14, hue: '#ff953d',
  },
}

/* ───────────────────────── 방 한 채를 세운다 ───────────────────────── */

export interface Room {
  group: THREE.Group
  /** 팀 작업실에서 한 사람 책상을 놓는다 */
  desk: (x: number, z: number) => void
  /** 매 프레임: 먼지 입자와 카메라 앞 가구 투명도를 갱신한다 */
  tick: (player: THREE.Vector3, time: number) => void
  /** 내 방 가구 하나를 타일 그림으로 놓는다. 그릴 수 있으면 true */
  furniture: (id: string, x: number, z: number, turn: number, neighbor: boolean) => boolean
  /** 물건 밑에 깔리는 접지 그림자 */
  contact: (x: number, z: number, w: number) => Flat
}

/** 내 방(42×24 기본값은 팀 작업실) 한 채를 평면 그림으로 세운다 */
export const buildRoom = (world: string, width = 42, depth = 24, isRoom = false): Room => {
  const group = new THREE.Group()
  const fx = FURNISH[world]
  // 움직이는 가구 그림(6종)을 원본 그대로 제자리에서 움직이게 하는 관리자(방마다 하나)
  const motion = createTileMotion()
  const fadeList: Flat[] = []
  const glowList: Flat[] = []
  const back = -depth / 2
  const half = width / 2
  const front = depth / 2

  if (!isRoom) drawFloor(group, world, 56, 41, false, true)
  drawFloor(group, world, width, depth, isRoom)

  /** 그림 한 장을 세워 놓는다. idx=타일번호, flip=좌우반전, yOff=띄움, color=색틴트 */
  function place(idx: TileRef, x: number, z: number, scale: number, flip = false, yOff = 0, color = 0xffffff): Flat {
    const tex = typeof idx === 'number' ? loadTile(tileWorld(world), idx) : loadTile(idx[0], idx[1])
    const mesh = billboard(group, tex, x, 0, z, scale, 1)
    // 움직이는 그림이면 재질의 그림을 방 전용 애니메이션 텍스처로 바꾼다(위치·크기·반전은 그대로)
    const key = (typeof idx === 'number' ? tileWorld(world) : idx[0]) + '-' + (typeof idx === 'number' ? idx : idx[1])
    motion.attach(key, mesh.material, tex, tileReady.get(tex))
    mesh.visible = false
    mesh.material.color.setHex(color)
    if (flip) mesh.scale.x = -scale
    tileReady.get(tex)!.then(() => {
      const h = (scale * tex.image.height) / tex.image.width
      mesh.position.y = (h * 0.5 + yOff - 0.06) / COS_ISO
      mesh.scale.y = h / COS_ISO
      // 내 방 뒷벽에 붙는 큰 그림은 살짝 기울여 비스듬한 벽처럼 보이게
      if (isRoom && z < back + 1.1 && Math.abs(x) < half - 3.2) {
        const skew = world === 'modern' ? -0.213 : world === 'fantasy' || (world === 'steam' && idx === 2) ? 0.132 : 0
        if (skew) {
          mesh.position.y -= (Math.abs(skew) * scale * 0.28) / COS_ISO
          mesh.updateMatrix()
          mesh.matrix.elements[1] = (scale * skew) / COS_ISO
          mesh.matrixAutoUpdate = false
        }
      }
      mesh.visible = true
    })
    if (yOff === 0) {
      if (isRoom) {
        glowPlane(group, x, z - 0.17 * scale, scale * 1.21, scale * 0.68, '#1b0929', 0.75)
        glowPlane(group, x - 0.13 * scale, z - 0.05 * scale, scale * 1.22, scale * 0.39, '#190922', 0.47)
      } else {
        glowPlane(group, x - 0.08 * scale, z - 0.28 * scale, scale * 1.28, scale * 0.88, '#1b0929', 0.68)
      }
    }
    // 카메라 앞을 가리는 가구는 가까우면 반투명해진다 (tick에서 조절)
    if (z > back + 2 && Math.abs(x) < (isRoom ? half : 13) && yOff >= 0) {
      mesh.material.transparent = true
      mesh.material.alphaTest = 0.08
      mesh.renderOrder = 10 + z
      fadeList.push(mesh)
    }
    return mesh
  }

  /** 세워둔 조명 그림 + 그 주변의 빛무리 */
  function lamp(x: number, z: number, scale: number): void {
    place(fx.light, x, z, scale, x < 0)
    glowList.push(glowPlane(group, x, z - 0.4, scale * 4, scale * 3, fx.hue, world === 'modern' ? 0.16 : 0.48, true))
  }

  /** 벽/난간 한 칸을 그려 비스듬히 세운다. railing이면 창 없는 벽, low면 낮은 앞난간 */
  function wall(x1: number, z1: number, x2: number, z2: number, railing = false, low = false): void {
    const len = Math.hypot(x2 - x1, z2 - z1)
    const height = low ? -0.64 : 3
    const ctx = low ? drawRail(world, len) : drawWall(world, len, railing)
    const mesh = canvasBillboard(group, ctx, (x1 + x2) / 2, height / (2 * COS_ISO), (z1 + z2) / 2, len + 0.018, Math.abs(height))
    mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1)
  }

  if (isRoom) {
    // 내 방: 창밖 배경 + 벽/난간, 그 위에 가구 배치 (세계관마다 표가 다르다)
    const backdrop = canvasBillboard(group, drawBackdrop(world), 0, -16 * Math.tan(ISO), -16, 72, 52)
    backdrop.material.depthWrite = false
    backdrop.renderOrder = -10
    wall(-half + 3.2, back, half - 3.2, back)
    wall(-half, back + 1.6, -half + 3.2, back, true)
    wall(half - 3.2, back, half, back + 1.6, true)
    wall(-half, front - 1.25, -half + 2, front, false, true)
    wall(-half + 2, front, half - 2, front, false, true)
    wall(half - 2, front, half, front - 1.25, false, true)
    const y = half - 1.52
    const S = back
    const w = front
    if (world === 'cafe') {
      // 카페 전용: 바 카운터 두 장
      const counter = ctx2d(308, 42)
      const cw = 7.4
      counter.fillStyle = '#3b1d2a'
      counter.fillRect(0, 0, 308, 42)
      for (let i = 0; i < 11; i++) {
        counter.fillStyle = i % 2 ? '#864333' : '#793833'
        counter.fillRect(i * 28 + 1, 0, 26, 38)
        counter.fillStyle = '#aa5037'
        counter.fillRect(i * 28 + 1, 1, 2, 36)
      }
      counter.fillStyle = '#d38147'
      counter.fillRect(0, 1, 308, 4)
      counter.fillStyle = '#f9be66'
      counter.fillRect(0, 34, 308, 2)
      canvasBillboard(group, counter, 0, 0.45, S + 0.7, cw, 0.9 * COS_ISO)
      const top = ctx2d(308, 32)
      top.fillStyle = '#c9763f'
      top.fillRect(0, 0, 308, 32)
      for (let i = 0; i < 4; i++) {
        top.fillStyle = '#944933'
        top.fillRect(0, i * 8, 308, 1)
        top.fillStyle = '#e6944f'
        top.fillRect(0, i * 8 + 1, 308, 1)
      }
      top.fillStyle = '#ffd48c'
      top.fillRect(0, 30, 308, 2)
      canvasBillboard(group, top, 0, 0.9, S + 0.39, cw + 0.12, 0.78, true)
      place(['modern', 15], -1.87, S + 0.83, 1.12, false, 0.78)
      place(['fantasy', 15], 2.62, S + 0.81, 0.76, false, 0.78)
    }
    const layoutByWorld: Record<string, [TileRef, number, number, number, boolean?, number?, number?][]> = {
      cafe: [
        [['fantasy', 6], -y, S + 1.88, 2.56, true], [['modern', 2], y, S + 1.88, 2.52, true],
        [10, -1.8, S + 1.57, 0.77], [10, 0, S + 1.57, 0.77], [10, 1.8, S + 1.57, 0.77],
        [['modern', 10], y + 0.05, 0.62, 2.38, true], [['modern', 7], y + 0.23, w - 1.23, 1.81, true],
        [['modern', 9], -y + 0.07, 1.1, 2.12], [['fantasy', 15], -y - 0.05, w - 1.4, 1.24],
      ],
      modern: [
        [4, 0, S + 0.71, 3.23], [2, -3.2, S + 0.58, 2.55], [2, 3.2, S + 0.58, 2.55, true],
        [5, -y, S + 2.04, 3.55], [14, y, S + 1.85, 1.96, true], [10, -y, 0.91, 2.46], [12, y, 0.98, 2.06, true],
        [7, -y + 0.7, w - 0.96, 2.11], [7, y - 0.7, w - 0.96, 2.11, true],
      ],
      fantasy: [
        [2, 0, S + 0.72, 2.94], [6, -3.05, S + 0.86, 2.32, true], [6, 3.05, S + 0.86, 2.32],
        [3, -y, S + 2, 2.68], [11, y, S + 1.95, 2.5, true], [8, -y, 0.9, 2.3], [12, y, 0.94, 1.53, true],
        [15, -y + 0.31, w - 1.22, 1.18], [10, y - 0.2, w - 1.3, 1.14, true],
      ],
      steam: [
        [2, 0, S + 0.97, 3.73], [3, -3.42, S + 0.83, 1.14], [3, 3.42, S + 0.83, 1.14],
        [5, -y, S + 1.86, 2.36], [11, y, S + 1.93, 2.56, true], [8, -y, 0.66, 2.03], [12, y, 0.8, 1.4, true],
        [15, -y + 0.33, w - 1.3, 1.56], [13, y - 0.35, w - 1.25, 1.4, true],
      ],
      cyber: [
        [2, -y, S + 2, 2.49], [5, y, S + 1.94, 1.93, true], [8, 0, S + 1.32, 1.85],
        [11, -y, 0.87, 2.56], [13, y, 0.98, 1.58, true], [15, -y + 0.33, w - 1.3, 1.8], [12, y - 0.18, w - 1.19, 1.54, true],
      ],
      sf: [
        [2, -y, S + 1.92, 2.75], [6, y, S + 1.83, 2.62, true], [7, -3.95, S + 0.65, 1.15], [7, 3.95, S + 0.65, 1.15, true],
        [8, -y, 0.85, 2.47], [11, y, 0.75, 2.02, true], [13, -y + 0.33, w - 1.18, 1.58], [14, y - 0.34, w - 1.26, 1.29, true],
      ],
    }
    for (const args of layoutByWorld[world]) place(...args)
    for (const s of [-1, 1]) {
      const k = { cafe: 0.7, modern: 0.9, fantasy: 0.82, steam: 0.88, cyber: 0.88, sf: 0.92 }[world]!
      lamp(s * (half - 3.8), w - 0.38, k)
      glowPlane(group, s * 3, S + 1.14, 5, 3.45, fx.hue, world === 'modern' ? 0.13 : 0.32, true)
    }
  } else {
    // 팀 작업실: 뒷벽/옆벽/가장자리 장식과 중앙 문장
    drawBackWall(group, world, width, depth)
    const modern = world === 'modern'
    const cafe = world === 'cafe'
    const w = back + 1.6
    place(fx.wall[0], 0, w, modern ? 6.8 : world === 'steam' ? 7.6 : 5.85)
    for (const b of [-1, 1]) {
      const flip = b > 0
      place(fx.wall[1], b * 4.85, w + 0.32, world === 'steam' ? 2.6 : 4.6, flip)
      place(fx.wall[2], b * 8.9, w + 0.88, 5.05, !flip)
      place(fx.wall[3], b * 13.3, w + 1.42, 6.25, flip)
      place(fx.wall[1], b * 17.9, w + 0.9, 5, flip)
      place(fx.side[0], b * 12.3, -6.6, modern ? 7.3 : 4.7, flip)
      place(b < 0 ? fx.side[1] : modern ? 12 : world === 'fantasy' ? 6 : world === 'cyber' ? 11 : world === 'sf' || world === 'steam' ? 13 : ['modern', 14], b * 14, -2.6, 4.1, flip)
      place(fx.side[2], b * 14.65, 3.45, 5, flip)
      place(fx.side[3], b * 15, 9.1, modern ? 7.6 : 4.85, flip)
      place(b < 0 ? fx.edge[1] : fx.edge[2], b * 11.55, 10.6, 3.8, flip)
      place(world === 'fantasy' && flip ? 15 : fx.edge[0], b * 7.6, 11.33, 4.3, flip)
      place(modern ? 13 : fx.edge[1], b * 17.4, 1.2, 3.75, flip)
      lamp(b * 3.55, 10.75, modern ? 1.9 : 1.6)
      lamp(b * 10.95, 0.05, modern ? 1.9 : 1.45)
      lamp(b * 3.35, -8.65, modern ? 1.7 : 1.35)
      if (modern) {
        place(5, b * 7.05, -7.95, 5.6, flip)
        place(7, b * 5.1, -6.75, 3.25, flip)
        place(7, b * 2.45, 1.28, 2.1, flip)
        place(9, b * 17.4, -4.8, 5, flip)
      } else if (world === 'fantasy') {
        place(7, b * 3.06, w + 0.64, 1.55, flip, 2.52)
        place(12, b * 6.88, -7.95, 2.45, flip)
        place(10, b * 2.65, 1.18, 1.36)
      } else if (cafe) {
        place(10, b * 2.77, 1.12, 1.35)
        place(['modern', 7], b * 6.55, -7.66, 3.75, flip)
      } else {
        place(fx.edge[1], b * 7.12, -7.25, 2.87, flip)
        place(fx.edge[0], b * 10.5, -7.63, 3.12, flip)
      }
    }
    glowPlane(group, 0, 0, 10, 9, fx.hue, 0.28, true)
    place(fx.centre, 0, 0.85, modern ? 4.3 : 5.5)
  }

  // 공중에 떠다니는 먼지/불씨 입자
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const count = isRoom ? 18 : 56
  const geo = new THREE.BufferGeometry()
  const pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  geo.setAttribute('position', pos)
  const modern = world === 'modern'
  const dust = new THREE.Points(
    geo,
    new THREE.PointsMaterial({ transparent: true, opacity: modern ? 0.86 : 0.68, depthWrite: false, size: modern ? 4 : 2, color: modern ? '#ffb4d2' : world === 'cyber' ? '#9dfdff' : '#ffeda4', sizeAttenuation: false }),
  )
  dust.frustumCulled = false
  dust.material.addEventListener('dispose', () => geo.dispose())
  group.add(dust)

  return {
    group,
    desk: (x, z) => {
      const w = world === 'modern' || world === 'cafe' ? 3.62 : 3.15
      glowPlane(group, x, z, w * 1.6, 3.1, fx.hue, 0.19, true)
      place(fx.desk, x, z + 1.24, w, x > 0)
    },
    tick: (player, time) => {
      if (still) time = 0
      motion.tick(time)
      for (let i = 0; i < count; i++) {
        const t = (i * 0.791 + time * (0.065 + 0.018 * (i % 4))) % 1
        pos.setXYZ(i, ((i * 0.382) % 1 - 0.5) * width + Math.sin(i + time * 0.7) * 0.92, (modern ? 1 - t : t) * 6, ((i * 0.6197) % 1 - 0.5) * depth)
      }
      pos.needsUpdate = true
      glowList.forEach((g, i) => {
        g.material.opacity = (world === 'modern' ? 0.13 : 0.36) + 0.06 * Math.sin(time * 2 + i)
      })
      // 내 캐릭터 앞을 가리는 가구는 투명하게
      for (const m of fadeList) {
        const dz = m.position.z - player.z
        const blocking = dz > 0 && dz * Math.sin(ISO) < m.scale.y * COS_ISO && Math.abs(m.position.x - player.x) < Math.abs(m.scale.x) * 0.45 + 0.43
        m.material.opacity += ((blocking ? 0.32 : 1) - m.material.opacity) * 0.22
      }
    },
    furniture: (id, x, z, turn, neighbor) => {
      const spec: Record<string, [TileRef, number]> = {
        desk: [fx.desk, 1.78], plant: [['modern', 7], 1.13], shelf: [['fantasy', 6], 1.55],
        lamp: [world === 'sf' ? ['steam', 14] : fx.light, 0.93], chair: [world === 'modern' || world === 'cafe' ? ['steam', 10] : 10, 1.15],
        sofa: [world === 'cyber' ? 11 : ['modern', 10], 1.74],
      }
      const s = spec[id]
      if (!s) return false
      place(s[0], x, z + 0.42, neighbor ? Math.min(1.49, s[1]) : s[1], turn % 2 === 1)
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
