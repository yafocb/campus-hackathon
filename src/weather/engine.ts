/*
 * 섬 날씨의 그림 층(2D 픽셀아트)과, 그것을 켜고 끄는 엔진.
 *
 * 화면 순서: 지도 → 바다·불빛 → 캐릭터 → (이 층) → 이름표·버튼.
 * 이 층은 화면 전체를 덮는 '낮은 해상도' 캔버스다. 정수 좌표의 작은 사각형만 그려 정수배로 늘리므로
 * (image-rendering: pixelated) 매끈한 벡터 선이나 흐린 원이 아니라 픽셀아트로 보인다.
 * 클릭·터치를 막지 않는다 (pointer-events: none).
 *
 * 켜고 끄기는 config.ts의 '시각 기준' 일정을 따른다. 어떤 섬 화면에도 attach()로 붙일 수 있다.
 * 소리(이어지는 효과음·천둥·새 등)는 그림의 세기에 맞춰 audio/weatherSound.ts로 함께 움직인다.
 *
 * 성능·안전: 휴대폰은 입자를 줄이고, 탭이 숨겨지면 rAF가 멈춘다. 모션 감소면 입자를 크게 줄이고
 * 번개 번쩍임을 끈다. 평소에도 번쩍임은 1초 3번을 넘지 않는다. 떠날 때 타이머·프레임·소리를 모두 지운다.
 */
import { ensure, sampleAt, WEATHER_IDS, type Segment, type WeatherId, type WeatherTiming, TIMING } from './config'
import { setAmbience, stopWeatherSound, thunder, WEATHER_ONESHOT } from '../audio/weatherSound'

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
const rnd = Math.random
const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n)

interface P {
  x: number
  y: number
  a: number
  b: number
  c: number
  d: number
}
const mkPool = (n: number): P[] => Array.from({ length: n }, () => ({ x: 0, y: 0, a: 0, b: 0, c: 0, d: 0 }))

export interface Weather {
  /** 어떤 섬 화면 요소 위에 날씨 층을 올린다. 다시 부르면 그 부모로 옮겨 붙인다 */
  attach(parent: HTMLElement): void
  /** 날씨 그림·소리를 멈추고 캔버스를 걷어 낸다. 일정은 시각 기준이라 다음에 붙으면 이어진다 */
  detach(): void
}

export const createWeather = (timing: WeatherTiming = TIMING): Weather => {
  const canvas = document.createElement('canvas')
  canvas.className = 'weather-layer'
  const g = canvas.getContext('2d')!
  g.imageSmoothingEnabled = false

  const segs: Segment[] = []
  let t0 = -1 // 처음 붙은 시각 (performance.now)
  let raf = 0
  let lastT = 0
  let bufW = 1
  let bufH = 1
  let cssW = 1
  let cssH = 1
  const mobile = typeof matchMedia !== 'undefined' && matchMedia('(hover: none), (max-width: 760px)').matches
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const DENSITY = (reduced ? 0.18 : 1) * (mobile ? 0.5 : 1)

  const fixed = override()

  // 입자 풀 (종류가 바뀔 때 다시 뿌린다)
  let pool: P[] = []
  let poolType: WeatherId | '' = ''
  let lastAmbAt = 0
  let nextShotAt = 0
  // 번개
  let flashUntil = 0
  let flashPeak = 0
  let nextFlashAt = 0
  const flashTimers: ReturnType<typeof setTimeout>[] = []

  const resize = () => {
    cssW = canvas.clientWidth || window.innerWidth
    cssH = canvas.clientHeight || window.innerHeight
    bufW = Math.max(1, Math.ceil(cssW / SCALE))
    bufH = Math.max(1, Math.ceil(cssH / SCALE))
    canvas.width = bufW
    canvas.height = bufH
    g.imageSmoothingEnabled = false
    poolType = '' // 크기가 바뀌면 다시 뿌린다
  }

  const spawn = (id: WeatherId) => {
    const area = bufW * bufH
    const base = (per10k: number) => Math.max(1, Math.round((area / 10000) * per10k * DENSITY))
    if (id === 'rain' || id === 'storm') {
      const n = base(id === 'storm' ? 34 : 22)
      pool = mkPool(n)
      for (const p of pool) {
        p.x = rnd() * bufW
        p.y = rnd() * bufH
        p.a = rnd() < 0.5 ? 0 : 1 // 0=먼 겹, 1=가까운 겹
        p.b = (p.a ? 2.6 : 1.6) + rnd() * (id === 'storm' ? 2.5 : 1.5) // 길이
        p.c = (p.a ? 150 : 95) + rnd() * 60 // 낙하 속도 (버퍼px/s)
      }
    } else if (id === 'snow') {
      pool = mkPool(base(16))
      for (const p of pool) {
        p.x = rnd() * bufW
        p.y = rnd() * bufH
        p.a = rnd() < 0.5 ? 1 : 2 // 크기
        p.b = 8 + rnd() * 16 // 낙하 속도
        p.c = rnd() * Math.PI * 2 // 좌우 흔들림 위상
        p.d = 0.5 + rnd() * 1.2 // 흔들림 폭
      }
    } else if (id === 'petals') {
      pool = mkPool(base(12))
      for (const p of pool) {
        p.x = rnd() * bufW
        p.y = rnd() * bufH
        p.a = rnd() * Math.PI * 2 // 회전
        p.b = 18 + rnd() * 18 // 사선 낙하 속도
        p.c = rnd() * Math.PI * 2 // 흔들림 위상
        p.d = rnd() < 0.5 ? 0 : 1 // 색 두 가지
      }
    } else if (id === 'gale') {
      pool = mkPool(base(10))
      for (const p of pool) {
        p.x = rnd() * bufW
        p.y = rnd() * bufH
        p.a = rnd() * Math.PI * 2
        p.b = 60 + rnd() * 70 // 가로 속도
        p.c = rnd() < 0.3 ? 1 : 0 // 1=바람 줄기, 0=낙엽
        p.d = rnd() * Math.PI * 2
      }
    } else if (id === 'fog') {
      pool = mkPool(Math.max(4, base(2)))
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i]
        p.y = (i + 0.5) * (bufH / pool.length)
        p.x = rnd() * bufW
        p.b = (rnd() < 0.5 ? -1 : 1) * (3 + rnd() * 6) // 흐르는 속도·방향
        p.c = bufH * (0.1 + rnd() * 0.12) // 띠 높이
        p.d = 0.08 + rnd() * 0.08 // 진하기
      }
    } else if (id === 'firefly') {
      pool = mkPool(base(7))
      for (const p of pool) {
        p.x = rnd() * bufW
        p.y = bufH * 0.4 + rnd() * bufH * 0.6
        p.a = rnd() * Math.PI * 2 // 반짝임 위상
        p.b = 0.4 + rnd() * 0.8 // 반짝임 속도
        p.c = rnd() * Math.PI * 2 // 떠다니는 위상
        p.d = 4 + rnd() * 8 // 떠다니는 반경
      }
    } else if (id === 'sunshower') {
      pool = mkPool(Math.max(6, base(5)))
      for (const p of pool) {
        p.x = rnd() * bufW
        p.y = bufH * 0.45 + rnd() * bufH * 0.5
        p.a = rnd() * Math.PI * 2 // 반짝임 위상
        p.b = 1 + rnd() * 2 // 반짝임 속도
      }
    }
    poolType = id
  }

  // ── 색 ──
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

  const drawRain = (dt: number, k: number, storm: boolean) => {
    tint('#2a3550', (storm ? 0.22 : 0.12) * k, 'multiply')
    const active = Math.round(pool.length * k)
    for (let i = 0; i < active; i++) {
      const p = pool[i]
      p.y += p.c * dt
      p.x += (storm ? 10 : 6) * dt // 살짝 비스듬히
      if (p.y > bufH) {
        p.y = -p.b
        p.x = rnd() * bufW
      }
      if (p.x > bufW) p.x -= bufW
      g.fillStyle = p.a ? (storm ? 'rgba(200,215,245,0.85)' : 'rgba(175,195,230,0.7)') : 'rgba(150,170,205,0.4)'
      rect(p.x, p.y, 1, p.b)
      // 바닥 튀김 (가까운 겹만 가끔)
      if (p.a && p.y > bufH - p.b - 1) rect(p.x - 1, bufH - 1, 3, 1)
    }
    // 번개 번쩍임
    if (flashUntil > 0) tint('#eaf0ff', flashPeak, 'lighter')
  }

  const drawSnow = (dt: number, k: number, now: number) => {
    tint('#cfe0ef', 0.1 * k, 'screen')
    const active = Math.round(pool.length * k)
    g.fillStyle = 'rgba(244,250,255,0.92)'
    for (let i = 0; i < active; i++) {
      const p = pool[i]
      p.y += p.b * dt
      const sx = Math.sin(now * 0.001 * 1.4 + p.c) * p.d
      if (p.y > bufH) {
        p.y = -p.a
        p.x = rnd() * bufW
      }
      rect(p.x + sx, p.y, p.a, p.a)
    }
  }

  const PETAL = ['rgba(255,183,206,0.95)', 'rgba(255,214,224,0.95)']
  const drawPetals = (dt: number, k: number, now: number) => {
    tint('#ffd9b0', 0.08 * k, 'screen')
    const active = Math.round(pool.length * k)
    for (let i = 0; i < active; i++) {
      const p = pool[i]
      p.a += dt * 3
      p.x += (p.b + Math.sin(now * 0.001 + p.c) * 10) * dt
      p.y += p.b * 0.7 * dt
      if (p.y > bufH || p.x > bufW) {
        p.x = rnd() * bufW * 0.4 - bufW * 0.1
        p.y = rnd() < 0.5 ? -2 : rnd() * bufH
      }
      g.fillStyle = PETAL[p.d]
      // 돌면서: 가로 폭이 회전에 따라 1~2로 바뀌어 뒤집히는 느낌
      const w = 1 + Math.round((Math.cos(p.a) * 0.5 + 0.5))
      rect(p.x, p.y, w, 2)
    }
  }

  const drawGale = (dt: number, k: number, now: number) => {
    // 섬 위를 지나는 구름 그림자
    const shade = (Math.sin(now * 0.0004) * 0.5 + 0.5) * 0.14 * k
    tint('#3a4055', shade, 'multiply')
    const active = Math.round(pool.length * k)
    for (let i = 0; i < active; i++) {
      const p = pool[i]
      const gust = 1 + Math.sin(now * 0.0012 + p.d) * 0.5
      p.x += p.b * gust * dt
      p.y += Math.sin(now * 0.002 + p.d) * 6 * dt
      p.a += dt * 6
      if (p.x > bufW + 4) {
        p.x = -4
        p.y = rnd() * bufH
      }
      if (p.c) {
        // 바람 줄기
        g.fillStyle = 'rgba(220,225,235,0.28)'
        rect(p.x, p.y, 4 + (gust * 3) | 0, 1)
      } else {
        // 낙엽
        g.fillStyle = i % 3 ? 'rgba(200,120,50,0.9)' : 'rgba(170,90,40,0.9)'
        const w = 1 + Math.round(Math.cos(p.a) * 0.5 + 0.5)
        rect(p.x, p.y, w, 2)
      }
    }
  }

  const drawFog = (dt: number, k: number) => {
    tint('#9aa6b0', 0.1 * k, 'screen')
    for (const p of pool) {
      p.x += p.b * dt
      if (p.x > bufW) p.x -= bufW * 2
      if (p.x < -bufW) p.x += bufW * 2
      g.save()
      g.globalAlpha = p.d * k
      g.fillStyle = '#dde6ec'
      for (let x = -bufW; x < bufW * 2; x += bufW) rect(p.x + x, p.y - p.c / 2, bufW, p.c)
      g.restore()
    }
  }

  const drawFirefly = (dt: number, k: number, now: number) => {
    tint('#101a33', 0.34 * k, 'multiply') // 밤으로 가라앉힘
    for (const p of pool) {
      p.x += Math.cos(now * 0.0006 + p.c) * p.d * dt
      p.y += Math.sin(now * 0.0008 + p.c) * p.d * 0.5 * dt
      const glow = (Math.sin(now * 0.001 * p.b * 3 + p.a) * 0.5 + 0.5) ** 2
      g.save()
      g.globalCompositeOperation = 'lighter'
      g.globalAlpha = glow * k
      g.fillStyle = '#eaff9c'
      rect(p.x, p.y, 1, 1)
      g.globalAlpha = glow * k * 0.4
      rect(p.x - 1, p.y - 1, 3, 3)
      g.restore()
    }
  }

  const drawSun = (k: number, now: number) => {
    // 비스듬한 빛줄기
    g.save()
    g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 5; i++) {
      const x = ((i / 5) * bufW + (now * 0.004) % (bufW / 5)) % bufW
      g.globalAlpha = 0.05 * k
      g.fillStyle = '#fff2c8'
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x + bufW * 0.18, 0)
      g.lineTo(x + bufW * 0.33, bufH)
      g.lineTo(x + bufW * 0.15, bufH)
      g.fill()
    }
    // 물 반짝임
    g.fillStyle = '#ffffff'
    for (const p of pool) {
      const tw = Math.sin(now * 0.001 * p.b + p.a)
      if (tw > 0.7) {
        g.globalAlpha = (tw - 0.7) / 0.3 * k
        rect(p.x, p.y, 1, 1)
      }
    }
    g.restore()
    // 옅은 무지개 (화면 위쪽에 가는 호)
    tint('#fff6df', 0.05 * k, 'screen')
  }

  const render = (type: WeatherId, k: number, dt: number, now: number) => {
    if (poolType !== type) spawn(type)
    switch (type) {
      case 'rain': return drawRain(dt, k, false)
      case 'storm': return drawRain(dt, k, true)
      case 'snow': return drawSnow(dt, k, now)
      case 'fog': return drawFog(dt, k)
      case 'petals': return drawPetals(dt, k, now)
      case 'gale': return drawGale(dt, k, now)
      case 'sunshower': return drawSun(k, now)
      case 'firefly': return drawFirefly(dt, k, now)
    }
  }

  const stepLightning = (now: number, k: number) => {
    if (reduced) return
    if (flashUntil > now) {
      flashPeak = Math.max(0, flashPeak - 3.0 * 0.016) // 빠르게 사그라듦
    } else {
      flashPeak = 0
      flashUntil = 0
    }
    if (now >= nextFlashAt && k > 0.5) {
      // 최소 간격 0.34s → 1초 3번 이하
      nextFlashAt = now + 340 + rnd() * 4000
      flashUntil = now + 220
      flashPeak = 0.45 + rnd() * 0.35
      // 번개 0.5~2.5초 뒤 천둥
      const delay = 500 + rnd() * 2000
      const id = setTimeout(() => thunder(0.7 + rnd() * 0.3), delay)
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

    if (type) {
      const k = clamp01(intensity)
      if (type === 'storm') stepLightning(now, k)
      render(type, k, dt, now)
      // 소리: ~12/s 로만 갱신
      if (now - lastAmbAt > 80) {
        lastAmbAt = now
        setAmbience(type, k)
      }
      // 한 번씩 나는 소리 (천둥 제외)
      const oneShot = WEATHER_ONESHOT[type]
      if (oneShot && k > 0.3) {
        if (nextShotAt === 0) nextShotAt = now + 1500 + rnd() * 3000
        if (now >= nextShotAt) {
          oneShot()
          nextShotAt = now + (1200 + rnd() * 4200) / k
        }
      } else {
        nextShotAt = 0
      }
    } else {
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
      stopWeatherSound()
      canvas.remove()
    },
  }
}
