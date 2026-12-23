/*
 * 섬 날씨의 그림 층(2D 픽셀아트)과, 그것을 켜고 끄는 엔진. 시안(make_ref.py)에 맞춰 다시 썼다.
 *
 * 자리 잡기
 *  - 날씨 층은 .atlas 안에 들어가 지도와 똑같이 움직이고 커진다. 그래서 좌표는 NAT 고정값이면 되고
 *    매 프레임 transform을 읽을 필요가 없다. 캔버스 1버퍼px = 지도 픽셀아트 1텍셀(화면 2px)로 맞춰
 *    (image-rendering: pixelated) 효과가 지도보다 크게 뭉치지 않는다. 캐릭터 위, 버튼 아래에 그린다.
 *
 * 네 겹 (뒤에서 앞으로)
 *  1) dark  (mix-blend-mode: multiply) 어둡게 하는 층. 불빛 둘레는 흰색으로 비워 둬 원래 그림이 드러난다.
 *  2) glow  (mix-blend-mode: screen)   창문·등불·포털 자리에 호박/민트/금 빛 번짐과, 빛나는 픽셀을 살린다.
 *  1·2는 '날씨가 바뀔 때만' 다시 그리고, 평소에는 투명도(=어두운 정도)만 바꾼다. 가운데가 흰 네모로
 *  뜨지 않도록 솔직한 사각형을 덧그리지 않고, 단계적(점무늬)으로 끊기는 번짐만 쓴다. 포털 가운데는 비운다.
 *  3) part  (일반)   비·눈·꽃잎·낙엽·안개처럼 불투명한 입자.
 *  4) add   (screen) 반딧불·수면 반짝임·무지개·번개처럼 더해서 밝아지는 것.
 *
 * 어두운 정도(0~1)는 getWeatherDarkness로 내보내, 나중에 섬 바다·불빛 층(campusSea)이 main에 들어오면
 * 그쪽 불빛도 이 값으로 밝아질 수 있다. 어둡게 하는 세기: 반딧불 > 뇌우 > 비, 돌풍은 구름 그림자가
 * 지날 때만, 안개는 불빛이 묻히지 않을 만큼만.
 *
 * 켜고 끄기는 config.ts의 '시각 기준' 일정을 따른다. 어떤 섬 화면에도 attach()로 붙일 수 있다.
 * 성능·안전: 입자 수는 버퍼가 기기와 무관하게 고정이라 휴대폰도 PC와 같다. 탭이 숨겨지면 rAF가 멈춘다.
 * 모션 감소면 입자를 크게 줄이고 번개를 끈다. 평소에도 번쩍임은 1초 3번을 넘지 않는다.
 */
import { ensure, sampleAt, WEATHER_IDS, type Segment, type WeatherId, type WeatherTiming, TIMING } from './config'
import { setAmbience, stopWeatherSound, thunder, WEATHER_ONESHOT } from '../audio/weatherSound'
import {
  BH, BW, EMIT_BOXES, GRASS_RECTS, LIGHT_RGB, LIGHTS, NAT_H, NAT_W,
  PORTAL_ELLIPSES, RAINBOW, RING_ELLIPSES, WATER_LIGHTS, WATER_POINTS,
} from './lights'
import { WARM } from './warmMask'

/** 지금 날씨의 어두운 정도 0~1 */
let weatherDarkness = 0
export const getWeatherDarkness = (): number => weatherDarkness

/** 주소의 ?weather= (확인·비교용, UI에는 드러내지 않는다) */
const override = (): WeatherId | 'off' | null => {
  if (typeof location === 'undefined') return null
  const v = new URLSearchParams(location.search).get('weather')
  if (!v) return null
  if (v === 'off') return 'off'
  return (WEATHER_IDS as string[]).includes(v) ? (v as WeatherId) : null
}

const TAU = Math.PI * 2
const rnd = Math.random
const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n)
const N2BX = BW / NAT_W
const N2BY = BH / NAT_H
// 어두운 층·빛 번짐 캔버스는 지도보다 좌우로 조금 넓게(여백 MX만큼) 만든다. 지도 폭이 화면
// 폭과 똑같이 맞춰지는 탓에, 캔버스 끝에서 곱하기 합성이 옅어지는 1~2px 가장자리가 화면 끝에
// 걸려 좌우에 밝은 세로띠로 남았다. 여백을 어두운 색으로 채워 그 약한 끝을 화면 밖으로 민다.
// (세로는 지도가 화면 위아래로 넘쳐 잘리므로 여백이 필요 없다. 입자 층은 지도 폭 그대로 둔다.)
const MX = 24
const BWX = BW + MX * 2

/** 날씨별 색조와 어두운 정도 (시안 기준) */
interface Look { tint: [number, number, number]; power: number; dark: number; glow: number }
const LOOK: Partial<Record<WeatherId, Look>> = {
  rain: { tint: [0.70, 0.77, 0.88], power: 0.62, dark: 0.42, glow: 0.5 },
  storm: { tint: [0.38, 0.45, 0.62], power: 0.92, dark: 0.82, glow: 0.85 },
  firefly: { tint: [0.30, 0.37, 0.60], power: 1.0, dark: 0.86, glow: 1.0 },
  gale: { tint: [0.58, 0.64, 0.78], power: 0.7, dark: 0.3, glow: 0.42 },
  fog: { tint: [0.9, 0.93, 0.97], power: 0.5, dark: 0, glow: 0.4 },
}

/** 4×4 Bayer (점무늬 디더). 0~1 */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)
const bayer = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)]
/** 0~1 값을 n단계로 끊고 경계만 점무늬로 섞는다 */
const stepDither = (f: number, x: number, y: number, n = 5, d = 0.7) => {
  const q = Math.floor(f * n + 0.5 + (bayer(x, y) - 0.5) * d) / n
  return q < 0 ? 0 : q > 1 ? 1 : q
}

interface Drop { x: number; y: number; len: number; spd: number; near: number; lit: number }
interface Flake { x: number; y: number; r: number; spd: number; ph: number; sway: number }
interface Sprite { x: number; y: number; vx: number; vy: number; v: number; vt: number; flip: boolean; sp: number; phase: number }
interface Wind { x: number; y: number; vx: number; len: number; ph: number; curl: number }
interface Fly { x: number; y: number; ph: number; blink: number; dph: number; dr: number; br: number }

export interface Weather { attach(parent: HTMLElement): void; detach(): void }

// ── 작은 픽셀 그림 (make_ref.py와 같은 모양·색) ──
const PETAL_ART: string[][] = [
  ['.12.', '1233', '2334', '.34.'], ['.123.', '23334', '..44.'], ['12..', '2331', '.344', '..4.'], ['.233', '1334'],
  ['.1', '23', '34', '.4'], ['12', '34'],
]
const PETAL_L_ART: string[][] = [
  ['..112..', '.12223.', '1222333', '2223334', '.23344.', '..34...'],
  ['.1122...', '12222333', '.2233334', '...3444.'], ['11...', '1222.', '.2233', '.2333', '..334', '...4.'],
]
const LEAF_ART: string[][] = [
  ['...12.', '.1232.', '12323.', '.2334.', '4.33..', '4.....'], ['..11..', '.1232.', '123321', '.3443.', '..44..'],
  ['.12...', '1232..', '.23321', '..3343', '...44.'], ['1223..', '.23344', '...4..'],
]
const LEAF_L_ART: string[][] = [
  ['.....12.', '..11232.', '.1223232', '12232332', '.2323334', '..33344.', '.43.....', '4.......'],
  ['...11...', '..1221..', '11232211', '12333221', '.234432.', '..2442..', '...44...', '...4....'],
  ['.112....', '12232...', '12332321', '.2334332', '..344433', '.....44.'],
]
const PINK: Record<string, string> = { '1': '#fff0f2', '2': '#ffccdf', '3': '#faa8c9', '4': '#d673a1' }
const RUST: Record<string, string>[] = [
  { '1': '#ffd16b', '2': '#f29938', '3': '#cc6626', '4': '#733821' },
  { '1': '#fa9e5c', '2': '#db5c33', '3': '#a83829', '4': '#612424' },
  { '1': '#fae685', '2': '#dbb847', '3': '#a88533', '4': '#664d24' },
]

export const createWeather = (timing: WeatherTiming = TIMING): Weather => {
  const layer = document.createElement('div')
  layer.className = 'weather-layer'
  // 지도(.atlas) 밖까지 화면 전체를 덮는 어두운 바탕. .isles 바탕색(바다)에 곱해져,
  // PC 좌우 가장자리·휴대폰 안내창 밑처럼 지도가 닿지 않는 데도 어두워진다. 지도 자체는
  // .atlas가 이 위에 그려지므로 두 번 어두워지지 않는다 (아래 깔린 바탕만 물든다).
  const floor = document.createElement('div')
  floor.className = 'wx-floor'
  // 지도 그림(atlas.webp)은 좌우 끝 ~15px가 반투명(페더)이라, 그 자리엔 뒤의 바다 바탕색이
  // 비친다. 어두운 층은 불투명이라 그 틈을 제 색(tint)으로 덮어 좌우에 밝은 세로띠가 생겼다.
  // .atlas 맨 아래에 바탕색과 똑같은 불투명 판을 깔아, 그 틈에서도 어두운 층이 '곱할 바탕'을
  // 갖게 한다. 맑을 땐 어두운 층이 꺼져 있어 지금과 똑같이 바탕색이 비친다(회귀 없음).
  const atlasBg = document.createElement('div')
  atlasBg.className = 'wx-atlas-bg'
  const mk = (cls: string, wide = false): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const c = document.createElement('canvas')
    c.className = cls
    c.width = wide ? BWX : BW
    c.height = BH
    if (wide) {
      // 지도 폭(=버퍼 BW)을 기준으로 좌우로 MX만큼 넓히고, 그만큼 왼쪽으로 당겨 가운데를 맞춘다
      c.style.width = `${(BWX / BW) * 100}%`
      c.style.left = `${(-MX / BW) * 100}%`
      c.style.right = 'auto'
    }
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    layer.appendChild(c)
    return [c, ctx]
  }
  const [darkC, darkG] = mk('wx wx-dark', true)
  const [glowC, glowG] = mk('wx wx-glow', true)
  const [, partG] = mk('wx wx-part')
  const [, addG] = mk('wx wx-add')

  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const DENSITY = reduced ? 0.3 : 1
  const fixed = override()

  const segs: Segment[] = []
  let t0 = -1
  let raf = 0
  let lastT = 0

  // 입자 풀 (종류가 바뀌면 다시 뿌린다)
  let poolType: WeatherId | '' = ''
  let drops: Drop[] = []
  let flakes: Flake[] = []
  let petals: Sprite[] = []
  let leaves: Sprite[] = []
  let winds: Wind[] = []
  let flies: Fly[] = []
  const ripplePh = WATER_POINTS.map(() => rnd())
  // 안개: 가로로 긴 잡음 무늬 두 장을 미리 구워 서로 다른 속도로 흘린다 (네모 덩어리가 안 생기게)
  let fogLayers: HTMLCanvasElement[] = []
  const fogScroll = [0, 0]

  // 어두운 날씨의 dark/glow 정적 이미지 + 불빛 세기 맵 (런타임 빗줄기 물들임용)
  interface Relight { cov: Float32Array; di: ImageData; gi: ImageData }
  const relightCache = new Map<WeatherId, Relight>()
  /** 지금 dark/glow 캔버스에 그려져 있는 날씨 */
  let shown: WeatherId | '' = ''

  let lastAmbAt = 0
  let nextShotAt = 0
  let flashUntil = 0
  let flashPeak = 0
  let nextFlashAt = 0
  const flashTimers: ReturnType<typeof setTimeout>[] = []

  const count = (n: number) => Math.max(1, Math.round(n * DENSITY))

  // ── 어두운 층(dark)·빛 번짐(glow) 정적 이미지 만들기 ──
  const buildRelight = (id: WeatherId): Relight => {
    const hit = relightCache.get(id)
    if (hit) { darkG.putImageData(hit.di, 0, 0); glowG.putImageData(hit.gi, 0, 0); return hit }
    const look = LOOK[id]!
    // 캔버스는 지도보다 좌우로 MX 넓다(BWX). 모든 x좌표를 MX만큼 오른쪽으로 옮겨 굽는다.
    const cov = new Float32Array(BWX * BH)
    const gr = new Float32Array(BWX * BH)
    const gg = new Float32Array(BWX * BH)
    const gb = new Float32Array(BWX * BH)
    // 불빛마다 자기 둘레 상자만 돌며 세기(falloff)를 더한다
    for (const L of LIGHTS) {
      const cx = L.x * N2BX + MX, cy = L.y * N2BY
      const rb = L.r * N2BX
      const rc = LIGHT_RGB[L.col]
      const x0 = Math.max(0, Math.floor(cx - rb)), x1 = Math.min(BWX - 1, Math.ceil(cx + rb))
      const y0 = Math.max(0, Math.floor(cy - rb * 1.25)), y1 = Math.min(BH - 1, Math.ceil(cy + rb * 1.3))
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = (x - cx) / rb
          const dy = (y - cy - rb * 0.1) / (rb * 0.86) // 살짝 아래로 고인 타원
          const d = Math.hypot(dx, dy)
          if (d >= 1) continue
          const f = Math.pow(1 - d, 1.4) * L.s
          const i = y * BWX + x
          cov[i] += f
          gr[i] += rc[0] * f; gg[i] += rc[1] * f; gb[i] += rc[2] * f
        }
      }
    }
    // 빛나는 픽셀 상자: 상자 전체가 아니라 그 안에서 '실제로 빛나는 픽셀(warm)'만 밝힌다.
    // (상자 전체를 올리면 어두운 날씨에 간판·창 둘레가 밝은 네모로 뜬다 — 시안 warm 조건과 동일)
    const emit = (x0: number, y0: number, x1: number, y1: number, rc: [number, number, number], str: number) => {
      const bx0 = Math.max(0, Math.round(x0 * N2BX)), bx1 = Math.min(BW - 1, Math.round(x1 * N2BX))
      const by0 = Math.max(0, Math.round(y0 * N2BY)), by1 = Math.min(BH - 1, Math.round(y1 * N2BY))
      for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
        if (!WARM[y * BW + x]) continue // warm 마스크는 지도 폭(BW) 기준
        const i = y * BWX + (x + MX)
        cov[i] = Math.max(cov[i], str)
        gr[i] += rc[0] * str * 0.5; gg[i] += rc[1] * str * 0.5; gb[i] += rc[2] * str * 0.5
      }
    }
    for (const b of EMIT_BOXES) emit(b[0], b[1], b[2], b[3], LIGHT_RGB.amber, 1)
    // 포털·고리: 호박 대신 민트/금, 가운데는 비운다(소용돌이가 보이게 glow만 옅게)
    const ellipse = (e: { cx: number; cy: number; rx: number; ry: number }, rc: [number, number, number], str: number, hollow: boolean) => {
      const cx = e.cx * N2BX + MX, cy = e.cy * N2BY, rx = e.rx * N2BX, ry = e.ry * N2BY
      for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(BH - 1, Math.ceil(cy + ry)); y++)
        for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(BWX - 1, Math.ceil(cx + rx)); x++) {
          const d = Math.hypot((x - cx) / rx, (y - cy) / ry)
          if (d >= 1) continue
          const i = y * BWX + x
          cov[i] = Math.max(cov[i], str) // 포털은 안 어두워진다 (소용돌이 보존)
          const g = hollow ? str * 0.28 * d : str * 0.5 // 가운데는 옅게, 가장자리는 진하게
          gr[i] += rc[0] * g; gg[i] += rc[1] * g; gb[i] += rc[2] * g
        }
    }
    for (let p = 0; p < PORTAL_ELLIPSES.length; p++)
      ellipse(PORTAL_ELLIPSES[p], p === 0 ? LIGHT_RGB.mint : LIGHT_RGB.gold, 1, true)
    for (let p = 0; p < RING_ELLIPSES.length; p++)
      ellipse(RING_ELLIPSES[p], p === 0 ? LIGHT_RGB.mint : LIGHT_RGB.gold, 0.85, false)

    // ImageData로 굽는다 (dark=곱하기, glow=더하기). 폭은 BWX(지도보다 좌우로 넓다).
    const di = darkG.createImageData(BWX, BH)
    const gi = glowG.createImageData(BWX, BH)
    const [tr, tg, tb] = look.tint
    const noDark = look.dark <= 0.001
    for (let y = 0; y < BH; y++) for (let x = 0; x < BWX; x++) {
      const i = y * BWX + x
      const c = stepDither(clamp01(cov[i]), x, y, 5, 0.7)
      // dark: 둘레는 tint로 곱해 어둡게, 불빛 자리는 흰색(=그대로)
      const o = i * 4
      if (noDark) { di.data[o] = di.data[o + 1] = di.data[o + 2] = 255 } else {
        di.data[o] = (tr + (1 - tr) * c) * 255
        di.data[o + 1] = (tg + (1 - tg) * c) * 255
        di.data[o + 2] = (tb + (1 - tb) * c) * 255
      }
      di.data[o + 3] = 255
      // glow: 그 자리의 대표 빛색을 '세기(cov)에 비례'해 은은히 더한다. 검정=변화 없음.
      // 가운데가 흰 네모로 뜨지 않도록, 흰색이 아니라 색조를 유지하고 단계적(점무늬)으로만 올린다.
      const mx = Math.max(gr[i], gg[i], gb[i])
      const amt = stepDither(clamp01(cov[i]), x, y, 4, 0.8) * 0.5
      if (mx > 1e-4 && amt > 0) {
        gi.data[o] = clamp01((gr[i] / mx) * amt) * 255
        gi.data[o + 1] = clamp01((gg[i] / mx) * amt) * 255
        gi.data[o + 2] = clamp01((gb[i] / mx) * amt) * 255
      }
      gi.data[o + 3] = 255
    }
    darkG.putImageData(di, 0, 0)
    glowG.putImageData(gi, 0, 0)
    const built: Relight = { cov, di, gi }
    relightCache.set(id, built)
    while (relightCache.size > 3) relightCache.delete(relightCache.keys().next().value as WeatherId)
    return built
  }

  const covAt = (bx: number, by: number, rl: Relight | null) => {
    if (!rl) return 0
    const x = bx | 0, y = by | 0
    if (x < 0 || y < 0 || x >= BW || y >= BH) return 0
    return rl.cov[y * BWX + (x + MX)] // cov는 지도보다 넓은 BWX 기준, x를 MX만큼 민다
  }

  // ── 입자 뿌리기 ──
  const spawn = (id: WeatherId) => {
    if (id === 'rain' || id === 'storm') {
      const st = id === 'storm'
      drops = Array.from({ length: count(st ? 900 : 340) }, () => ({
        x: rnd() * BW, y: rnd() * BH,
        len: (st ? 9 : 4) + rnd() * (st ? 11 : 4),
        spd: (st ? 320 : 190) + rnd() * 90,
        near: rnd() < (st ? 0.6 : 0.45) ? 1 : 0, lit: 0,
      }))
    } else if (id === 'snow') {
      flakes = Array.from({ length: count(240) }, () => {
        const b = rnd(); return { x: rnd() * BW, y: rnd() * BH, r: b < 0.33 ? 1 : b < 0.78 ? 2 : 3, spd: 7 + rnd() * 15, ph: rnd() * TAU, sway: 0.6 + rnd() * 1.6 }
      })
    } else if (id === 'petals') {
      petals = Array.from({ length: count(150) }, () => mkPetal(true))
      winds = Array.from({ length: count(9) }, () => ({ x: rnd() * BW, y: 10 + rnd() * (BH - 20), vx: 10 + rnd() * 10, len: 40 + rnd() * 50, ph: rnd() * 6, curl: 0 }))
    } else if (id === 'gale') {
      leaves = Array.from({ length: count(118) }, () => mkLeaf())
      winds = Array.from({ length: count(26) }, () => ({ x: rnd() * BW, y: 10 + rnd() * (BH - 20), vx: 55 + rnd() * 55, len: 20 + rnd() * 26, ph: rnd() * 6, curl: rnd() < 0.55 ? 1 : 0 }))
    } else if (id === 'fog') {
      buildFog()
    } else if (id === 'firefly') {
      flies = Array.from({ length: Math.max(18, count(56)) }, () => {
        const g = GRASS_RECTS[Math.floor(rnd() * GRASS_RECTS.length)]
        return { x: (g[0] + rnd() * (g[2] - g[0])) * N2BX, y: (g[1] + rnd() * (g[3] - g[1])) * N2BY, ph: rnd() * TAU, blink: 0.5 + rnd() * 1.0, dph: rnd() * TAU, dr: (6 + rnd() * 10) * N2BX, br: [0.55, 0.8, 1, 1, 1][Math.floor(rnd() * 5)] }
      })
    }
    poolType = id
  }
  const mkPetal = (anywhere: boolean): Sprite => {
    const r = rnd()
    const vt = r < 0.25 ? 6 + Math.floor(rnd() * 3) : r < 0.45 ? 4 + Math.floor(rnd() * 2) : Math.floor(rnd() * 4)
    let x = rnd() * BW, y = rnd() * BH
    if (!anywhere || rnd() < 0.22) { const t = rnd(); x = (150 + t * 120) * N2BX + (rnd() - 0.5) * 40; y = (120 + t * 160) * N2BY + (rnd() - 0.5) * 40 } // 벚나무에서
    return { x, y, vx: 12 + rnd() * 16, vy: 9 + rnd() * 9, v: vt, vt, flip: rnd() < 0.5, sp: 1 + rnd() * 2, phase: rnd() * TAU }
  }
  const mkLeaf = (): Sprite => {
    const r = rnd()
    const shape = r < 0.3 ? 7 + Math.floor(rnd() * 3) : Math.floor(rnd() * 4)
    return { x: rnd() * BW, y: rnd() * BH, vx: 48 + rnd() * 60, vy: -4 + rnd() * 10, v: shape, vt: Math.floor(rnd() * 3), flip: rnd() < 0.5, sp: 2 + rnd() * 3, phase: rnd() * TAU }
  }

  // ── 그리기 도구 ──
  const px = (g: CanvasRenderingContext2D, x: number, y: number, w = 1, h = 1) => g.fillRect(x | 0, y | 0, w, h)
  const petalArt = (v: number) => (v >= 6 ? PETAL_L_ART[v - 6] : PETAL_ART[v])
  const leafArt = (v: number) => (v >= 7 ? LEAF_L_ART[v - 7] : LEAF_ART[v])
  const drawSprite = (g: CanvasRenderingContext2D, art: string[], pal: Record<string, string>, x: number, y: number, flip: boolean, alpha: number) => {
    g.globalAlpha = alpha
    for (let j = 0; j < art.length; j++) {
      const row = art[j]
      for (let i = 0; i < row.length; i++) {
        const ch = flip ? row[row.length - 1 - i] : row[i]
        if (ch === '.') continue
        g.fillStyle = pal[ch]
        px(g, x + i, y + j)
      }
    }
    g.globalAlpha = 1
  }

  // ── 날씨별 입자 ──
  const drawRain = (dt: number, k: number, now: number, storm: boolean, rl: Relight | null) => {
    const g = partG
    const slope = storm ? 0.42 : 0.6
    const active = Math.round(drops.length * k)
    for (let i = 0; i < active; i++) {
      const d = drops[i]
      d.y += d.spd * dt; d.x += d.spd * slope * dt
      if (d.y > BH) { d.y = -d.len; d.x = rnd() * BW; d.lit = covAt(d.x, d.y, rl) }
      if (d.x > BW) d.x -= BW
      let r = d.near ? (storm ? 205 : 180) : 150, gg = d.near ? (storm ? 220 : 200) : 170, b = d.near ? 250 : 205
      const a = d.near ? (storm ? 0.85 : 0.72) : 0.42
      if (d.lit > 0.12) { const m = Math.min(0.6, d.lit * 0.55); r = r + (255 - r) * m; gg = gg - gg * m * 0.2; b = b - b * m * 0.5 } // 등불빛에 물든다
      g.strokeStyle = `rgba(${r | 0},${gg | 0},${b | 0},${a})`
      g.lineWidth = d.near && storm ? 2 : 1
      g.beginPath(); g.moveTo((d.x | 0) + 0.5, d.y | 0); g.lineTo((d.x - d.len * slope) + 0.5, d.y - d.len); g.stroke()
    }
    drawRipples(now, k, storm)
    drawSplash(now, k, storm)
  }
  const drawRipples = (now: number, k: number, storm: boolean) => {
    const g = partG
    g.strokeStyle = storm ? 'rgba(190,205,235,0.5)' : 'rgba(168,190,224,0.42)'
    g.lineWidth = 1
    for (let i = 0; i < WATER_POINTS.length; i++) {
      const bx = WATER_POINTS[i].x * N2BX, by = WATER_POINTS[i].y * N2BY
      const layers = storm ? 2 : 1
      for (let r = 0; r <= layers; r++) {
        const p = (now / 1600 + ripplePh[i] + r * 0.45) % 1
        const rad = p * 5 + 1
        g.globalAlpha = (1 - p) * 0.5 * k
        g.beginPath(); g.ellipse(bx | 0, by | 0, rad, rad * 0.5, 0, 0, TAU); g.stroke()
      }
    }
    g.globalAlpha = 1
  }
  const drawSplash = (now: number, k: number, storm: boolean) => {
    const g = partG
    g.fillStyle = storm ? 'rgba(200,215,245,0.55)' : 'rgba(190,205,235,0.45)'
    const n = storm ? 26 : 16
    for (let i = 0; i < n; i++) {
      const s = (now / 220 + i * 7.3)
      const x = ((i * 97 + Math.floor(s) * 53) % BW), y = (i * 61 + Math.floor(s) * 29) % BH
      g.globalAlpha = (0.4 + 0.6 * (s % 1)) * k
      px(g, x, y - 1); px(g, x - 1, y); px(g, x + 1, y)
    }
    g.globalAlpha = 1
  }

  const drawSnow = (dt: number, k: number, now: number) => {
    const g = partG
    const active = Math.round(flakes.length * k)
    for (let i = 0; i < active; i++) {
      const p = flakes[i]
      p.y += p.spd * dt
      const sx = Math.sin(now * 0.0013 + p.ph) * p.sway
      if (p.y > BH) { p.y = -p.r; p.x = rnd() * BW }
      g.fillStyle = p.r >= 3 ? 'rgba(255,255,255,0.96)' : p.r === 2 ? 'rgba(244,250,255,0.9)' : 'rgba(224,238,252,0.72)'
      px(g, p.x + sx, p.y, p.r, p.r)
    }
    // 차고 옅은 기운 (add 층에 아주 옅게)
    addG.fillStyle = 'rgba(150,185,225,0.05)'; addG.fillRect(0, 0, BW, BH * 0.4)
  }

  const drawPetals = (dt: number, k: number, now: number) => {
    const g = partG
    g.strokeStyle = 'rgba(255,244,246,0.2)'; g.lineWidth = 1
    for (const wnd of winds) { // 바람결
      wnd.x += wnd.vx * dt; if (wnd.x > BW + wnd.len) wnd.x = -wnd.len
      g.beginPath()
      for (let s = 0; s < wnd.len; s += 2) { const X = wnd.x + s, Y = wnd.y + 3 * Math.sin(s / 14 + wnd.ph) + s * 0.18; s === 0 ? g.moveTo(X, Y) : g.lineTo(X, Y) }
      g.globalAlpha = 0.5 * k; g.stroke()
    }
    g.globalAlpha = 1
    const active = Math.round(petals.length * k)
    for (let i = 0; i < active; i++) {
      const p = petals[i]
      p.phase += p.sp * dt
      p.x += (p.vx + Math.sin(now * 0.001 + p.phase) * 7) * dt
      p.y += p.vy * dt
      if (p.y > BH || p.x > BW) { Object.assign(p, mkPetal(false), { x: rnd() < 0.5 ? rnd() * BW : -4, y: rnd() < 0.5 ? -4 : rnd() * BH * 0.4 }) }
      // 돌아가는 느낌: 위상에 따라 작은 변형과 뒤집기
      const flip = (Math.sin(p.phase) > 0) !== p.flip
      drawSprite(g, petalArt(p.v), PINK, p.x, p.y, flip, 0.95)
    }
  }

  const drawGale = (dt: number, k: number, now: number): number => {
    const g = partG
    // 구름 그림자: 큰 부드러운 어두운 타원이 섬 위를 지난다
    const sweep = (now * 0.00004) % 1.6 - 0.3
    const shAlpha = Math.max(0, Math.sin((sweep + 0.3) / 1.3 * Math.PI)) * 0.22 * k
    const scx = sweep * BW * 1.4
    g.save()
    g.globalAlpha = shAlpha
    g.fillStyle = '#2b3043'
    for (let j = -1; j <= 1; j++) { g.beginPath(); g.ellipse(scx + j * 120, BH * 0.4, BW * 0.5, BH * 0.4, 0, 0, TAU); g.fill() }
    g.restore()
    // 바람 줄기 (끝이 말린다)
    const gust = 1 + Math.sin(now * 0.0012) * 0.45
    g.strokeStyle = 'rgba(225,231,240,0.3)'; g.lineWidth = 1
    for (const wnd of winds) {
      wnd.x += wnd.vx * gust * dt; wnd.y += Math.sin(now * 0.002 + wnd.ph) * 4 * dt
      if (wnd.x > BW + wnd.len) { wnd.x = -wnd.len; wnd.y = rnd() * BH }
      g.globalAlpha = 0.5 * k
      g.beginPath()
      for (let s = 0; s < wnd.len; s++) { const X = wnd.x + s, Y = wnd.y + 2.2 * Math.sin(s / 9); s === 0 ? g.moveTo(X, Y) : g.lineTo(X, Y) }
      if (wnd.curl) for (let a = -1.4; a < 3.1; a += 0.3) { const rad = 4 - 1.6 * (a + 1.4) / 4.5; g.lineTo(wnd.x + wnd.len + rad * Math.cos(a), wnd.y + 4 + rad * Math.sin(a)) }
      g.stroke()
    }
    g.globalAlpha = 1
    const active = Math.round(leaves.length * k)
    for (let i = 0; i < active; i++) {
      const p = leaves[i]
      p.phase += p.sp * dt
      p.x += p.vx * gust * dt
      p.y += (p.vy + Math.sin(now * 0.002 + p.phase) * 9) * dt
      if (p.x > BW + 6) { p.x = -6; p.y = rnd() * BH }
      if (p.y > BH) p.y = -4
      const flip = (Math.sin(p.phase) > 0) !== p.flip
      drawSprite(g, leafArt(p.v), RUST[p.vt], p.x, p.y, flip, 0.97)
    }
    return shAlpha / 0.22 * 0.3 // 그림자 세기만큼 어두워짐
  }

  // 가로로 늘인 값잡음 (x축으로 이음새 없이 반복). 0~1
  const makeNoise = (cellW: number, cellH: number, seed: number) => {
    const nx = Math.max(2, Math.round(BW / cellW))
    const ny = Math.max(2, Math.round(BH / cellH))
    const grid = new Float32Array(nx * (ny + 1))
    let s = seed >>> 0
    const rr = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff }
    for (let j = 0; j <= ny; j++) for (let i = 0; i < nx; i++) grid[j * nx + i] = rr()
    const sm = (t: number) => t * t * (3 - 2 * t)
    return (x: number, y: number) => {
      const gx = (x / BW) * nx, gy = (y / BH) * ny
      const ix = Math.floor(gx), iy = Math.floor(gy)
      const tx = sm(gx - ix), ty = sm(gy - iy)
      const i0 = ((ix % nx) + nx) % nx, i1 = (i0 + 1) % nx
      const j0 = Math.min(ny, iy), j1 = Math.min(ny, iy + 1)
      const a = grid[j0 * nx + i0], b = grid[j0 * nx + i1], c = grid[j1 * nx + i0], d = grid[j1 * nx + i1]
      return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty
    }
  }
  // 안개 무늬 두 장을 미리 굽는다 (시안 fog(): 가로 잡음 → 5단계 점무늬, 두 결). 한 번만.
  const buildFog = () => {
    if (fogLayers.length) return
    const specs = [
      { cw: 58, ch: 13, cw2: 24, ch2: 6, th: 0.12, al: 0.42, seed: 21 },
      { cw: 34, ch: 8, cw2: 15, ch2: 4, th: 0.30, al: 0.34, seed: 1337 },
    ]
    for (const sp of specs) {
      const cv = document.createElement('canvas'); cv.width = BW; cv.height = BH
      const g = cv.getContext('2d')!
      const im = g.createImageData(BW, BH)
      const n1 = makeNoise(sp.cw, sp.ch, sp.seed)
      const n2 = makeNoise(sp.cw2, sp.ch2, sp.seed ^ 0x9e3779b9)
      for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
        const n = n1(x, y) * 0.68 + n2(x, y) * 0.32
        // 바다(아래)는 짙게, 섬(위 띠)은 옅게 — 세로 농도만 두면 가로로 흘러도 결이 유지된다
        const sea = 0.34 + 0.66 * clamp01((y / BH - 0.26) / 0.52)
        const d = clamp01((n - sp.th) / 0.6 * 1.25) * sea
        const q = stepDither(d, x, y, 5, 0.85)
        const o = (y * BW + x) * 4
        im.data[o] = 223; im.data[o + 1] = 230; im.data[o + 2] = 237
        im.data[o + 3] = clamp01(q * sp.al * 1.5) * 255
      }
      g.putImageData(im, 0, 0)
      fogLayers.push(cv)
    }
  }
  const drawFog = (dt: number, k: number) => {
    buildFog()
    const g = partG
    const speed = [7, -11] // 버퍼px/초, 서로 다른 속도·방향
    for (let li = 0; li < fogLayers.length; li++) {
      fogScroll[li] += speed[li] * dt
      // 정수 픽셀 위치에만 그린다. 소수점 위치로 그리면 이어 붙는 자리에서 한 열이 겹치거나
      // 비어 보이는 세로줄이 생긴다. 무늬 자체는 좌우 끝이 이어지게 구웠으므로(주기 BW) 틈이 없다.
      let off = Math.round(fogScroll[li]) % BW; if (off < 0) off += BW
      g.globalAlpha = k
      g.drawImage(fogLayers[li], off - BW, 0)
      g.drawImage(fogLayers[li], off, 0)
    }
    g.globalAlpha = 1
  }

  const drawSun = (k: number, now: number) => {
    const g = addG
    // 따뜻한 빛줄기 (사선, 더하기)
    for (let i = 0; i < 6; i++) {
      const cx = ((i / 6) * BW + ((now * 0.004) % (BW / 6))) % BW
      const wd = (i % 2 ? 7 : 13)
      for (let s = -1; s < BH + 1; s += 2) {
        const x = cx + s * 0.28
        const a = Math.max(0, 1 - Math.abs(s - BH * 0.5) / (BH * 0.9)) * 0.1 * k
        g.fillStyle = `rgba(255,232,150,${a})`
        px(g, x, s, wd, 2)
      }
    }
    // 무지개 (두 섬 사이, 더하기라 건물 위에선 옅고 바다 위에선 또렷)
    const bow: [number, number, number][] = [[250, 90, 90], [255, 170, 80], [255, 236, 100], [120, 230, 120], [90, 190, 255], [170, 130, 255]]
    const cx = RAINBOW.cx * N2BX, cy = RAINBOW.cy * N2BY, rr = RAINBOW.r * N2BX
    g.lineWidth = 2
    for (let bi = 0; bi < bow.length; bi++) {
      const [r, gg, b] = bow[bi]
      g.strokeStyle = `rgba(${r},${gg},${b},${0.3 * k})`
      g.beginPath(); g.ellipse(cx | 0, cy | 0, rr - bi * 2.5, rr - bi * 2.5, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke()
    }
    // 수면 십자 반짝임
    for (let i = 0; i < WATER_POINTS.length; i++) {
      const bx = WATER_POINTS[i].x * N2BX, by = WATER_POINTS[i].y * N2BY
      const tw = Math.sin(now * 0.004 + i * 1.7)
      if (tw > 0.5) {
        const a = ((tw - 0.5) / 0.5) * k
        g.fillStyle = `rgba(255,250,220,${a})`
        const sz = 1 + (i % 2)
        for (let d = -sz; d <= sz; d++) { px(g, bx + d, by); px(g, bx, by + d) }
      }
    }
  }

  const drawFirefly = (k: number, now: number) => {
    const g = addG
    for (const f of flies) {
      const bx = f.x + Math.cos(now * 0.0006 + f.dph) * f.dr
      const by = f.y + Math.sin(now * 0.0009 + f.dph) * f.dr * 0.6
      const blink = (0.25 + 0.75 * Math.max(0, Math.sin(now * 0.001 * f.blink + f.ph))) ** 1.6
      const a = Math.min(1, blink * k * f.br)
      if (a < 0.03) continue
      // 연두색 단계 번짐 (가운데 흰 네모가 아니라 점점 옅어짐)
      g.fillStyle = `rgba(225,255,185,${a})`; px(g, bx, by)
      g.fillStyle = `rgba(170,245,120,${a * 0.7})`; px(g, bx - 1, by); px(g, bx + 1, by); px(g, bx, by - 1); px(g, bx, by + 1)
      g.fillStyle = `rgba(130,225,95,${a * 0.34})`; px(g, bx - 2, by); px(g, bx + 2, by); px(g, bx, by - 2); px(g, bx, by + 2); px(g, bx - 1, by - 1); px(g, bx + 1, by + 1); px(g, bx + 1, by - 1); px(g, bx - 1, by + 1)
    }
  }

  // 다리·물가 등불 반사 (add 층, 호박색 흔들림)
  const drawWaterLights = (k: number, now: number) => {
    const g = addG
    for (let i = 0; i < WATER_LIGHTS.length; i++) {
      const bx = WATER_LIGHTS[i].x * N2BX, by = WATER_LIGHTS[i].y * N2BY
      for (let s = 0; s < 5; s++) {
        g.fillStyle = `rgba(255,201,120,${k * 0.14 * (1 - s / 6)})`
        px(g, bx + Math.sin(now * 0.002 + i + s * 0.6) * 1.6, by + s * 1.4)
      }
    }
  }

  const stepLightning = (now: number, k: number) => {
    if (reduced) return
    if (flashUntil > now) flashPeak = Math.max(0, flashPeak - 0.05)
    else { flashPeak = 0; flashUntil = 0 }
    if (now >= nextFlashAt && k > 0.5) {
      nextFlashAt = now + 340 + rnd() * 4000
      flashUntil = now + 220
      flashPeak = 0.45 + rnd() * 0.3
      flashTimers.push(setTimeout(() => thunder(0.7 + rnd() * 0.3), 500 + rnd() * 2000))
    }
  }

  const sample = (now: number) => {
    if (fixed === 'off') return { type: null as WeatherId | null, intensity: 0 }
    if (fixed) return { type: fixed, intensity: 1 }
    ensure(segs, rnd, t0, now, timing)
    return sampleAt(segs, now)
  }

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - lastT) / 1000)
    lastT = now
    const { type, intensity } = sample(now)
    partG.clearRect(0, 0, BW, BH)
    addG.clearRect(0, 0, BW, BH)

    if (!type) {
      weatherDarkness = 0
      darkC.style.opacity = '0'; glowC.style.opacity = '0'; floor.style.opacity = '0'
      setAmbience(null, 0)
      nextShotAt = 0; flashUntil = 0
      raf = requestAnimationFrame(frame)
      return
    }
    const k = clamp01(intensity)
    if (poolType !== type) spawn(type)

    // dark/glow 정적 이미지 준비 (어두운 날씨만)
    const look = LOOK[type]
    let rl: Relight | null = null
    if (look) {
      if (shown !== type) { rl = buildRelight(type); shown = type } else rl = relightCache.get(type) ?? null
    } else { darkC.style.opacity = '0'; glowC.style.opacity = '0'; floor.style.opacity = '0' }

    if (type === 'storm') stepLightning(now, k)

    let dark = 0
    switch (type) {
      case 'rain': drawRain(dt, k, now, false, rl); dark = look!.dark * k; drawWaterLights(k, now); break
      case 'storm': drawRain(dt, k, now, true, rl); dark = look!.dark * k; drawWaterLights(k, now); break
      case 'snow': drawSnow(dt, k, now); break
      case 'fog': drawFog(dt, k); dark = 0; break
      case 'petals': drawPetals(dt, k, now); break
      case 'gale': dark = drawGale(dt, k, now) * k; drawWaterLights(dark, now); break
      case 'sunshower': drawSun(k, now); break
      case 'firefly': drawFirefly(k, now); dark = look!.dark * k; drawWaterLights(k, now); break
    }

    // dark/glow 투명도 = 어두운 정도 (평소엔 이것만 바뀐다). 등불은 아주 약하게 일렁
    if (look) {
      const flick = 0.93 + 0.07 * Math.sin(now * 0.0017)
      const glowStrength = look.glow * k * (type === 'fog' ? 1 : (0.5 + 0.5 * k))
      darkC.style.opacity = String(type === 'fog' ? 0 : dark)
      glowC.style.opacity = String(clamp01(glowStrength) * flick)
      // 지도 밖까지 덮는 어두운 바탕: 지도의 어두운 정도와 같은 색조·세기로
      const [tr, tg, tb] = look.tint
      floor.style.background = `rgb(${(tr * 255) | 0},${(tg * 255) | 0},${(tb * 255) | 0})`
      floor.style.opacity = String(type === 'fog' ? 0 : dark)
    }
    // 번개 번쩍임 (화면 전체 더하기)
    if (flashPeak > 0) { addG.fillStyle = `rgba(234,240,255,${flashPeak})`; addG.fillRect(0, 0, BW, BH) }

    // 안개는 어둡게 안 해도 불빛이 안개에 묻히지 않게 glow만 살린다
    weatherDarkness = type === 'fog' ? look!.glow * k * 0.5 : dark

    if (now - lastAmbAt > 80) { lastAmbAt = now; setAmbience(type, k) }
    const oneShot = WEATHER_ONESHOT[type]
    if (oneShot && k > 0.3) {
      if (nextShotAt === 0) nextShotAt = now + 1500 + rnd() * 3000
      if (now >= nextShotAt) { oneShot(); nextShotAt = now + (1200 + rnd() * 4200) / k }
    } else nextShotAt = 0

    raf = requestAnimationFrame(frame)
  }

  let attached = false
  return {
    attach(parent: HTMLElement) {
      // 바탕 판은 지도(.atlas) 맨 아래(지도 그림보다 먼저)에 깐다
      if (atlasBg.parentElement !== parent) parent.insertBefore(atlasBg, parent.firstChild)
      if (layer.parentElement !== parent) parent.appendChild(layer)
      // 어두운 바탕은 지도(.atlas)의 부모(.isles) 맨 아래에 깔아, 지도보다 먼저 그려지게 한다
      const host = parent.closest('.isles') ?? parent.parentElement
      if (host && floor.parentElement !== host) host.insertBefore(floor, host.firstChild)
      if (attached) return
      attached = true
      if (t0 < 0) t0 = performance.now()
      lastT = performance.now()
      raf = requestAnimationFrame(frame)
    },
    detach() {
      if (!attached) return
      attached = false
      cancelAnimationFrame(raf)
      for (const id of flashTimers.splice(0)) clearTimeout(id)
      weatherDarkness = 0
      stopWeatherSound()
      layer.remove()
      floor.remove()
      atlasBg.remove()
    },
  }
}
