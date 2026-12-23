import { h } from './dom'
import { sheetUrl, TA_BASE, type Catalog, type Character, type TaState } from '../ta/catalog'
import type { WorldId } from '../core/worlds'

/**
 * 조교 스프라이트 재생기. 시트에서 프레임 rect를 잘라 캔버스에 그린다.
 * 정수 배율·최근접 보간(캔버스 네이티브 크기로 그리고 CSS가 1배로 키운다)으로 픽셀을 지킨다.
 * idle·thinking·speaking은 반복, greet·success·error는 한 번 재생 후 idle로 돌아간다.
 * 동작 줄이기면 reducedMotionFrame을 정지로 둔다 (상태는 말풍선의 aria-live가 알린다).
 */

export interface AvatarView {
  el: HTMLCanvasElement
  setState: (s: TaState) => void
  destroy: () => void
}

/** 정지 그림(128×128 한 장)에서 머리 부분만 잘라 얼굴 캔버스로. 원래 크기 그대로 */
export const faceCanvas = (img: HTMLImageElement): HTMLCanvasElement => {
  const w = img.width // 128
  const s = Math.round(w * 0.42) // 가로·세로 약 54
  const cx = Math.round((w - s) / 2)
  const cy = Math.round(w * 0.06)
  const cv = h('canvas')
  cv.width = s
  cv.height = s
  const ctx = cv.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(img, cx, cy, s, s, 0, 0, s, s)
  return cv
}

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })

/**
 * 버튼용 얼굴. 카탈로그 없이도 세계관으로 정지 그림(sprites/{world}.png)만 받아 자른다.
 * 무거운 카탈로그는 창을 열 때 받으므로 버튼은 작은 그림 한 장만 쓴다.
 */
export const loadFaceForWorld = async (world: WorldId, base = TA_BASE): Promise<HTMLCanvasElement | null> => {
  try {
    return faceCanvas(await loadImage(`${base}/sprites/${world}.png`))
  } catch {
    return null
  }
}

export const createAvatar = (catalog: Catalog, char: Character, reduced: boolean, base = TA_BASE): AvatarView => {
  const [fw, fh] = catalog.frameSize
  const el = h('canvas', { class: 'ta-fig', width: String(fw), height: String(fh), 'aria-hidden': 'true' })
  el.style.width = `${fw}px`
  el.style.height = `${fh}px`
  const ctx = el.getContext('2d')!
  ctx.imageSmoothingEnabled = false

  let img: HTMLImageElement | null = null
  let state: TaState = 'idle'
  let frame = 0
  let raf = 0
  let prev = 0
  let acc = 0

  const draw = (rect: [number, number, number, number]) => {
    if (!img) return
    ctx.clearRect(0, 0, fw, fh)
    ctx.drawImage(img, rect[0], rect[1], rect[2], rect[3], 0, 0, fw, fh)
  }

  const stop = () => {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    prev = 0
    acc = 0
  }

  const render = () => {
    const anim = char.animations[state]
    if (!img) return
    if (reduced) {
      draw(anim.frames[anim.reducedMotionFrame]?.rect ?? anim.frames[0].rect)
      return
    }
    stop()
    frame = 0
    draw(anim.frames[0].rect)
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      prev ||= now
      acc += now - prev
      prev = now
      let cur = anim.frames[frame]
      while (acc >= cur.durationMs) {
        acc -= cur.durationMs
        frame++
        if (frame >= anim.frames.length) {
          if (anim.loop) {
            frame = 0
          } else {
            frame = anim.frames.length - 1
            draw(anim.frames[frame].rect)
            stop()
            if (anim.onEnd === 'idle') setState('idle')
            return
          }
        }
        cur = anim.frames[frame]
      }
      draw(cur.rect)
    }
    raf = requestAnimationFrame(tick)
  }

  const setState = (s: TaState) => {
    // 새 상태가 시작되면 직전 재생의 종료 처리를 취소한다
    if (s === state && raf) return
    state = s
    render()
  }

  void loadImage(sheetUrl(base, char.animations.idle.file))
    .then((i) => {
      img = i
      render()
    })
    .catch(() => {})

  return { el, setState, destroy: stop }
}
