/*
 * 홈 섬(캠퍼스 지도)의 움직이는 얇은 층.
 *
 * 원본 지도 그림(public/campus/atlas.webp)은 그대로 두고, 그 위에 원본 픽셀을 그대로 옮겨 그린
 * 투명한 캔버스를 얹어 포털 2개·바닥 고리 2개·등불만 잔잔하게 움직인다. 3D도 새 그림도 쓰지 않는다.
 *
 *  - 포털: 타원 안의 소용돌이와 별을 원으로 펴서 돌린 뒤 다시 타원으로 되돌려 테두리를 지킨다.
 *          (아치·기둥·집/문서 표시·바닥 고리는 타원 밖이라 건드리지 않는다)
 *  - 바닥 고리: 원본 픽셀을 더해(밝기만) 은은하게 오르내린다.
 *  - 등불: 노란 유리 자리의 밝기만 은은하게 일렁인다. 창문은 목록에 넣지 않아 제외된다.
 *
 * 첫 프레임(시각 0)은 각 효과가 원본과 완전히 같아 지도에 변화가 없다.
 * 캔버스는 .atlas 안에 들어가 지도와 함께 움직이고 확대되며, 캐릭터·이름표·버튼보다 아래에 있고
 * 클릭을 가로채지 않는다. 모션 감소 설정이거나 OFF면 아무것도 얹지 않아 원본과 완전히 같다.
 */

/** 끄면 원본 지도와 완전히 같다 */
export const CAMPUS_MOTION = true
/** 켜면 포털/고리/등불 자리에 표식을 그려 좌표를 확인한다 (개발용) */
const DEBUG = false

/** atlas.webp 원본 해상도 (CSS .atlas는 850×567로 늘려 쓴다) */
const NAT_W = 1536
const NAT_H = 1024

interface Portal {
  cx: number
  cy: number
  rx: number
  ry: number
  /** 도는 방향 (+1 / -1) */
  dir: number
}
interface Ring {
  cx: number
  cy: number
  rx: number
  ry: number
}
interface Lantern {
  cx: number
  cy: number
  r: number
}

/** 포털 소용돌이 타원 (집/문서 표시 아래, 바닥 고리 위) */
const PORTALS: Portal[] = [
  { cx: 354, cy: 292, rx: 28, ry: 51, dir: 1 }, // 내 방(초록) — 기둥 사이 어두운 입구 안쪽만
  { cx: 1191, cy: 290, rx: 32, ry: 51, dir: -1 }, // 팀 작업실(금색) — 반대 방향
]

/** 포털 앞 바닥 고리 (바닥에 눕힌 납작한 타원) */
const RINGS: Ring[] = [
  { cx: 350, cy: 357, rx: 70, ry: 19 },
  { cx: 1190, cy: 358, rx: 66, ry: 20 },
]

/** 등불의 노란 유리 자리 (창문은 넣지 않는다) */
const LANTERNS: Lantern[] = [
  // 내 방 섬
  { cx: 305, cy: 405, r: 12 }, // 문 왼쪽 기둥
  { cx: 408, cy: 405, r: 12 }, // 문 오른쪽 기둥
  { cx: 520, cy: 298, r: 12 }, // 오른쪽 가로등
  // 팀 작업실 섬
  { cx: 1148, cy: 418, r: 12 }, // 문 왼쪽 기둥
  { cx: 1250, cy: 418, r: 12 }, // 문 오른쪽 기둥
  { cx: 968, cy: 495, r: 12 }, // 왼쪽 가로등
  { cx: 1505, cy: 505, r: 12 }, // 오른쪽 가로등
  // 다리·광장
  { cx: 373, cy: 530, r: 12 }, // 왼쪽 다리 바깥
  { cx: 470, cy: 537, r: 12 }, // 왼쪽 다리 안쪽
  { cx: 1053, cy: 533, r: 12 }, // 오른쪽 다리 안쪽
  { cx: 1150, cy: 540, r: 12 }, // 오른쪽 다리 바깥
  { cx: 700, cy: 837, r: 13 }, // 아래 다리 왼쪽
  { cx: 813, cy: 837, r: 13 }, // 아래 다리 오른쪽
]

/** 한 바퀴에 걸리는 시간 (ms) — 잔잔하게 */
const SPIN_MS = 8200
/** 바닥 고리 밝기 주기 (ms) */
const RING_MS = 3400
/** 등불 밝기 주기 (ms) */
const LANTERN_MS = 2600
/** 밝기를 더하는 정도 (0이 시작값이라 첫 프레임은 원본과 같다) */
const RING_AMP = 0.42
const LANTERN_AMP = 0.5
/** 최소 다시 그리는 간격 (ms) — 초당 ~11번 */
const FRAME_MS = 90

const TAU = Math.PI * 2

/** 원본 atlas 픽셀. 한 번만 받아 두고 다시 쓴다 */
let srcCanvas: HTMLCanvasElement | null = null
let srcLoading: Promise<HTMLCanvasElement> | null = null

const loadSource = (): Promise<HTMLCanvasElement> => {
  if (srcCanvas) return Promise.resolve(srcCanvas)
  if (srcLoading) return srcLoading
  srcLoading = new Promise<HTMLCanvasElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = NAT_W
      c.height = NAT_H
      c.getContext('2d')!.drawImage(img, 0, 0, NAT_W, NAT_H)
      srcCanvas = c
      resolve(c)
    }
    img.onerror = reject
    img.src = '/campus/atlas.webp'
  })
  return srcLoading
}

/** 타원 안을 (원으로 펴서) θ만큼 돌린 복사본을, 가장자리를 부드럽게 흐려 그린다 */
const spinPortal = (octx: CanvasRenderingContext2D, src: CanvasImageSource, p: Portal, theta: number) => {
  const pad = 2
  const w = p.rx * 2 + pad * 2
  const hgt = p.ry * 2 + pad * 2
  const tmp = document.createElement('canvas')
  tmp.width = w
  tmp.height = hgt
  const t = tmp.getContext('2d')!
  t.imageSmoothingEnabled = false
  // tmp의 중심(p.rx+pad, p.ry+pad)이 원본 (cx,cy)를 가리키도록 두고, 그 둘레로 타원 회전
  t.translate(p.rx + pad, p.ry + pad)
  t.scale(1, p.ry / p.rx)
  t.rotate(theta)
  t.scale(1, p.rx / p.ry)
  t.translate(-p.cx, -p.cy)
  t.drawImage(src, 0, 0)
  // 타원 가장자리를 흐려 정적인 배경과 매끄럽게 잇는다
  t.setTransform(1, 0, 0, 1, 0, 0)
  t.globalCompositeOperation = 'destination-in'
  t.translate(p.rx + pad, p.ry + pad)
  t.scale(1, p.ry / p.rx)
  const g = t.createRadialGradient(0, 0, 0, 0, 0, p.rx)
  g.addColorStop(0, 'rgba(0,0,0,1)')
  g.addColorStop(0.72, 'rgba(0,0,0,1)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  t.fillStyle = g
  t.beginPath()
  t.arc(0, 0, p.rx, 0, TAU)
  t.fill()
  octx.drawImage(tmp, p.cx - p.rx - pad, p.cy - p.ry - pad)
}

/** 영역(타원/원)의 원본 픽셀을 더해 밝기만 올린다. amp가 0이면 아무것도 더하지 않는다 */
const glow = (
  octx: CanvasRenderingContext2D,
  src: CanvasImageSource,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  amp: number,
) => {
  if (amp <= 0.001) return
  const pad = 2
  const w = rx * 2 + pad * 2
  const hgt = ry * 2 + pad * 2
  const tmp = document.createElement('canvas')
  tmp.width = w
  tmp.height = hgt
  const t = tmp.getContext('2d')!
  t.imageSmoothingEnabled = false
  t.drawImage(src, cx - rx - pad, cy - ry - pad, w, hgt, 0, 0, w, hgt)
  // 타원 가장자리를 흐린다
  t.globalCompositeOperation = 'destination-in'
  t.translate(rx + pad, ry + pad)
  t.scale(1, ry / rx)
  const g = t.createRadialGradient(0, 0, 0, 0, 0, rx)
  g.addColorStop(0, 'rgba(0,0,0,1)')
  g.addColorStop(0.6, 'rgba(0,0,0,1)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  t.fillStyle = g
  t.beginPath()
  t.arc(0, 0, rx, 0, TAU)
  t.fill()
  // 밝은 부분끼리 더해져 글로우가 된다
  octx.save()
  octx.globalCompositeOperation = 'lighter'
  octx.globalAlpha = amp
  octx.drawImage(tmp, cx - rx - pad, cy - ry - pad)
  octx.restore()
}

/** 0→amp 사이를 왕복 (시각 0에서 0이라 첫 프레임은 원본과 같다) */
const pulse = (now: number, period: number, amp: number, phase = 0) =>
  amp * 0.5 * (1 - Math.cos(((now % period) / period + phase) * TAU))

/**
 * 홈 섬 지도 위에 움직이는 층을 켠다. 돌려주는 함수를 부르면 멈추고 깨끗이 지운다.
 * 지도 화면을 떠날 때 renderCampus의 cleanup에서 부른다.
 */
export const startCampusMotion = (atlasEl: HTMLElement): (() => void) => {
  if (!CAMPUS_MOTION) return () => {}
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {}

  const canvas = document.createElement('canvas')
  canvas.width = NAT_W
  canvas.height = NAT_H
  canvas.className = 'atlas-motion'
  // .atlas(850×567)에 꽉 차게. 배경 그림과 같은 방식으로 늘어나 정적인 부분이 어긋나지 않는다
  canvas.style.cssText = 'position:absolute;left:0;top:0;width:850px;height:567px;pointer-events:none'
  // 포털/캐릭터/버튼보다 아래: .atlas의 첫 자식으로 넣는다
  atlasEl.insertBefore(canvas, atlasEl.firstChild)
  const octx = canvas.getContext('2d')!

  let raf = 0
  let start = -1
  let lastDraw = -1
  let stopped = false

  const draw = (src: CanvasImageSource, now: number) => {
    octx.clearRect(0, 0, NAT_W, NAT_H)
    const t = now - start
    for (const p of PORTALS) spinPortal(octx, src, p, (p.dir * (t / SPIN_MS) * TAU) % TAU)
    for (const r of RINGS) glow(octx, src, r.cx, r.cy, r.rx, r.ry, pulse(t, RING_MS, RING_AMP))
    LANTERNS.forEach((l, i) =>
      glow(octx, src, l.cx, l.cy, l.r, l.r, pulse(t, LANTERN_MS, LANTERN_AMP, i * 0.37)),
    )
    if (DEBUG) {
      octx.save()
      octx.lineWidth = 2
      octx.strokeStyle = '#ff00ff'
      for (const p of PORTALS) {
        octx.beginPath()
        octx.ellipse(p.cx, p.cy, p.rx, p.ry, 0, 0, TAU)
        octx.stroke()
      }
      octx.strokeStyle = '#00ffff'
      for (const r of RINGS) {
        octx.beginPath()
        octx.ellipse(r.cx, r.cy, r.rx, r.ry, 0, 0, TAU)
        octx.stroke()
      }
      octx.strokeStyle = '#ffff00'
      for (const l of LANTERNS) {
        octx.beginPath()
        octx.arc(l.cx, l.cy, l.r, 0, TAU)
        octx.stroke()
      }
      octx.restore()
    }
  }

  const frame = (now: number) => {
    if (stopped) return
    if (srcCanvas) {
      if (start < 0) start = now
      if (now - lastDraw >= FRAME_MS) {
        lastDraw = now
        draw(srcCanvas, now)
      }
    }
    raf = requestAnimationFrame(frame)
  }

  void loadSource().catch(() => {})
  raf = requestAnimationFrame(frame)

  return () => {
    stopped = true
    cancelAnimationFrame(raf)
    canvas.remove()
  }
}
