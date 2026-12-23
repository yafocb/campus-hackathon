/*
 * 섬 날씨의 그림 층(2D 픽셀아트)과, 그것을 켜고 끄는 엔진.
 *
 * 화면 순서: 지도 → 바다·불빛 → 캐릭터 → (이 층) → 이름표·버튼.
 * 이 층은 화면 전체를 덮는 '낮은 해상도' 캔버스다. 정수 좌표의 작은 사각형만 그려 정수배로 늘리므로
 * (image-rendering: pixelated) 매끈한 벡터 선이나 흐린 원이 아니라 픽셀아트로 보인다.
 * 클릭·터치를 막지 않는다 (pointer-events: none).
 *
 * 어두운 날씨에서는 화면 전체를 고르게 어둡게만 하지 않고, 지도의 등불·창문·간판·포털 자리에
 * 빛 번짐을 더해(lights.ts) 주변은 어둡고 불빛은 살아나게 한다. 어두운 정도(0~1)는 getWeatherDarkness로
 * 내보내, 나중에 섬 바다·불빛 층(campusSea)이 main에 들어오면 그쪽 불빛도 이 값으로 밝아질 수 있다.
 *
 * 켜고 끄기는 config.ts의 '시각 기준' 일정을 따른다. 어떤 섬 화면에도 attach()로 붙일 수 있다.
 * 성능·안전: 휴대폰은 입자를 조금만 줄이고, 탭이 숨겨지면 rAF가 멈춘다. 모션 감소면 입자를 크게 줄이고
 * 번개 번쩍임을 끈다. 평소에도 번쩍임은 1초 3번을 넘지 않는다. 떠날 때 타이머·프레임·소리를 모두 지운다.
 */
import { ensure, sampleAt, WEATHER_IDS, type Segment, type WeatherId, type WeatherTiming, TIMING } from './config'
import { setAmbience, stopWeatherSound, thunder, WEATHER_ONESHOT } from '../audio/weatherSound'
import { GRASS_RECTS, LIGHT_RGB, LIGHTS, readMap, WATER_LIGHTS, WATER_POINTS, type NatMap } from './lights'

/** 지금 날씨의 어두운 정도 0~1 (불빛 작업이 이 값으로 밝아질 수 있게 내보낸다) */
let weatherDarkness = 0
export const getWeatherDarkness = (): number => weatherDarkness

/** 주소의 ?weather= 를 읽는다. 확인·비교용이며 UI에는 드러내지 않는다 */
const override = (): WeatherId | 'off' | null => {
  if (typeof location === 'undefined') return null
  const v = new URLSearchParams(location.search).get('weather')
  if (!v) return null
  if (v === 'off') return 'off'
  return (WEATHER_IDS as string[]).includes(v) ? (v as WeatherId) : null
}

/** 버퍼 1픽셀 = 화면 몇 px (클수록 더 굵은 픽셀) */
const SCALE = 3
const TAU = Math.PI * 2
const rnd = Math.random
const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n)

/** 날씨별 어두운 정도 (0=그대로). 화면 전체 어둡기는 지금 정도로 두고, 불빛을 살린다 */
const DARK: Partial<Record<WeatherId, number>> = { firefly: 1, storm: 0.7, rain: 0.4, fog: 0.3 }

interface Drop { x: number; y: number; len: number; spd: number; near: number }
interface Flake { x: number; y: number; r: number; spd: number; ph: number; sway: number }
interface Flutter { x: number; y: number; rot: number; spin: number; vx: number; vy: number; size: number; tone: number }
interface Streak { x: number; y: number; vx: number; len: number; ph: number }
interface Puff { x: number; y: number; spd: number; size: number; seed: number }
interface Fly { nx: number; ny: number; ph: number; blink: number; dph: number; dr: number }

export interface Weather {
  attach(parent: HTMLElement): void
  detach(): void
}

export const createWeather = (timing: WeatherTiming = TIMING): Weather => {
  const canvas = document.createElement('canvas')
  canvas.className = 'weather-layer'
  const g = canvas.getContext('2d')!
  g.imageSmoothingEnabled = false

  const segs: Segment[] = []
  let t0 = -1
  let raf = 0
  let lastT = 0
  let bufW = 1
  let bufH = 1
  const mobile = typeof matchMedia !== 'undefined' && matchMedia('(hover: none), (max-width: 760px)').matches
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  // 휴대폰은 입자를 조금만 줄여 한 장만 봐도 날씨를 알아볼 수 있게 한다
  const DENSITY = reduced ? 0.22 : mobile ? 0.8 : 1

  const fixed = override()

  // 입자 (종류가 바뀌거나 크기가 바뀌면 다시 뿌린다)
  let poolType: WeatherId | '' = ''
  let drops: Drop[] = []
  let flakes: Flake[] = []
  let petals: Flutter[] = []
  let leaves: Flutter[] = []
  let streaks: Streak[] = []
  let puffs: Puff[] = []
  let flies: Fly[] = []
  const ripplePh = WATER_POINTS.map(() => rnd())

  let lastAmbAt = 0
  let nextShotAt = 0
  let flashUntil = 0
  let flashPeak = 0
  let nextFlashAt = 0
  const flashTimers: ReturnType<typeof setTimeout>[] = []

  const resize = () => {
    const cssW = canvas.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280)
    const cssH = canvas.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800)
    bufW = Math.max(1, Math.ceil(cssW / SCALE))
    bufH = Math.max(1, Math.ceil(cssH / SCALE))
    canvas.width = bufW
    canvas.height = bufH
    g.imageSmoothingEnabled = false
    poolType = ''
  }

  const count = (per10k: number) => Math.max(1, Math.round((bufW * bufH / 10000) * per10k * DENSITY))

  const spawn = (id: WeatherId) => {
    if (id === 'rain' || id === 'storm') {
      const storm = id === 'storm'
      drops = Array.from({ length: count(storm ? 40 : 26) }, () => ({
        x: rnd() * bufW,
        y: rnd() * bufH,
        len: (storm ? 7 : 4) + rnd() * (storm ? 10 : 4),
        spd: (storm ? 220 : 150) + rnd() * 70,
        near: rnd() < (storm ? 0.75 : 0.55) ? 1 : 0,
      }))
    } else if (id === 'snow') {
      flakes = Array.from({ length: count(16) }, () => ({
        x: rnd() * bufW, y: rnd() * bufH, r: rnd() < 0.5 ? 1 : 2, spd: 8 + rnd() * 16, ph: rnd() * TAU, sway: 0.5 + rnd() * 1.2,
      }))
    } else if (id === 'petals') {
      petals = Array.from({ length: count(13) }, () => ({
        x: rnd() * bufW, y: rnd() * bufH, rot: rnd() * TAU, spin: 2 + rnd() * 3,
        vx: 14 + rnd() * 14, vy: 10 + rnd() * 10, size: 3 + Math.floor(rnd() * 3), tone: Math.floor(rnd() * 3),
      }))
    } else if (id === 'gale') {
      leaves = Array.from({ length: count(9) }, () => ({
        x: rnd() * bufW, y: rnd() * bufH, rot: rnd() * TAU, spin: 4 + rnd() * 5,
        vx: 55 + rnd() * 70, vy: -4 + rnd() * 8, size: 3 + Math.floor(rnd() * 3), tone: Math.floor(rnd() * 3),
      }))
      streaks = Array.from({ length: count(5) }, () => ({
        x: rnd() * bufW, y: rnd() * bufH, vx: 70 + rnd() * 80, len: 5 + rnd() * 9, ph: rnd() * TAU,
      }))
    } else if (id === 'fog') {
      puffs = Array.from({ length: Math.max(7, count(2.2)) }, () => ({
        x: rnd() * bufW, y: rnd() * bufH, spd: (rnd() < 0.5 ? -1 : 1) * (3 + rnd() * 6),
        size: bufW * (0.06 + rnd() * 0.07), seed: (rnd() * 1e9) | 0,
      }))
    } else if (id === 'firefly') {
      const n = Math.max(10, Math.round(14 * DENSITY))
      flies = Array.from({ length: n }, () => {
        const [x0, y0, x1, y1] = GRASS_RECTS[Math.floor(rnd() * GRASS_RECTS.length)]
        return { nx: x0 + rnd() * (x1 - x0), ny: y0 + rnd() * (y1 - y0), ph: rnd() * TAU, blink: 0.5 + rnd() * 0.9, dph: rnd() * TAU, dr: 6 + rnd() * 10 }
      })
    }
    poolType = id
  }

  // ── 그리기 도구 ──
  const rect = (x: number, y: number, w: number, h: number) => g.fillRect(x | 0, y | 0, Math.max(1, w | 0), Math.max(1, h | 0))
  const tint = (color: string, alpha: number, mode: GlobalCompositeOperation = 'source-over') => {
    if (alpha <= 0.001) return
    g.save()
    g.globalCompositeOperation = mode
    g.globalAlpha = alpha
    g.fillStyle = color
    g.fillRect(0, 0, bufW, bufH)
    g.restore()
  }
  /** 3~4단계로 끊기는 픽셀 빛 번짐 (흐린 원이 아니라 정수 사각형을 겹쳐 더한다) */
  const bloom = (bx: number, by: number, rbuf: number, [r, gc, b]: [number, number, number], alpha: number, squish = 1) => {
    if (alpha <= 0.002 || rbuf < 0.6) return
    g.save()
    g.globalCompositeOperation = 'lighter'
    g.fillStyle = `rgb(${r},${gc},${b})`
    for (let s = 4; s >= 1; s--) {
      const rr = (rbuf * s) / 4
      const rh = rr * squish
      g.globalAlpha = Math.min(1, alpha * (1.1 - (s - 1) / 4))
      g.fillRect(Math.round(bx - rr), Math.round(by - rh), Math.max(1, Math.round(rr * 2)), Math.max(1, Math.round(rh * 2)))
    }
    g.restore()
  }

  const map = (): NatMap | null => readMap(canvas.parentElement?.querySelector<HTMLElement>('.atlas') ?? null, SCALE)

  // ── 날씨별 ──
  const drawRainLike = (dt: number, k: number, now: number, storm: boolean, m: NatMap | null) => {
    tint(storm ? '#222d4a' : '#2a3550', (storm ? 0.2 : 0.11) * k, 'multiply')
    const slope = storm ? 0.45 : 0.6 // 비스듬함 (가로/세로)
    const active = Math.round(drops.length * k)
    for (let i = 0; i < active; i++) {
      const d = drops[i]
      d.y += d.spd * dt
      d.x += d.spd * slope * dt
      if (d.y > bufH) { d.y = -d.len; d.x = rnd() * bufW }
      if (d.x > bufW) d.x -= bufW
      const bright = d.near ? (storm ? 'rgba(205,220,250,0.9)' : 'rgba(180,200,235,0.75)') : 'rgba(150,170,205,0.45)'
      g.fillStyle = bright
      const steps = Math.max(2, Math.round(d.len / (storm ? 1.5 : 2)))
      const w = d.near && storm ? 2 : 1
      for (let s = 0; s < steps; s++) rect(d.x + s * slope * (d.near ? 1 : 1), d.y + s * (d.len / steps), w, Math.ceil(d.len / steps))
    }
    // 바다 파문 (정지 화면에서도 보이게 여러 위상으로)
    if (m) {
      g.save()
      g.strokeStyle = storm ? 'rgba(190,205,235,0.5)' : 'rgba(170,190,225,0.4)'
      g.lineWidth = 1
      for (let i = 0; i < WATER_POINTS.length; i++) {
        const [bx, by] = m.toBuf(WATER_POINTS[i].x, WATER_POINTS[i].y)
        for (let r = 0; r < (storm ? 2 : 1) + 1; r++) {
          const p = (now / 1500 + ripplePh[i] + r * 0.5) % 1
          const rad = p * 7 * m.k + 1
          g.globalAlpha = (1 - p) * 0.5 * k
          g.beginPath()
          g.ellipse(bx | 0, by | 0, rad, rad * 0.5, 0, 0, TAU)
          g.stroke()
        }
      }
      g.restore()
    }
    if (flashUntil > 0) tint('#eaf0ff', flashPeak, 'lighter')
  }

  const drawSnow = (dt: number, k: number, now: number) => {
    tint('#cfe0ef', 0.1 * k, 'screen')
    const active = Math.round(flakes.length * k)
    g.fillStyle = 'rgba(244,250,255,0.92)'
    for (let i = 0; i < active; i++) {
      const p = flakes[i]
      p.y += p.spd * dt
      const sx = Math.sin(now * 0.0014 + p.ph) * p.sway
      if (p.y > bufH) { p.y = -p.r; p.x = rnd() * bufW }
      rect(p.x + sx, p.y, p.r, p.r)
    }
  }

  const PETAL: [string, string][] = [['#ffc0d4', '#ff8fb0'], ['#ffd9e5', '#ff9db8'], ['#ffb0c8', '#e879a0']]
  const LEAF: [string, string][] = [['#d98f3a', '#9c531f'], ['#c87832', '#8a4a22'], ['#e0a848', '#a8702c']]
  const drawFlutter = (bx: number, by: number, rot: number, size: number, tone: [string, string]) => {
    // 회전으로 가로 폭이 바뀌어 '도는' 느낌. 위는 밝은색, 아래는 어두운색(뒤집힘)
    const w = Math.max(1, Math.round((0.35 + 0.65 * Math.abs(Math.cos(rot))) * size))
    const half = Math.ceil(size / 2)
    g.fillStyle = tone[0]
    rect(bx - w / 2, by - half, w, half)
    g.fillStyle = tone[1]
    rect(bx - w / 2, by, w, size - half)
  }

  const drawPetals = (dt: number, k: number, now: number) => {
    tint('#ffd9b0', 0.07 * k, 'screen')
    const active = Math.round(petals.length * k)
    for (let i = 0; i < active; i++) {
      const p = petals[i]
      p.rot += p.spin * dt
      p.x += (p.vx + Math.sin(now * 0.001 + p.rot) * 8) * dt
      p.y += p.vy * dt
      if (p.y > bufH || p.x > bufW) { p.x = rnd() * bufW * 0.5 - bufW * 0.1; p.y = rnd() < 0.5 ? -4 : rnd() * bufH }
      drawFlutter(p.x, p.y, p.rot, p.size, PETAL[p.tone])
    }
  }

  const drawGale = (dt: number, k: number, now: number) => {
    const shadow = (Math.sin(now * 0.0004) * 0.5 + 0.5)
    tint('#3a4055', shadow * 0.13 * k, 'multiply') // 지나가는 구름 그림자
    const gust = 1 + Math.sin(now * 0.0012) * 0.5
    g.fillStyle = 'rgba(222,228,238,0.26)'
    for (const s of streaks) {
      s.x += s.vx * gust * dt
      s.y += Math.sin(now * 0.002 + s.ph) * 5 * dt
      if (s.x > bufW + 6) { s.x = -6; s.y = rnd() * bufH }
      rect(s.x, s.y, s.len * gust, 1)
    }
    const active = Math.round(leaves.length * k)
    for (let i = 0; i < active; i++) {
      const p = leaves[i]
      p.rot += p.spin * dt
      p.x += p.vx * gust * dt
      p.y += (p.vy + Math.sin(now * 0.002 + p.rot) * 10) * dt
      if (p.x > bufW + 6) { p.x = -6; p.y = rnd() * bufH }
      if (p.y > bufH) p.y = 0
      drawFlutter(p.x, p.y, p.rot, p.size, LEAF[p.tone])
    }
    return shadow * 0.25 * k // gale의 어두운 정도 (그림자가 지날 때만)
  }

  const drawFog = (dt: number, k: number) => {
    for (const p of puffs) {
      p.x += p.spd * dt
      if (p.x > bufW + p.size) p.x = -p.size
      if (p.x < -p.size) p.x = bufW + p.size
      // 바다 위(화면 위·아래 가장자리)는 짙게, 섬(가운데 띠)은 옅게
      const yr = p.y / bufH
      const edge = Math.max(0, 1 - Math.abs(yr - 0.5) / 0.5) // 가운데 1, 가장자리 0
      const base = (0.16 - edge * 0.08) * k
      drawPuff(p.x, p.y, p.size, base, p.seed)
    }
  }
  const drawPuff = (bx: number, by: number, size: number, alpha: number, seed: number) => {
    let s = seed >>> 0
    const r = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff }
    g.save()
    g.fillStyle = '#dee7ed'
    const blocks = 6 + Math.floor(size / 6)
    for (let i = 0; i < blocks; i++) {
      const ang = r() * TAU
      const rad = r() * size
      const bw = Math.max(2, Math.round(size * (0.28 + r() * 0.5)))
      const bh = Math.max(2, Math.round(bw * (0.45 + r() * 0.4)))
      g.globalAlpha = alpha * (0.45 + 0.55 * (1 - rad / size))
      rect(bx + Math.cos(ang) * rad - bw / 2, by + Math.sin(ang) * rad * 0.55 - bh / 2, bw, bh)
    }
    g.restore()
  }

  const drawSun = (k: number, now: number, m: NatMap | null) => {
    // 원래 밝기 위에 좁고 따뜻한 빛줄기 (어둡게 하지 않는다)
    g.save()
    g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 4; i++) {
      const x = ((i / 4) * bufW + ((now * 0.004) % (bufW / 4))) % bufW
      g.globalAlpha = 0.045 * k
      g.fillStyle = '#fff0c4'
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x + bufW * 0.05, 0)
      g.lineTo(x + bufW * 0.19, bufH)
      g.lineTo(x + bufW * 0.14, bufH)
      g.fill()
    }
    g.restore()
    // 물 반짝임 (더 잘 보이게)
    if (m) {
      g.save()
      g.globalCompositeOperation = 'lighter'
      g.fillStyle = '#ffffff'
      for (let i = 0; i < WATER_POINTS.length; i++) {
        const [bx, by] = m.toBuf(WATER_POINTS[i].x, WATER_POINTS[i].y)
        const tw = Math.sin(now * 0.004 + i * 1.7)
        if (tw > 0.55) { g.globalAlpha = ((tw - 0.55) / 0.45) * k; rect(bx + (i % 3) - 1, by, 2, 1) }
      }
      g.restore()
    }
    // 옅은 무지개 (화면 위쪽, 단계적인 색 띠)
    const bands: [string, number][] = [['#ff6b6b', 0], ['#ffb86b', 1], ['#fff06b', 2], ['#8fffa0', 3], ['#6bc6ff', 4], ['#b78bff', 5]]
    const cx = bufW * 0.5
    const cy = bufH * 1.15
    const base = bufH * 0.95
    g.save()
    g.lineWidth = 2
    for (const [col, i] of bands) {
      g.strokeStyle = col
      g.globalAlpha = 0.09 * k
      g.beginPath()
      g.ellipse(cx | 0, cy | 0, base - i * 3, base - i * 3, 0, Math.PI * 1.15, Math.PI * 1.85)
      g.stroke()
    }
    g.restore()
  }

  const drawFirefly = (k: number, now: number, m: NatMap | null) => {
    tint('#101a33', 0.4 * k, 'multiply') // 밤으로 가라앉힘 (반딧불만 조금 더)
    if (!m) return
    for (const f of flies) {
      const nx = f.nx + Math.cos(now * 0.0006 + f.dph) * f.dr
      const ny = f.ny + Math.sin(now * 0.0009 + f.dph) * f.dr * 0.6
      const [bx, by] = m.toBuf(nx, ny)
      const blink = Math.max(0, Math.sin(now * 0.001 * f.blink + f.ph * TAU)) ** 2
      bloom(bx, by, 3.2 * m.k + 1.5, LIGHT_RGB.green, 0.5 * blink * k)
    }
  }

  /** 등불·창문·간판·포털 자리에 빛 번짐을 더한다. 주변은 어둡고 불빛은 살아난다 */
  const illuminate = (dark: number, now: number, m: NatMap | null) => {
    if (!m || dark <= 0.01) return
    for (const L of LIGHTS) {
      const [bx, by] = m.toBuf(L.x, L.y)
      if (bx < -40 || by < -40 || bx > bufW + 40 || by > bufH + 40) continue
      const period = L.col === 'mint' || L.col === 'gold' ? 3400 : 2600
      const pulse = 0.78 + 0.22 * Math.sin((now / period) * TAU + L.phase * TAU)
      const portal = L.col === 'mint' || L.col === 'gold'
      const rb = L.r * m.k * (portal ? 1.25 : 1)
      const a = dark * pulse * (portal ? 0.6 : 0.52)
      bloom(bx, by, rb, LIGHT_RGB[L.col], a)
      if (L.ground) bloom(bx, by + rb * 0.55, rb * 1.15, LIGHT_RGB[L.col], a * 0.45, 0.38)
    }
    // 다리·물가 수면에 흔들리는 빛 반사 (호박색)
    g.save()
    g.globalCompositeOperation = 'lighter'
    const amber = `rgb(${LIGHT_RGB.amber.join(',')})`
    g.fillStyle = amber
    for (let i = 0; i < WATER_LIGHTS.length; i++) {
      const [bx, by] = m.toBuf(WATER_LIGHTS[i].x, WATER_LIGHTS[i].y)
      for (let s = 0; s < 5; s++) {
        g.globalAlpha = dark * 0.16 * (1 - s / 6)
        rect(bx + Math.sin(now * 0.002 + i + s * 0.6) * 1.6, by + s * 1.4 * Math.max(0.6, m.k), 1, 1)
      }
    }
    g.restore()
  }

  const render = (type: WeatherId, k: number, dt: number, now: number, m: NatMap | null): number => {
    if (poolType !== type) spawn(type)
    switch (type) {
      case 'rain': drawRainLike(dt, k, now, false, m); return DARK.rain! * k
      case 'storm': drawRainLike(dt, k, now, true, m); return DARK.storm! * k
      case 'snow': drawSnow(dt, k, now); return 0
      case 'fog': drawFog(dt, k); return 0 // 어둡게는 안 하지만 불빛은 살린다
      case 'petals': drawPetals(dt, k, now); return 0
      case 'gale': return drawGale(dt, k, now)
      case 'sunshower': drawSun(k, now, m); return 0
      case 'firefly': drawFirefly(k, now, m); return DARK.firefly! * k
    }
  }

  const stepLightning = (now: number, k: number) => {
    if (reduced) return
    if (flashUntil > now) flashPeak = Math.max(0, flashPeak - 0.05)
    else { flashPeak = 0; flashUntil = 0 }
    if (now >= nextFlashAt && k > 0.5) {
      nextFlashAt = now + 340 + rnd() * 4000 // 1초 3번 이하
      flashUntil = now + 220
      flashPeak = 0.4 + rnd() * 0.3
      const id = setTimeout(() => thunder(0.7 + rnd() * 0.3), 500 + rnd() * 2000)
      flashTimers.push(id)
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
    g.clearRect(0, 0, bufW, bufH)
    const m = map()

    if (type) {
      const k = clamp01(intensity)
      if (type === 'storm') stepLightning(now, k)
      const dark = render(type, k, dt, now, m)
      // 안개는 어둡게 안 해도 불빛이 묻히지 않게 살짝 살린다
      const illum = type === 'fog' ? DARK.fog! * k : dark
      weatherDarkness = illum
      illuminate(illum, now, m)
      if (now - lastAmbAt > 80) { lastAmbAt = now; setAmbience(type, k) }
      const oneShot = WEATHER_ONESHOT[type]
      if (oneShot && k > 0.3) {
        if (nextShotAt === 0) nextShotAt = now + 1500 + rnd() * 3000
        if (now >= nextShotAt) { oneShot(); nextShotAt = now + (1200 + rnd() * 4200) / k }
      } else nextShotAt = 0
    } else {
      weatherDarkness = 0
      setAmbience(null, 0)
      nextShotAt = 0
      flashUntil = 0
    }
    raf = requestAnimationFrame(frame)
  }

  let attached = false
  return {
    attach(parent: HTMLElement) {
      if (canvas.parentElement !== parent) parent.appendChild(canvas)
      if (attached) return
      attached = true
      if (t0 < 0) t0 = performance.now()
      resize()
      addEventListener('resize', resize)
      lastT = performance.now()
      raf = requestAnimationFrame(frame)
    },
    detach() {
      if (!attached) return
      attached = false
      cancelAnimationFrame(raf)
      removeEventListener('resize', resize)
      for (const id of flashTimers.splice(0)) clearTimeout(id)
      weatherDarkness = 0
      stopWeatherSound()
      canvas.remove()
    },
  }
}
