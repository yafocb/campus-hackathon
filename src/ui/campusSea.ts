/*
 * 홈 섬(캠퍼스 지도)의 바다 애니메이션과 불빛 층.
 *
 * 원본 지도 그림(public/campus/atlas.webp)은 그대로 두고, 그 위에 Tide 수면(tide.webp)과
 * 잉어·물결·윤슬·다리 불빛 스프라이트를 투명 캔버스로 얹는다. design-reference/섬 이동 애니메이션/bridges.js의
 * 그리는 방식을 그대로 옮긴 것으로, 에셋 순서·z·phase·gain·거리별 밝기·20fps를 따른다.
 * brightSea·원본 남색 전환은 쓰지 않고 Tide 수면만 쓴다.
 *
 *  - z<19 층(잉어·갈대·물자국·잔물결·물가·윤슬): 늘 잔잔히 움직인다.
 *  - z>=19 불빛 층(수면 반영·선착장·다리 후광·포털 빛): 여행자 발밑과의 거리로 밝아지고 멀면 어두워진다.
 *    (가까울수록 active=1, 멀면 idle=0.35, smoothstep에 230ms 지연을 섞는다)
 *
 * tide.webp의 투명한 부분(섬 내부)은 지도가 그대로 비친다. 캔버스는 .atlas의 첫 자식이라
 * campusMotion 포털 회전·캐릭터·버튼보다 아래에 있고 클릭을 가로채지 않는다.
 * 모션 감소 설정이면 잔잔한 Tide 물만 보여 준다. 그림이 하나라도 안 받아지면 조용히 원본 지도만 남긴다.
 */
import catalog from './campusSea.json'

/** 한 조각(스프라이트)이 놓이는 자리. level은 이 모듈이 아니라 입장마다 따로 들고 있는다 */
interface SeaInstance {
  x: number
  y: number
  phase: number
  gain: number
}
interface SeaAsset {
  id: string
  channel: string
  anchor: [number, number]
  instances: SeaInstance[]
  /** 한 칸 크기 [w, h] */
  frame: [number, number]
  columns: number
  count: number
  durationMs: number
  z: number
  blend: string
  /** 채널 전체에 곱하는 밝기 (잔물결 0.62, 물가 0.75) */
  gain?: number
}
interface SeaCatalog {
  /** 에셋 원본 해상도 [1536, 1024] */
  pixels: [number, number]
  /** 지도 좌표 공간 [850, 567] */
  world: [number, number]
  performance: { fps: number; lowFps: number; skipLow: string[] }
  distance: { unit: string; near: number; far: number; idle: number; active: number; smoothingMs: number }
  assets: SeaAsset[]
}

const CAT = catalog as unknown as SeaCatalog
const [W, H] = CAT.pixels
const [WORLD_W, WORLD_H] = CAT.world
/** z 오름차순으로 그린다 (아래 → 위) */
const ASSETS: SeaAsset[] = [...CAT.assets].sort((a, b) => a.z - b.z)

export interface SeaLayer {
  /** 여행자 발밑(mx, my, 850×567 지도 좌표)을 기준으로 한 프레임 그린다. campus.ts의 frame(now)에서 부른다 */
  draw: (now: number, mx: number, my: number) => void
  /** 지도 화면을 떠날 때 캔버스와 리스너를 치운다 */
  destroy: () => void
}

/** 그림은 모듈에서 한 번만 받아 두고 다시 입장할 때 재사용한다 */
let tideImg: HTMLImageElement | null = null
let images: Map<string, HTMLImageElement> | null = null
let loadState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle'
let loadPromise: Promise<boolean> | null = null

const loadImg = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(src))
    img.src = src
  })

/** tide + 모든 에셋을 한 번에 받는다. 하나라도 실패하면 failed로 두고 다시 시도하지 않는다 */
const loadAll = (): Promise<boolean> => {
  if (loadState === 'ready') return Promise.resolve(true)
  if (loadState === 'failed') return Promise.resolve(false)
  if (loadPromise) return loadPromise
  loadState = 'loading'
  loadPromise = Promise.all([
    loadImg('/campus/sea/tide.webp'),
    ...ASSETS.map((a) => loadImg(`/campus/sea/${a.id}.webp`)),
    loadImg('/campus/sea/far.webp'),
  ])
    .then((loaded) => {
      // loaded[0]=tide, loaded[1..n]=ASSETS 순서, 마지막 far.webp는 CSS 배경으로 쓰므로 캐시에만 남긴다
      tideImg = loaded[0]
      images = new Map(ASSETS.map((a, i) => [a.id, loaded[i + 1]]))
      loadState = 'ready'
      return true
    })
    .catch(() => {
      loadState = 'failed'
      return false
    })
  return loadPromise
}

/**
 * 홈 섬 지도 위에 바다 층을 켠다. 돌려준 draw를 campus.ts의 frame에서 부르고,
 * 화면을 떠날 때 destroy로 치운다. bgEl은 넓은 화면 바탕에 깔 먼 수면(far.webp) 층으로,
 * 캔버스와 함께 나타난다(크기·위치는 campus.ts가 지도 배율에 맞춰 갱신한다).
 */
export const startCampusSea = (atlasEl: HTMLElement, bgEl: HTMLElement): SeaLayer => {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  canvas.className = 'atlas-sea'
  canvas.setAttribute('aria-hidden', 'true')
  // .atlas(850×567)에 꽉 차게. campusMotion/캐릭터/버튼보다 아래(첫 자식). 처음엔 투명하게 두고 준비되면 드러낸다
  canvas.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;image-rendering:pixelated;opacity:0'
  atlasEl.prepend(canvas)
  const ctx = canvas.getContext('2d')!
  const mql = matchMedia('(prefers-reduced-motion: reduce)')

  // 불빛 층의 밝기 상태를 입장마다 따로 들고 있어, 다시 입장해도 깨끗한 값에서 시작한다
  const levels: number[][] = ASSETS.map((a) => a.instances.map(() => CAT.distance.idle))

  let last = -Infinity
  let dirty = true
  let off = false
  let destroyed = false

  /** 캔버스를 비우고 Tide 수면을 바탕으로 깐다 */
  const clear = () => {
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, W, H)
    if (tideImg) ctx.drawImage(tideImg, 0, 0)
  }

  /** 준비된 그림(캔버스 + 먼 수면 바탕)을 함께 드러낸다. 처음이면 0.4초에 걸쳐, 다시 입장이면 바로 */
  const show = (fade: boolean) => {
    if (destroyed) return
    if (fade) {
      canvas.style.transition = 'opacity .4s ease'
      bgEl.style.transition = 'opacity .4s ease'
    }
    canvas.style.opacity = '1'
    bgEl.style.opacity = '1'
  }

  const draw = (now: number, mx: number, my: number) => {
    if (destroyed || loadState !== 'ready') return
    const d = CAT.distance
    const p = CAT.performance
    // 모션 감소: 잔잔한 Tide 물만 한 번 깔고 멈춘다
    if (mql.matches) {
      if (!off) clear()
      off = true
      last = -Infinity
      return
    }
    const dt = now - last
    if (!dirty && dt >= 0 && dt < 1000 / p.fps) return // 20fps로 제한
    dirty = off = false
    last = now
    clear()
    for (let ai = 0; ai < ASSETS.length; ai++) {
      const a = ASSETS[ai]
      const img = images!.get(a.id)!
      const light = a.z >= 19
      const [w, h] = a.frame
      const lv = levels[ai]
      for (let ii = 0; ii < a.instances.length; ii++) {
        const inst = a.instances[ii]
        const u = inst.x - a.anchor[0]
        const v = inst.y - a.anchor[1]
        let alpha = inst.gain * (a.gain ?? 1)
        if (light) {
          // 조각 중심을 지도 좌표로 바꿔 여행자 발밑과의 거리로 밝기를 정한다 (가까우면 밝고 멀면 어둡다)
          const dist = Math.hypot(((u + w / 2) * WORLD_W) / W - mx, ((v + h / 2) * WORLD_H) / H - my)
          const t = Math.min(1, Math.max(0, (d.far - dist) / (d.far - d.near)))
          const targetLv = d.idle + (d.active - d.idle) * t * t * (3 - 2 * t)
          lv[ii] =
            dt < 0 || !Number.isFinite(dt) ? targetLv : targetLv + (lv[ii] - targetLv) * Math.exp(-dt / d.smoothingMs)
          alpha *= lv[ii]
        }
        if (alpha <= 0) continue
        ctx.globalAlpha = Math.min(1, alpha)
        ctx.globalCompositeOperation = a.blend as GlobalCompositeOperation
        const f = (Math.floor((now * a.count) / a.durationMs) + inst.phase) % a.count
        ctx.drawImage(img, (f % a.columns) * w, Math.floor(f / a.columns) * h, w, h, u, v, w, h)
      }
    }
  }

  /** 모션 감소 설정이 바뀌면 처음 상태로 돌려 다음 프레임에 맞게 다시 그린다 */
  const reset = () => {
    if (loadState === 'ready') clear()
    last = -Infinity
    dirty = true
  }
  mql.addEventListener('change', reset)

  if (loadState === 'ready') show(false)
  else void loadAll().then((ok) => ok && show(true))

  return {
    draw,
    destroy() {
      destroyed = true
      mql.removeEventListener('change', reset)
      canvas.remove()
    },
  }
}
