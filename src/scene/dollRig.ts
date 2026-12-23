/*
 * 꾸민 캐릭터의 관절. 조각으로 나눈 그림(머리, 몸통, 팔, 다리, 신발)을 자세표대로 돌려서 겹친다.
 * 손 흔들기와 축하는 야구 점퍼 캐릭터(assets/people/varsity.webp)의 동작 그림에서 잰 값이고,
 * 걷기, 뛰기, 앉아서 일하기는 나머지 아홉 캐릭터 그림과 같은 값이다. 3D는 쓰지 않는다.
 *
 * 각도는 모두 도(°)다. 팔다리는 0이 아래, +가 오른쪽(가는 방향), 발과 몸 기울기는 +가 시계 방향.
 */

/** 동작 그림 한 칸의 크기와, 크게 그려 두었다가 줄이는 배수 */
export const W = 100
export const H = 150
export const Q = 4
export const CW = W * Q
export const CH = H * Q
const COLS = 8
const ROWS = 6

import type { Breather } from './breathe'

export type Ctx = CanvasRenderingContext2D
export type Point = [x: number, y: number]
/** [왼쪽, 오른쪽] (보는 사람 쪽에서) */
export type Pair<T> = [T, T]

/** 조각은 색과 테두리를 읽어야 해서 읽기 빠르게, 칸을 그리는 데(read = false)는 겹쳐 그리기 빠르게 둔다 */
export const canvas = (w: number, h: number, read = true): Ctx => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d', { willReadFrequently: read })!
}

/** 그림이 있는 네모 [x, y, 너비, 높이]. 빈 데까지 그리면 느려서 한 번만 재어 둔다 */
const areas = new WeakMap<Ctx, [number, number, number, number]>()
const area = (g: Ctx) => {
  let box = areas.get(g)
  if (!box) {
    const { width, height } = g.canvas
    const { data } = g.getImageData(0, 0, width, height)
    let [x0, y0, x1, y1] = [width, height, 0, 0]
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        if (!data[(y * width + x) * 4 + 3]) continue
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = y
      }
    }
    x0 = Math.max(0, x0 - 2)
    y0 = Math.max(0, y0 - 2)
    box = [x0, y0, Math.max(0, Math.min(width, x1 + 3) - x0), Math.max(0, Math.min(height, y1 + 3) - y0)]
    areas.set(g, box)
  }
  return box
}
/** 그림을 (dx, dy)만큼 옮겨 놓는다 */
const lay = (g: Ctx, img: Ctx, dx = 0, dy = 0) => {
  const [x, y, w, h] = area(img)
  if (w && h) g.drawImage(img.canvas, x, y, w, h, x + dx, y + dy, w, h)
}

/** 조각난 캐릭터. 그림은 모두 한 칸을 Q배로 키운 크기이고, 서 있을 때의 자리에 그려져 있다 */
export interface Pieces {
  /** 가만히 서 있는 그림. 차례로 겹친다. legs는 바닥에 붙어 있는 것 */
  still: { legs: boolean; g: Ctx }[]
  /** 등에 멘 것 */
  pack: Ctx
  torso: Ctx
  /** 골반. 치마면 치마 전체 */
  hips: Ctx
  head: Pair<Ctx>
  /** 내린 손, 팔을 들 때 쓰는 맨팔과 손, 그 위의 소매, 손에 든 것 */
  palms: Pair<Ctx>
  hands: Pair<Ctx>
  sleeves: Pair<Ctx>
  held: Ctx
  legs: Pair<Ctx>
  shoes: Pair<Ctx>
  /** 소매가 짧게 보이지 않게 손을 내미는 점 */
  slide: number
  /** 망토에 가려 소매 위쪽이 없으면, 어깨까지 늘여 그릴 줄 */
  from: number
  /** 기계 팔처럼 잘 굽지 않는 오른팔이 걷고 뛰고 앉을 때 팔꿈치에서 굽는 가장 큰 각도 */
  stiff?: number
  /** 팔 위로 덮이는 어깨 망토와, 거기에 망토 윗부분까지 채운 것 */
  cape?: Pair<Ctx>
  hood?: Pair<Ctx>
  /** 앞을 보고 팔을 옆으로, 위로 들 때 어깨를 옮기는 점. 망토가 넓으면 망토 끝에서 팔이 나온다 */
  reach: [side: Point, up: Point]
}

/* ---------------- 뼈대 ---------------- */

const RAD = Math.PI / 180
/** 서 있을 때의 어깨, 골반, 발목, 목 */
const SHOULDER: Pair<Point> = [[34.3, 88.7], [65.7, 88.7]]
const HIP: Pair<Point> = [[39, 114.3], [61, 114.3]]
const ANKLE: Pair<Point> = [[39.4, 131.7], [60.6, 131.7]]
/** 몸이 기우는 중심 */
const WAIST: Point = [50, 114]
/** 서 있을 때 팔이 벌어진 각도 */
const ARM_REST: Pair<number> = [-17.8, 17.8]
/** 어깨에서 팔꿈치, 팔꿈치에서 손끝. 골반에서 무릎, 무릎에서 발목 */
const ARM = [13, 18.5]
const LEG = [8.7, 8.7]

/** 팔다리 하나를 똑바로 세운 그림. 관절이 (LW/2, LT)에 온다 */
const LW = 48 * Q
const LT = 14 * Q
const LH = 62 * Q
const upright = (img: Ctx, [x, y]: Point, angle: number): Ctx => {
  const g = canvas(LW, LH)
  g.translate(LW / 2, LT)
  g.rotate(angle * RAD)
  g.drawImage(img.canvas, -x * Q, -y * Q)
  return g
}
/** 가는 쪽을 보는 그림. 가운데 무늬와 얼굴만 가는 쪽으로 쏠리고 폭은 그대로다 */
const turned = (img: Ctx, push: number, radius: number): Ctx => {
  const g = canvas(CW, CH)
  const c = CW / 2
  const to = (x: number) => x + push * Q * Math.cos((Math.PI / 2) * Math.max(-1, Math.min(1, (x - c) / (radius * Q))))
  for (let x = 0; x < CW; x++) {
    const a = to(x)
    const b = to(x + 1)
    g.drawImage(img.canvas, x, 0, 1, CH, a, 0, b - a + 0.6, CH)
  }
  return g
}

/* ---------------- 팔다리 ---------------- */

/** 굽는 곳이 꺾이지 않고 둥글게 이어지는 길이의 절반 */
const SOFT = 3.5
/** 팔다리 굵기의 절반 */
const LIMB = 8
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

interface Bend {
  upper: number
  lower: number
  /** 관절에서 꺾이는 곳까지, 끝까지의 길이 */
  mid: number
  end: number
  stretch?: number
  slide?: number
  from?: number
}

/** 세운 그림을 휘어진 길을 따라 놓는다. 곧은 데는 통째로, 굽는 데는 얇게 썰어 놓는다. 끝이 놓인 자리를 돌려준다 */
const bend = (g: Ctx, up: Ctx | null, [jx, jy]: Point, b: Bend): Point => {
  const { upper, lower, mid, end, stretch = 1, slide = 0, from = -99 } = b
  const [left, , wide] = up ? area(up) : [0, 0, 0]
  let x = jx * Q
  let y = jy * Q
  /** 세운 그림의 row줄부터 h줄을, 지금 자리에서 y0줄 떨어진 데에 tall줄 높이로 놓는다 */
  const strip = (a: number, row: number, h: number, y0: number, tall: number) => {
    if (!up || !wide || h <= 0) return
    g.save()
    g.translate(x, y)
    g.rotate(-a * RAD)
    g.drawImage(up.canvas, left, row, wide, h, left - LW / 2, y0, wide, tall)
    g.restore()
  }
  /** s줄부터 e줄까지를 a도로 놓고 그 끝으로 옮겨 간다 */
  const go = (s: number, e: number, a: number, over = 2) => {
    const row = LT + s - slide * Q
    const h = Math.min(e - s + over, LH - row)
    if (e <= from * Q) strip(a, LT + from * Q, 1, 0, h * stretch)
    else strip(a, row, h, 0, h * stretch)
    x += Math.sin(a * RAD) * (e - s) * stretch
    y += Math.cos(a * RAD) * (e - s) * stretch
  }
  // 관절 위쪽
  const back = (Math.abs(upper) > 90 ? 2 : 5) * Q
  if (from > -99) strip(upper, LT + from * Q, 1, -back, back + 1)
  else strip(upper, 0, LT + 1, -LT, LT + 1)
  const a = (mid - SOFT) * Q
  const z = (mid + SOFT) * Q
  const angle = (s: number) => upper + (lower - upper) * ease((s - a) / (z - a))
  const own = Math.max(0, Math.min(a, from * Q))
  if (own) go(0, own, upper)
  go(own, a, upper)
  const step = Math.abs(lower - upper) > 50 ? 1 : 2
  // 굽은 바깥쪽이 벌어지지 않게, 꺾이는 만큼 두껍게 썬다
  for (let s = a; s < z; s += step) go(s, s + step, angle(s), 1.5 + LIMB * Q * Math.abs(angle(s + step) - angle(s)) * RAD)
  go(z, Math.max(z, end * Q), lower)
  return [x / Q, y / Q]
}

/** 그림 하나를 기준점째로 옮기고 돌린다 */
const place = (g: Ctx, img: Ctx, from: Point, to: Point, turn = 0, sx = 1, sy = 1) => {
  g.save()
  g.translate(to[0] * Q, to[1] * Q)
  g.rotate(turn * RAD)
  g.scale(sx, sy)
  lay(g, img, -from[0] * Q, -from[1] * Q)
  g.restore()
}

/* ---------------- 자세 ---------------- */

type Arm = [upper: number, lower: number]
type Leg = [thigh: number, shin: number, foot: number]

/** 앞을 보는 자세. 팔은 [왼쪽, 오른쪽] */
interface Front {
  /** 몸과 머리를 옮기는 점 */
  body: Point
  /** 머리를 더 내리는 점 */
  nod?: number
  arms: Pair<Arm | null>
  /** 다리. 없으면 선 자리 그대로 */
  legs?: Pair<Leg>
  /** 바닥에 남는 다리를 누르는 정도 */
  squash?: number
  /** 다리째 뛰어오르는 점 */
  up?: number
  /** 팔이 얼굴 앞으로 온다 */
  over?: boolean
  shut?: boolean
  star?: boolean
  /** 책상 앞에 앉은 자세. 몸은 책상이 가리는 SEAT_LINE까지만 그린다 */
  seated?: boolean
}

/** 발 하나: 가는 쪽(+)으로 옮긴 점, 든 높이, 발 기울기 */
type Foot = [x: number, rise: number, tip: number]

/** 앞을 보고 걷고 뛰는 한 칸. 팔은 1이면 앞으로, -1이면 뒤로 간 것이고 [왼쪽, 오른쪽] */
interface Step {
  /** 윗몸을 옮기는 점 */
  dx: number
  dy: number
  feet: Pair<Foot>
  arms: Pair<number>
  /** 옷자락이 따라오는 점 */
  hem: number
}

const step = (dx: number, dy: number, left: Foot, right: Foot, arm: number, hem = 0): Step => ({ dx, dy, feet: [left, right], arms: [arm, -arm], hem })
/** 앞 네 칸에서 왼쪽과 오른쪽을 바꾸면 뒤 네 칸이 된다 */
const mirror = (list: Step[]): Step[] => [
  ...list,
  ...list.map((s): Step => ({ dx: -s.dx, dy: s.dy, feet: [s.feet[1], s.feet[0]], arms: [s.arms[1], s.arms[0]], hem: -s.hem })),
]

/** 디딘 발은 바닥에 붙어 뒤로 밀리고, 든 발은 곧게 올라가 앞으로 나간다 */
const WALK: Step[] = mirror([
  step(0, 0, [-2.5, 0, 0], [2.5, 0, 0], 1),
  step(0.5, -1, [-1.5, 4, 0], [1.5, 0, 0], 0.7, -0.5),
  step(1, -2, [0.5, 5.5, 0], [0, 0, 0], 0, -1),
  step(0.5, -1, [2, 3, 0], [-1.5, 0, 0], -0.7, -0.5),
])
const RUN: Step[] = mirror([
  step(0, -3, [-3.5, 5, 6], [3.5, 2, -4], 1),
  step(0.5, 0, [-2, 7.5, 4], [2.5, 0, 0], 0.6, -0.7),
  step(1, 1, [0.5, 9, 0], [-0.5, 0, 0], -0.1, -1),
  step(0.5, -1, [2.5, 6, -4], [-3, 0, 0], -0.8, -0.7),
])

/** 걷고 뛸 때 윗몸이 허리를 축으로 가는 쪽으로 기우는 각도와 팔 각도 [뒤, 가운데, 앞]. 왼팔 기준이라 오른팔은 부호를 뒤집는다 */
interface Gait {
  lean: number
  upper: [number, number, number]
  lower: [number, number, number]
  /** 팔 각도가 서 있을 때 팔에 더하는 값인지 */
  rest: boolean
}
const WALKING: Gait = { lean: 2.5, upper: [-7, 0, 5], lower: [-3, 4, 40], rest: true }
const RUNNING: Gait = { lean: 6, upper: [-44, -28, -14], lower: [-14, 46, 104], rest: false }
/** f가 -1이면 뒤, 0이면 가운데, 1이면 앞 */
const mix = ([back, mid, fore]: [number, number, number], f: number) => (f < 0 ? mid + (back - mid) * -f : mid + (fore - mid) * f)

/** 책상 윗면이 가리는 줄. 앉은 몸은 이 아래를 비워 둔다 */
const SEAT_LINE = 118
const type = (left: Arm, right: Arm, dy = 0, shut = false): Front => ({ body: [0, 1 + dy], arms: [left, [-right[0], -right[1]]], seated: true, shut })
/** 자판을 누른 손과 든 손 */
const TAP: Arm = [-26, 58]
const LIFT: Arm = [-28, 82]
const WORK: Front[] = [
  type(TAP, LIFT), type(LIFT, TAP, -1), type(TAP, LIFT), type(LIFT, TAP, -1),
  type(TAP, TAP, 0, true), type(TAP, LIFT, 0, true), type(LIFT, TAP, -1), type(TAP, TAP),
]

const stand: Front = { body: [0, 0], arms: [null, null] }
const HALF: Arm = [-34, -118]
const HI: Arm = [-62, -176]
const LO: Arm = [-64, -146]
const WAVE: Front[] = [
  stand,
  { body: [0, 0], arms: [HALF, null], over: true },
  { body: [0, -1], arms: [HI, null], over: true },
  { body: [0, -1], arms: [LO, null], over: true },
  { body: [0, -1], arms: [HI, null], over: true },
  { body: [0, -1], arms: [LO, null], over: true },
  { body: [0, 0], arms: [HALF, null], over: true },
  stand,
]

const both = ([a, b]: Arm): Pair<Arm> => [[a, b], [-a, -b]]
const apart = (thigh: number, shin: number, foot: number): Pair<Leg> => [[-thigh, -shin, foot], [thigh, shin, -foot]]
/** 별 그림의 높이 */
const STAR = 16
/** head는 머리 꼭대기의 줄. 모자가 높으면 그만큼 덜 뛴다 */
const joy = (head: number): Front[] => {
  const jump = Math.max(6, Math.min(14, head - STAR))
  const hop = (rate: number) => -Math.round(jump * rate)
  return [
    stand,
    { body: [0, 8], nod: 1, arms: both([-34, 30]), squash: 0.62 },
    { body: [0, -2], arms: both([-24, -158]), legs: apart(6, 2, 0), up: -2, over: true },
    { body: [0, hop(0.7)], arms: both([-118, -146]), legs: apart(13, 20, 20), up: hop(0.7), over: true },
    { body: [0, hop(1)], arms: both([-126, -164]), legs: apart(16, 26, 26), up: hop(1), over: true, shut: true, star: head - jump >= STAR },
    { body: [0, hop(0.65)], arms: both([-84, -78]), legs: apart(9, 12, 10), up: hop(0.65), over: true },
    { body: [0, 7], nod: 1, arms: both([-34, 38]), squash: 0.68 },
    stand,
  ]
}

/** 숨쉬기. 몸이 내려앉고 떠오르는 점 */
const IDLE = [0, -1, -1, -2, -2, -1, -1, 0]

/* ---------------- 그리기 ---------------- */

/** 동작 그림 한 장(가로 8칸, 세로 6줄)을 만든다.
 * breathe는 일정 시간마다 브라우저에 차례를 돌려주는 숨 틈(없으면 쉬지 않고 한 번에 그린다 — 시험용) */
export const animate = async (p: Pieces, star: HTMLImageElement, breathe: Breather = async () => {}): Promise<HTMLCanvasElement> => {
  const sheet = canvas(W * COLS, H * ROWS, false)
  const big = canvas(CW, CH, false)
  const half = canvas(CW / 2, CH / 2, false)
  const cell = (c: number, r: number, draw: (g: Ctx) => void, front?: HTMLImageElement) => {
    big.clearRect(0, 0, CW, CH)
    draw(big)
    // 반씩 두 번 줄이면 한 번에 곱게 줄이는 것과 같은 그림이 훨씬 빨리 나온다
    half.clearRect(0, 0, CW, CH)
    half.drawImage(big.canvas, 0, 0, CW / 2, CH / 2)
    sheet.drawImage(half.canvas, c * W, r * H, W, H)
    if (front) sheet.drawImage(front, c * W, r * H)
  }
  const { slide, from } = p
  const each = <T, R>(pair: Pair<T>, make: (v: T, i: 0 | 1) => R): Pair<R> => [make(pair[0], 0), make(pair[1], 1)]
  const armOf = (img: Pair<Ctx>) => each(img, (g, i) => upright(g, SHOULDER[i], ARM_REST[i]))
  const legOf = (img: Pair<Ctx>) => each(img, (g, i) => upright(g, HIP[i], 0))

  /* 앞을 보는 조각 */
  const hands = armOf(p.hands)
  const sleeves = armOf(p.sleeves)
  const legs = legOf(p.legs)
  await breathe()
  const arm = (g: Ctx, h: Ctx, s: Ctx, at: Point, [upper, lower]: Arm, held?: Ctx) => {
    const b = { upper, lower, mid: ARM[0], end: ARM[0] + ARM[1] + slide }
    if (held) {
      const tip = bend(g, null, at, { ...b, end: ARM[0] + ARM[1] - 5 })
      place(g, held, [SHOULDER[1][0] + Math.sin(ARM_REST[1] * RAD) * 26.5, SHOULDER[1][1] + Math.cos(ARM_REST[1] * RAD) * 26.5], tip, ARM_REST[1] - lower)
    }
    bend(g, h, at, { ...b, slide })
    bend(g, s, at, { ...b, from })
  }
  const leg = (g: Ctx, l: Ctx, shoe: Ctx, ankle: Point, at: Point, [thigh, shin, foot]: Leg, stretch = 1) => {
    const b = { upper: thigh, lower: shin, mid: LEG[0], stretch }
    bend(g, l, at, { ...b, end: LEG[0] + LEG[1] + 3.4 })
    place(g, shoe, ankle, bend(g, null, at, { ...b, end: LEG[0] + LEG[1] }), foot)
  }
  /** 어깨 망토가 있으면 망토에 가린 데를 지운 팔을 놓는다 */
  const loose = canvas(CW, CH, false)
  const under = (g: Ctx, cover: ((g: Ctx) => void) | undefined, draw: (g: Ctx) => void) => {
    if (!cover) return draw(g)
    loose.clearRect(0, 0, CW, CH)
    draw(loose)
    loose.globalCompositeOperation = 'destination-out'
    cover(loose)
    loose.globalCompositeOperation = 'source-over'
    g.drawImage(loose.canvas, 0, 0)
  }
  const { cape, hood } = p
  /** 잘 굽지 않는 팔이면 덜 굽힌다. 많이 굽히면 바깥쪽 그림이 뿔처럼 늘어난다 */
  const limit = (i: 0 | 1, [upper, lower]: Arm): Arm => (i && p.stiff ? [upper, upper + Math.max(-p.stiff, Math.min(p.stiff, lower - upper))] : [upper, lower])
  const front = (g: Ctx, m: Front) => {
    if (m === stand) return p.still.forEach((l) => lay(g, l.g))
    const [dx, dy] = m.body
    const move = (img: Ctx, y = dy) => lay(g, img, dx * Q, y * Q)
    const up = m.up ?? 0
    if (!m.seated) move(p.pack)
    // 앉으면 허벅지 윗부분만 남는다. 허리 아래가 비어 보이지 않게 그려 두고 SEAT_LINE에서 자른다
    if (m.seated) p.legs.forEach((l) => move(l))
    else for (const i of [0, 1] as const) {
      const at: Point = [HIP[i][0] + dx, HIP[i][1] + (m.legs ? dy : up)]
      if (m.legs) leg(g, legs[i], p.shoes[i], ANKLE[i], at, m.legs[i])
      else if (m.squash) {
        place(g, p.legs[i], [HIP[i][0], ANKLE[i][1] + 4], [HIP[i][0] + (i ? 1.5 : -1.5), ANKLE[i][1] + 4], 0, 1.12, m.squash)
        place(g, p.shoes[i], ANKLE[i], ANKLE[i])
      } else {
        lay(g, p.legs[i])
        lay(g, p.shoes[i])
      }
    }
    move(p.hips)
    m.arms.forEach((a, i) => a || move(p.palms[i]))
    move(p.torso)
    if (m.seated) {
      // 책상이 가리는 몸 아래만 비운다. 등에 멘 것은 잘리지 않게 그 뒤에 그린다
      g.clearRect(0, SEAT_LINE * Q, CW, CH)
      g.globalCompositeOperation = 'destination-over'
      move(p.pack)
      g.globalCompositeOperation = 'source-over'
    }
    const reach = () => {
      for (const i of [1, 0] as const) {
        const a = m.arms[i]
        if (!a) continue
        const raised = Math.abs(a[0]) > 90
        const cover = (raised ? cape : hood)?.[i]
        const [side, down] = p.reach[raised ? 1 : 0]
        // 앉아서는 망토가 넓어도 팔꿈치를 몸에 붙인다
        const out = m.seated ? Math.max(side, -2) : side
        const at: Point = [SHOULDER[i][0] + dx + (i ? -out : out), SHOULDER[i][1] + dy + down]
        under(g, cover && ((c) => lay(c, cover, dx * Q, dy * Q)), (c) => arm(c, hands[i], sleeves[i], at, m.seated ? limit(i, a) : a, i && !m.seated ? p.held : undefined))
      }
    }
    m.arms.forEach((a, i) => {
      if (a) return
      move(p.sleeves[i])
      if (i) move(p.held)
    })
    if (!m.over) reach()
    move(p.head[m.shut ? 1 : 0], dy + (m.nod ?? 0))
    if (m.over) reach()
  }

  /* 앞을 보고 걷고 뛰는 조각. 얼굴과 가슴이 가는 쪽으로 조금 쏠릴 뿐 폭은 그대로다.
   * 한 조각 돌릴 때마다(칸 너비만큼 가로로 훑어 그려 무겁다) 숨을 돌린다 */
  await breathe()
  const face = turned(p.head[0], 2.5, 26)
  await breathe()
  const chest = turned(p.torso, 1.5, 20)
  await breathe()
  const seat = turned(p.hips, 1.05, 24)
  await breathe()
  const cloak = hood && each(hood, (h) => turned(h, 1.5, 20))
  const upper = canvas(CW, CH, false)

  // 조각마다 "그림이 있는 네모"를 미리 한 번 재어 둔다. 이 측정은 조각당 한 번뿐이라
  // (lay·bend가 WeakMap에 저장해 다시 쓴다) 안 하면 첫 걷기 칸에 모두 몰려 그 칸만 길게 멈춘다.
  // 여기서 미리, 조각 하나 잴 때마다 숨을 돌리면 어느 한 칸에도 몰리지 않는다. 총 일은 똑같다.
  const warm = [
    ...hands, ...sleeves, ...legs, face, chest, seat, ...(cloak ?? []),
    p.pack, p.torso, p.hips, p.head[0], p.head[1], p.held,
    ...p.palms, ...p.shoes, ...p.legs, ...p.sleeves, ...(p.cape ?? []), ...(p.hood ?? []),
    ...p.still.map((l) => l.g),
  ]
  for (const g of warm) { area(g); await breathe() }
  const onward = (g: Ctx, m: Step, gait: Gait) => {
    /** 윗몸을 허리를 축으로 기울여 얹는다 */
    const leaning = (draw: (c: Ctx) => void) => {
      upper.clearRect(0, 0, CW, CH)
      draw(upper)
      g.save()
      g.translate(WAIST[0] * Q, WAIST[1] * Q)
      g.rotate(gait.lean * RAD)
      g.translate((m.dx - WAIST[0]) * Q, (m.dy - WAIST[1]) * Q)
      g.drawImage(upper.canvas, 0, 0)
      g.restore()
    }
    const swing = (c: Ctx, i: 0 | 1) => {
      const side = i ? -1 : 1
      const rest = gait.rest ? ARM_REST[i] : 0
      const a = limit(i, [rest + side * mix(gait.upper, m.arms[i]), rest + side * mix(gait.lower, m.arms[i])])
      // 망토가 넓어도 팔은 몸 가까이에서 흔든다
      const at: Point = [SHOULDER[i][0] + side * Math.max(p.reach[0][0], -2), SHOULDER[i][1] + p.reach[0][1]]
      under(c, cloak && ((x) => lay(x, cloak[i])), (x) => arm(x, hands[i], sleeves[i], at, a, i ? p.held : undefined))
    }
    leaning((c) => lay(c, p.pack))
    // 든 다리는 통째로 올라가 윗부분이 옷 뒤로 들어간다. 그래서 옷보다 먼저 그린다
    for (const i of [1, 0] as const) {
      const [x, rise, tip] = m.feet[i]
      const at: Point = [HIP[i][0] + m.dx * 0.6, HIP[i][1] - rise]
      const angle = Math.atan2(ANKLE[i][0] + x - at[0], LEG[0] + LEG[1]) / RAD
      leg(g, legs[i], p.shoes[i], ANKLE[i], at, [angle, angle, tip], 1 / Math.cos(angle * RAD))
    }
    leaning((c) => {
      // 뒤로 간 팔은 몸 뒤에, 앞으로 온 팔은 몸 앞에
      for (const i of [1, 0] as const) if (m.arms[i] < 0) swing(c, i)
      lay(c, seat, m.hem * Q)
      lay(c, chest)
      for (const i of [1, 0] as const) if (m.arms[i] >= 0) swing(c, i)
      lay(c, face)
    })
  }

  // 한 칸 그릴 때마다 (시간이 찼으면) 브라우저에 차례를 돌려준다. 칸 하나는 느린 기기에서도 짧다
  for (let c = 0; c < IDLE.length; c++) {
    const dy = IDLE[c]
    cell(c, 0, (g) => {
      p.still.forEach((l, i) => {
        const img = c === 3 && i === p.still.length - 1 ? p.head[1] : l.g
        lay(g, img, 0, l.legs ? 0 : dy * Q)
      })
    })
    await breathe()
  }
  for (let c = 0; c < WALK.length; c++) { cell(c, 1, (g) => onward(g, WALK[c], WALKING)); await breathe() }
  for (let c = 0; c < RUN.length; c++) { cell(c, 2, (g) => onward(g, RUN[c], RUNNING)); await breathe() }
  for (let c = 0; c < WORK.length; c++) { cell(c, 3, (g) => front(g, WORK[c])); await breathe() }
  for (let c = 0; c < WAVE.length; c++) { cell(c, 4, (g) => front(g, WAVE[c])); await breathe() }
  const JOY = joy(Math.min(...p.still.map((l) => Math.floor((area(l.g)[1] + 2) / Q))))
  for (let c = 0; c < JOY.length; c++) { const m = JOY[c]; cell(c, 5, (g) => front(g, m), m.star ? star : undefined); await breathe() }

  // 원래 캐릭터처럼 가장자리를 반투명 없이 끊는다. 점이 많아(72만) 조각내어 지나가며 숨을 돌린다
  const img = sheet.getImageData(0, 0, W * COLS, H * ROWS)
  const data = img.data
  const CHUNK = 4 * W * H // 한 번에 한 줄(세로 1칸)만큼씩
  for (let base = 3; base < data.length; base += CHUNK) {
    const stop = Math.min(data.length, base + CHUNK)
    for (let i = base; i < stop; i += 4) data[i] = data[i] < 128 ? 0 : 255
    await breathe()
  }
  sheet.putImageData(img, 0, 0)
  return sheet.canvas
}
