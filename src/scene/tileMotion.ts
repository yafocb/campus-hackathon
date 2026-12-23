import * as THREE from 'three'

/*
 * 방에 놓인 가구 그림 6종을 "원본 그림 그대로" 제자리에서 움직인다.
 * 3D 모델을 새로 만들지 않는다. 원본 타일(src/assets/tiles/*.webp)을 캔버스에 올린 뒤
 * 그림의 일부만 프레임마다 다시 그려 텍스처를 갈아끼운다. 같은 그림은 방 안에서
 * 캔버스 텍스처 하나를 함께 쓰므로, 놓인 자리(위치·크기·반전)는 tiles.ts의 place()가
 * 정한 그대로고 여기서는 "텍스처 내용"만 바꾼다.
 *
 * - 첫 프레임은 원본 그림과 완전히 같다(rest).
 * - 잔잔하게 움직인다. 한 바퀴/한 호흡은 대략 3~5초.
 * - 픽셀 그림이라 최근접 샘플링(imageSmoothingEnabled=false)으로 흐려지지 않게 한다.
 * - 모션 감소 설정이면 rest(원본)에 멈춘다.
 */

/** 그림별 애니메이션 켜고 끄기. 끄면 그 그림은 원본 텍스처 그대로 나온다 */
const MOTION_ON: Record<string, boolean> = {
  'modern-6': true, // 배너 가로등 — 초록 깃발이 흔들리고 등불 밝기가 변한다
  'steam-14': true, // 랜턴 — 유리 안 불꽃/불빛이 일렁인다
  'steam-13': true, // 기어 3개 — 맞물리는 방향으로 천천히 돈다
  'fantasy-12': true, // 수정 — 빛이 지나가고 작은 반짝임이 생긴다
  'cyber-8': true, // 홀로그램 도시 — 밝기가 흔들리고 주사선이 지나간다
  'sf-11': true, // 로봇 팔 — 위쪽 관절을 축으로 팔과 집게가 몇 도 움직인다
}

/** 초당 텍스처 갱신 횟수(프레임레이트는 그대로 두고 그림만 8fps로 갱신) */
const FPS = 8

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/* ───────────────────────── 작은 도구 ───────────────────────── */

/** 그림 한 장을 읽어 픽셀 배열을 돌려준다 */
const readPixels = (img: CanvasImageSource, w: number, h: number): Uint8ClampedArray => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.imageSmoothingEnabled = false
  g.drawImage(img, 0, 0)
  return g.getImageData(0, 0, w, h).data
}

/** 조건에 맞는 픽셀만 남긴 캔버스(마스크). 나머지는 투명 */
const maskOf = (img: CanvasImageSource, w: number, h: number, keep: (r: number, g: number, b: number, x: number, y: number) => boolean): HTMLCanvasElement => {
  const src = readPixels(img, w, h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const out = g.createImageData(w, h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      if (src[i + 3] > 8 && keep(src[i], src[i + 1], src[i + 2], x, y)) {
        out.data[i] = src[i]
        out.data[i + 1] = src[i + 1]
        out.data[i + 2] = src[i + 2]
        out.data[i + 3] = src[i + 3]
      }
    }
  g.putImageData(out, 0, 0)
  return c
}

/** 남긴 픽셀들의 테두리 상자 [x0,y0,x1,y1] */
const bboxOf = (img: CanvasImageSource, w: number, h: number, keep: (r: number, g: number, b: number, x: number, y: number) => boolean): [number, number, number, number] => {
  const src = readPixels(img, w, h)
  let x0 = w, y0 = h, x1 = 0, y1 = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      if (src[i + 3] > 24 && keep(src[i], src[i + 1], src[i + 2], x, y)) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  return [x0, y0, x1, y1]
}

/** 원 안으로 잘라서 중심을 축으로 ang만큼 돌린 원본을 그린다(기어 속면 회전용) */
const spin = (g: CanvasRenderingContext2D, img: CanvasImageSource, cx: number, cy: number, r: number, ang: number): void => {
  g.save()
  g.beginPath()
  g.arc(cx, cy, r, 0, Math.PI * 2)
  g.clip()
  g.translate(cx, cy)
  g.rotate(ang)
  g.translate(-cx, -cy)
  g.drawImage(img, 0, 0)
  g.restore()
}

/** 0~1을 오가는 부드러운 깜빡임 신호(여러 주기를 섞어 자연스럽게) */
const flicker = (t: number): number => 0.5 + 0.5 * (0.6 * Math.sin(t * 7.1) + 0.3 * Math.sin(t * 13.3 + 1.7) + 0.1 * Math.sin(t * 23.0 + 4.2))

/* ───────────────────────── 그림별 애니메이션 ───────────────────────── */

/** rest: 원본 그대로 한 번 그린다. frame: 한 프레임을 그린다 */
interface Painter {
  rest: () => void
  frame: (t: number) => void
}
type Build = (img: HTMLImageElement, g: CanvasRenderingContext2D, w: number, h: number) => Painter

const ANIM: Record<string, Build> = {
  // ── modern-6 배너 가로등: 초록 깃발이 바람에 흔들린다(위는 고정, 아래로 갈수록 크게).
  //    등불 밝기가 은은하게 변한다. 기둥·받침은 그대로.
  'modern-6': (img, g, w, h) => {
    const green = (r: number, gr: number, b: number) => gr > r + 12 && gr > b + 8 && gr > 90
    const [bx0, by0, bx1, by1] = bboxOf(img, w, h, green)
    const poleLeft = bx1 + 1 // 깃발 오른쪽(기둥 앞)으로는 넘어가지 않게
    // 등불 머리(따뜻한 밝은 픽셀)의 상자 → 가운데와 반지름
    const [lx0, ly0, lx1, ly1] = bboxOf(img, w, h, (r, gr, b, _x, y) => r > 215 && gr > 165 && b < 180 && y < h * 0.45)
    const lx = (lx0 + lx1) / 2
    const ly = (ly0 + ly1) / 2
    const lr = Math.max(18, (lx1 - lx0) * 0.9)
    const amp = 2.2 // 깃발 아래끝 최대 흔들림(px)
    const base = () => {
      g.clearRect(0, 0, w, h)
      g.drawImage(img, 0, 0)
    }
    return {
      rest: base,
      frame: (t) => {
        base()
        // 깃발: 원래 자리를 지우고(뒤가 투명) 줄마다 가로로 밀어 다시 그린다
        g.clearRect(bx0 - amp - 1, by0, bx1 - bx0 + amp + 2, by1 - by0 + 1)
        g.save()
        g.beginPath()
        g.rect(0, 0, poleLeft, h)
        g.clip()
        const span = Math.max(1, by1 - by0)
        for (let y = by0; y <= by1; y++) {
          const k = (y - by0) / span
          const dx = Math.round(amp * k * Math.sin(t * 1.96 - (y - by0) * 0.06))
          g.drawImage(img, bx0 - 1, y, bx1 - bx0 + 2, 1, bx0 - 1 + dx, y, bx1 - bx0 + 2, 1)
        }
        g.restore()
        // 등불: 더하기 혼합으로 은은하게 밝기 호흡
        const a = 0.09 + 0.07 * Math.sin(t * 1.5) + 0.03 * Math.sin(t * 3.7 + 1)
        g.save()
        g.globalCompositeOperation = 'lighter'
        const rad = g.createRadialGradient(lx, ly, 0, lx, ly, lr)
        rad.addColorStop(0, `rgba(255,226,150,${Math.max(0, a)})`)
        rad.addColorStop(1, 'rgba(255,226,150,0)')
        g.fillStyle = rad
        g.fillRect(lx - lr, ly - lr, lr * 2, lr * 2)
        g.restore()
      },
    }
  },

  // ── steam-14 랜턴: 유리 안 불꽃/불빛이 촛불처럼 일렁인다. 금속 틀은 그대로.
  'steam-14': (img, g, w, h) => {
    const [fx0, fy0, fx1, fy1] = bboxOf(img, w, h, (r, gr, b) => r > 235 && gr > 180 && b < 175)
    const fx = fx0 <= fx1 ? (fx0 + fx1) / 2 : w * 0.5
    const fy = fy0 <= fy1 ? (fy0 + fy1) / 2 : h * 0.62
    const glassR = w * 0.42
    const base = () => {
      g.clearRect(0, 0, w, h)
      g.drawImage(img, 0, 0)
    }
    return {
      rest: base,
      frame: (t) => {
        base()
        const s = flicker(t)
        g.save()
        g.globalCompositeOperation = 'lighter'
        // 유리 전체에 퍼지는 따뜻한 불빛
        const a1 = 0.06 + 0.1 * s
        const r1 = g.createRadialGradient(fx, fy, 0, fx, fy, glassR)
        r1.addColorStop(0, `rgba(255,198,116,${a1})`)
        r1.addColorStop(1, 'rgba(255,170,90,0)')
        g.fillStyle = r1
        g.fillRect(fx - glassR, fy - glassR, glassR * 2, glassR * 2)
        // 불꽃 심지 근처 작은 코어가 좌우로 1px 떨린다
        const cx = fx + Math.round(Math.sin(t * 5.3) * 1)
        const cr = glassR * 0.42
        const a2 = 0.12 + 0.16 * flicker(t * 1.3 + 2)
        const r2 = g.createRadialGradient(cx, fy, 0, cx, fy, cr)
        r2.addColorStop(0, `rgba(255,236,175,${a2})`)
        r2.addColorStop(1, 'rgba(255,210,120,0)')
        g.fillStyle = r2
        g.fillRect(cx - cr, fy - cr, cr * 2, cr * 2)
        g.restore()
      },
    }
  },

  // ── steam-13 기어 3개: 서로 맞물리는 방향으로 천천히 돈다(속면·바퀴살 회전).
  //    톱니·그림자는 원본 그대로 두고, 각 기어의 속면만 제자리에서 돌린다.
  //    큰 기어는 바퀴살 사이가 뚫려 있어, 속면 자리를 비운 뒤 돌려 뒤가 비치게 한다.
  'steam-13': (img, g, w, h) => {
    // 측정값(원본 픽셀 좌표): 중심과 회전 반지름
    const BIG = { cx: 107, cy: 100, r: 68, w: -0.16 } // 밝은 큰 기어(왼쪽 위), 시계반대
    const SMALL = { cx: 132, cy: 188, r: 45, tip: 61, w: 0.26 } // 금색 작은 기어(아래), 시계
    const RIGHT = { cx: 213, cy: 150, r: 34, w: 0.23 } // 어두운 기어(오른쪽), 시계
    const base = () => {
      g.clearRect(0, 0, w, h)
      g.drawImage(img, 0, 0)
    }
    return {
      rest: base,
      frame: (t) => {
        base()
        // 오른쪽 기어 속면(solid)만 회전
        spin(g, img, RIGHT.cx, RIGHT.cy, RIGHT.r, RIGHT.w * t)
        // 큰 기어: 속면 자리를 비우고(뒤 투명) 바퀴살을 돌린다
        g.save()
        g.beginPath()
        g.arc(BIG.cx, BIG.cy, BIG.r, 0, Math.PI * 2)
        g.clip()
        g.clearRect(0, 0, w, h)
        g.restore()
        spin(g, img, BIG.cx, BIG.cy, BIG.r, BIG.w * t)
        // 작은 기어: 큰 기어가 지나간 자리를 원본으로 되살린 뒤 속면 회전
        g.save()
        g.beginPath()
        g.arc(SMALL.cx, SMALL.cy, SMALL.tip, 0, Math.PI * 2)
        g.clip()
        g.drawImage(img, 0, 0)
        g.restore()
        spin(g, img, SMALL.cx, SMALL.cy, SMALL.r, SMALL.w * t)
      },
    }
  },

  // ── fantasy-12 수정: 보라색 수정에만 빛이 지나가고 작은 반짝임이 돋는다. 모양은 그대로.
  'fantasy-12': (img, g, w, h) => {
    const purple = (r: number, gr: number, b: number) => b > 110 && b > gr + 20 && r > gr
    const mask = maskOf(img, w, h, purple)
    const [cx0, cy0, cx1, cy1] = bboxOf(img, w, h, purple)
    // 반짝임 자리: 수정 영역에서 밝은 픽셀 몇 개를 서로 떨어뜨려 고른다
    const px = readPixels(img, w, h)
    const sparks: { x: number; y: number; p: number }[] = []
    for (let y = cy0; y <= cy1 && sparks.length < 7; y += 3)
      for (let x = cx0; x <= cx1 && sparks.length < 7; x += 3) {
        const i = (y * w + x) * 4
        if (px[i + 3] > 40 && purple(px[i], px[i + 1], px[i + 2]) && px[i] + px[i + 1] + px[i + 2] > 430) {
          if (sparks.every((s) => Math.hypot(s.x - x, s.y - y) > 34)) sparks.push({ x, y, p: sparks.length * 1.7 })
        }
      }
    const sweep = document.createElement('canvas')
    sweep.width = w
    sweep.height = h
    const sg = sweep.getContext('2d')!
    const period = 4.2
    const base = () => {
      g.clearRect(0, 0, w, h)
      g.drawImage(img, 0, 0)
    }
    return {
      rest: base,
      frame: (t) => {
        base()
        // 빛 띠: 대각선으로 지나가는 밝은 띠를 수정 마스크 안에만 더한다
        const pos = ((t / period) % 1) * (w + cy1) - h * 0.3
        sg.clearRect(0, 0, w, h)
        sg.save()
        sg.translate(pos, 0)
        const band = sg.createLinearGradient(-40, 0, 40, h * 0.5)
        band.addColorStop(0, 'rgba(230,200,255,0)')
        band.addColorStop(0.5, 'rgba(236,214,255,0.9)')
        band.addColorStop(1, 'rgba(230,200,255,0)')
        sg.fillStyle = band
        sg.fillRect(-40, -h, 80, h * 2.5)
        sg.restore()
        sg.globalCompositeOperation = 'destination-in'
        sg.drawImage(mask, 0, 0)
        sg.globalCompositeOperation = 'source-over'
        g.save()
        g.globalCompositeOperation = 'lighter'
        g.globalAlpha = 0.5
        g.drawImage(sweep, 0, 0)
        g.restore()
        // 반짝임: 몇 군데가 톡톡 켜졌다 꺼진다
        g.save()
        g.globalCompositeOperation = 'lighter'
        for (const s of sparks) {
          const a = Math.max(0, Math.sin(t * 2.3 + s.p)) ** 8
          if (a < 0.02) continue
          const r = 2 + 3 * a
          g.globalAlpha = a
          g.fillStyle = 'rgba(255,245,255,1)'
          g.fillRect(s.x - r, s.y - 0.5, r * 2, 1)
          g.fillRect(s.x - 0.5, s.y - r, 1, r * 2)
          g.fillRect(s.x - r * 0.6, s.y - r * 0.6, r * 1.2, r * 1.2)
        }
        g.restore()
      },
    }
  },

  // ── cyber-8 홀로그램 도시: 하늘색 도시만 밝기가 흔들리고 주사선이 올라간다. 가끔 1px 어긋난다.
  //    받침대(보라·분홍)는 그대로.
  'cyber-8': (img, g, w, h) => {
    const cyan = (r: number, gr: number, b: number) => gr > 110 && b > 120 && r < gr * 0.82
    const mask = maskOf(img, w, h, cyan)
    const [, my0, , my1] = bboxOf(img, w, h, cyan)
    const period = 2.6
    const base = () => {
      g.clearRect(0, 0, w, h)
      g.drawImage(img, 0, 0)
    }
    return {
      rest: base,
      frame: (t) => {
        base()
        g.save()
        // 밝기 흔들림: 하늘색 위에 하늘색을 더해 은은히 밝아진다
        g.globalCompositeOperation = 'lighter'
        g.globalAlpha = Math.max(0, 0.05 + 0.06 * flicker(t * 0.6))
        g.drawImage(mask, 0, 0)
        // 주사선: 아래에서 위로 올라가는 밝은 가로 띠
        const sy = my1 - ((t / period) % 1) * (my1 - my0 + 8)
        g.globalAlpha = 0.5
        g.save()
        g.beginPath()
        g.rect(0, sy, w, 3)
        g.clip()
        g.drawImage(mask, 0, 0)
        g.restore()
        // 가끔 1px 어긋남(홀로그램 지터)
        if (Math.sin(t * 0.9) > 0.95) {
          g.globalAlpha = 0.33
          g.drawImage(mask, 1, 0)
        }
        g.restore()
      },
    }
  },

  // ── sf-11 로봇 팔: 위쪽 관절을 축으로 팔·집게가 몇 도 안에서 움직인다. 받침·아래팔은 그대로.
  'sf-11': (img, g, w, h) => {
    const pivot = { x: 201, y: 110 }
    // 움직이는 팔(윗관절 바깥의 팔·손목·집게)만 고른다
    const moving = (_r: number, _g: number, _b: number, x: number, y: number) => y < 165 && (x < 165 || y < 78) && Math.hypot(x - pivot.x, y - pivot.y) > 46
    const arm = maskOf(img, w, h, moving)
    const baseLayer = maskOf(img, w, h, (_r, _g, _b, x, y) => !moving(_r, _g, _b, x, y)) // 팔을 뺀 나머지(받침·관절·아래팔)
    const ampDeg = 2.6
    return {
      rest: () => {
        g.clearRect(0, 0, w, h)
        g.drawImage(img, 0, 0)
      },
      frame: (t) => {
        g.clearRect(0, 0, w, h)
        g.drawImage(baseLayer, 0, 0)
        g.save()
        g.translate(pivot.x, pivot.y)
        g.rotate(((ampDeg * Math.PI) / 180) * Math.sin(t * 1.4))
        g.translate(-pivot.x, -pivot.y)
        g.drawImage(arm, 0, 0)
        g.restore()
      },
    }
  },
}

/* ───────────────────────── 방마다 하나씩 쓰는 관리자 ───────────────────────── */

interface Entry {
  tex: THREE.CanvasTexture
  painter: Painter | null
  last: number
  disposed: boolean
}

export interface TileMotion {
  /** 그 그림이 움직이는 그림이면, mesh 재질의 그림을 방 전용 캔버스 텍스처로 바꾼다 */
  attach: (key: string, material: THREE.MeshBasicMaterial, src: THREE.Texture, ready: Promise<void> | undefined) => void
  /** 매 프레임: 움직이는 텍스처들을 8fps로 갱신한다. 모션 감소면 아무것도 하지 않는다 */
  tick: (time: number) => void
}

/** 방 한 채가 쓰는 애니메이션 관리자. 방을 치울 때 재질과 함께 캔버스 텍스처도 버린다 */
export const createTileMotion = (): TileMotion => {
  const reduce = reduceMotion()
  const byKey = new Map<string, Entry>()
  const list: Entry[] = []
  return {
    attach(key, material, src, ready) {
      if (!MOTION_ON[key] || !ANIM[key]) return
      let e = byKey.get(key)
      if (!e) {
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')!
        const tex = new THREE.CanvasTexture(canvas)
        tex.colorSpace = THREE.SRGBColorSpace
        tex.magFilter = THREE.NearestFilter
        tex.minFilter = THREE.LinearFilter
        tex.generateMipmaps = false
        const entry: Entry = { tex, painter: null, last: -1e9, disposed: false }
        byKey.set(key, entry)
        list.push(entry)
        e = entry
        const init = () => {
          const im = src.image as HTMLImageElement
          if (!im || !(im.naturalWidth || im.width)) return
          canvas.width = im.naturalWidth || im.width
          canvas.height = im.naturalHeight || im.height
          ctx.imageSmoothingEnabled = false
          entry.painter = ANIM[key](im, ctx, canvas.width, canvas.height)
          entry.painter.rest() // 첫 프레임 = 원본 그대로
          tex.needsUpdate = true
        }
        if (ready) ready.then(init)
        else init()
        // 방을 치울 때(재질 dispose) 이 캔버스 텍스처도 버린다 — 첫 재질에만 한 번 건다
        const disposer = () => {
          if (entry.disposed) return
          entry.disposed = true
          tex.dispose()
          const i = list.indexOf(entry)
          if (i >= 0) list.splice(i, 1)
          byKey.delete(key)
        }
        material.addEventListener('dispose', disposer)
      }
      material.map = e.tex
      material.needsUpdate = true
    },
    tick(time) {
      if (reduce) return
      for (const e of list) {
        if (!e.painter || e.disposed) continue
        if (time - e.last < 1 / FPS) continue
        e.last = time
        e.painter.frame(time)
        e.tex.needsUpdate = true
      }
    },
  }
}
