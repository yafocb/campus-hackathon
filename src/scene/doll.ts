import type { Catalog, DollPart } from '../core/doll'
import deskSrc from '../assets/people/desk.webp'
import starSrc from '../assets/doll/star.webp'

/*
 * 카탈로그 파츠를 겹쳐 꾸민 캐릭터 그림을 만든다. 3D가 아니라 원래 캐릭터와 같은 동작 시트(가로 8칸, 세로 6줄)다.
 *
 * 파츠 그림은 고치지 않는다. 카탈로그의 자리(draw)와 쌓는 순서를 그대로 쓰되,
 *  - 머리와 몸의 비율을 원래 캐릭터에 맞추고
 *  - 헤드셋과 마법사 모자처럼 머리에 맞지 않던 것은 크기와 위치만 맞추고
 *  - 모자에 눌린 머리카락은 가린다.
 * 동작은 원래 캐릭터 아홉 명과 같은 방식(정면 그림의 줄을 밀어 옮기기)으로 만든다. 코트와 가방은 몸을, 바지와 신발은 다리를 따라간다.
 */

const W = 100
const H = 150
const COLS = 8
const ROWS = 6
/** 한 칸을 몇 배로 크게 그려서 줄이는지. 미리보기는 큰 그림을 그대로 쓴다 */
const Q = 4
const CW = W * Q
const CH = H * Q
/** 100×150칸의 RGBA */
type Dots = Uint8ClampedArray<ArrayBuffer>
type Ctx = CanvasRenderingContext2D
/** 겹치는 그림 한 장. 다리는 걷고 뛸 때 몸과 따로 움직인다 */
interface Layer {
  legs: boolean
  g: Ctx
}

const canvas = (w: number, h: number): Ctx => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d', { willReadFrequently: true })!
}

/* ---------------- 읽기 ---------------- */

const ROOT = '/wardrobe/'

/** 약속을 이름으로 기억한다. 실패한 것은 지워서 다시 할 수 있게 하고, 오래된 것부터 버린다 */
const memo = <T>(limit: number) => {
  const made = new Map<string, Promise<T>>()
  return (key: string, make: () => Promise<T>): Promise<T> => {
    let p = made.get(key)
    if (p) made.delete(key)
    else {
      p = make()
      p.catch(() => made.delete(key))
      if (made.size >= limit) made.delete(made.keys().next().value!)
    }
    made.set(key, p)
    return p
  }
}

const books = memo<Catalog>(1)
export const catalog = (): Promise<Catalog> =>
  books('catalog', async () => {
    const res = await fetch(ROOT + 'catalog.json')
    if (!res.ok) throw new Error(`catalog ${res.status}`)
    return (await res.json()) as Catalog
  })

const pictures = memo<HTMLImageElement>(60)
const picture = (src: string): Promise<HTMLImageElement> =>
  pictures(src, async () => {
    const img = new Image()
    img.src = src
    await img.decode()
    return img
  })

/* ---------------- 자리 ---------------- */

const HEAD = new Set(['head', 'eyes', 'brows', 'mouth', 'expression', 'marks', 'hair', 'dye', 'headwear', 'eyewear', 'hairpin', 'earrings', 'emote'])
const onHead = (p: DollPart) => HEAD.has(p.slot) || p.id.endsWith('-visor')

/** 카탈로그 1점이 칸에서 몇 점인지. 원래 캐릭터의 머리 크기, 어깨 너비, 키에서 쟀다 */
const HEAD_SCALE = 0.23
const BODY_X = 0.315
const BODY_Y = 0.272
/** 카탈로그의 가운데, 턱과 발바닥의 줄 → 칸에서 턱과 발바닥이 놓이는 줄 */
const MID = 256
const CHIN = [252, 80]
const FEET = [500, 148]

/** 머리에 맞춘 값: [크기, 옆으로, 아래로]. 귀 높이(256, 190)를 기준으로 키우고 옮긴다 */
const EAR = 190
type Fit = [scale: number, dx: number, dy: number]
const PLAIN: Fit = [1, 0, 0]
const FIT: Record<string, Fit> = {
  'fantasy-alchemist-headwear-wizard-hat': [1.25, 6, 50],
  'headwear-10-wizard': [1.2, 4, 34],
  'campus-varsity-headwear-mint-headphones': [0.97, 0, 3],
  'cyber-runner-headwear-cyan-headset': [0.86, 0, 0],
  'orbital-technician-headwear-lime-headset': [0.88, 0, 0],
}
const headX = (x: number, [s, dx]: Fit = PLAIN) => (W / 2 + ((x - MID) * s + dx) * HEAD_SCALE) * Q
const headY = (y: number, [s, , dy]: Fit = PLAIN) => (CHIN[1] + (EAR + (y - EAR) * s + dy - CHIN[0]) * HEAD_SCALE) * Q
const bodyX = (x: number) => (W / 2 + (x - MID) * BODY_X) * Q
const bodyY = (y: number) => (FEET[1] + (y - FEET[0]) * BODY_Y) * Q

const put = (g: Ctx, img: CanvasImageSource, p: DollPart) => {
  const [x, y, w, h] = p.draw
  const fit = FIT[p.id]
  const [x0, y0, x1, y1] = onHead(p)
    ? [headX(x, fit), headY(y, fit), headX(x + w, fit), headY(y + h, fit)]
    : [bodyX(x), bodyY(y), bodyX(x + w), bodyY(y + h)]
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, Math.round(x0), Math.round(y0), Math.round(x1 - x0), Math.round(y1 - y0))
}

/* ---------------- 모자와 머리카락 ---------------- */

/** 모자 안쪽. 이 부분은 머리 뒤로 보내야 모자를 쓴 것처럼 보인다 (카탈로그 좌표) */
const INSIDE: Record<string, [number, number][]> = {
  'fantasy-alchemist-headwear-wizard-hat': [
    [138, 104], [142, 96], [150, 91], [165, 87], [180, 86], [200, 87], [220, 92], [240, 99], [260, 106], [280, 112], [300, 118], [320, 123], [345, 127],
    [345, 150], [110, 150], [110, 116], [132, 114],
  ],
  'headwear-10-wizard': [
    [142, 121], [150, 114], [165, 111], [190, 112], [220, 119], [250, 126], [280, 129], [310, 127], [340, 120], [362, 116], [372, 122], [380, 126],
    [380, 150], [130, 150], [130, 126],
  ],
  'headwear-12-flight-cap': [
    [188, 195], [188, 165], [194, 147], [207, 132], [229, 124], [256, 122], [283, 124], [304, 132], [316, 147], [322, 165], [322, 195],
  ],
}
/** 정수리를 덮는 모자. 모자 아래 끝보다 위의 머리카락은 가린다. 술이 달린 모자는 챙의 오른쪽 끝을, 학사모는 테두리 줄을 적는다 */
const COVER: Record<string, { end?: number; rim?: number }> = {
  'fantasy-alchemist-headwear-wizard-hat': { end: 334 },
  'headwear-10-wizard': { end: 378 },
  'headwear-06-mortarboard': { rim: 112 },
  'steam-pilot-headwear-wing-cap': {},
  'headwear-01-varsity-cap': {},
  'headwear-02-reverse-cap': {},
  'headwear-03-bucket': {},
  'headwear-04-pom-beanie': {},
  'headwear-05-beret': {},
  'headwear-07-straw-bow': {},
  'headwear-08-newsboy': {},
  'headwear-12-flight-cap': {},
  'headwear-16-hardhat': {},
}
/** 헤드셋의 귀가 시작하는 줄. 그 위에서 머리띠 밖으로 나온 머리카락은 눌린다 */
const BAND: Record<string, number> = {
  'campus-varsity-headwear-mint-headphones': 135,
  'cyber-runner-headwear-cyan-headset': 120,
  'orbital-technician-headwear-lime-headset': 118,
  'headwear-13-cat-headset': 125,
}
/** 머리 뒤로 가는 후드와 헬멧. 머리카락이 위로 뚫고 나오지 않게 테두리 두께만큼 남긴다 */
const isBehind = (p: DollPart) => p.draw[4] < 40
const rimOf = (p: DollPart) => (p.id.includes('hood') ? 16 : 9)

const alphaAt = (d: Uint8ClampedArray, x: number, y: number) => d[(y * CW + x) * 4 + 3]

/** 모자에 가려지는 머리카락을 지운다 */
const press = (hair: Ctx, hat: Ctx, p: DollPart) => {
  const cover = COVER[p.id]
  const band = BAND[p.id]
  if (!cover && !band && !isBehind(p)) return
  const cap = hat.getImageData(0, 0, CW, CH).data
  const img = hair.getImageData(0, 0, CW, CH)
  const clear = (x: number, y: number) => (img.data[(y * CW + x) * 4 + 3] = 0)
  const fit = FIT[p.id]

  if (band) {
    const stop = Math.floor(headY(band, fit))
    for (let y = 0; y < stop; y++) {
      let a = 0
      let b = CW - 1
      while (a < CW && alphaAt(cap, a, y) < 128) a++
      while (b >= 0 && alphaAt(cap, b, y) < 128) b--
      for (let x = 0; x < CW; x++) if (x < a || x > b) clear(x, y)
    }
  } else {
    // 칸마다 모자의 맨 윗줄과 맨 아랫줄
    const top = new Array<number>(CW).fill(CH)
    const low = new Array<number>(CW).fill(-1)
    for (let x = 0; x < CW; x++) {
      for (let y = 0; y < CH; y++) {
        if (alphaAt(cap, x, y) < 128) continue
        top[x] = Math.min(top[x], y)
        low[x] = y
      }
    }
    if (cover) {
      const first = low.findIndex((y) => y >= 0)
      let last = CW - 1
      while (low[last] < 0) last--
      if (cover.end) last = Math.min(last, Math.floor(headX(cover.end, fit)))
      const rim = cover.rim ? Math.floor(headY(cover.rim, fit)) : -1
      for (let x = 0; x < CW; x++) {
        const stop = Math.max(rim, low[Math.max(first, Math.min(last, x))])
        for (let y = 0; y < stop; y++) clear(x, y)
      }
    } else {
      const edge = Math.round(rimOf(p) * HEAD_SCALE * Q)
      const bottom = Math.max(...low)
      for (let x = 0; x < CW; x++) for (let y = 0; y < Math.min(bottom, top[x] + edge); y++) clear(x, y)
    }
  }
  hair.putImageData(img, 0, 0)
}

/* ---------------- 염색 ---------------- */

/** 갈색 머리의 밝기 아홉 단계가 염색마다 어떤 색이 되는지. 카탈로그의 염색 그림에서 쟀다 */
const STOPS = [12, 26, 40, 54, 68, 84, 102, 122, 150]
const DYES = [
  '110d1516101a1f1a2329232c312a343e35404b414c584c595d505d',
  '1b101a21141e301f26402a2e4c32345d3d3d6f484583554f8b5b53',
  '2b131c361921512a2b6939347a433a925243a7614cba6f55c17558',
  '30151d3c1a21642f2a834031974d37b45f3ecc7345e0874ee99052',
  '2f19253d222c8f5941b6794fcd8e5ae9af6df4c17ffad698fcdea2',
  '2c182b3a23369f7b78c8a292deb9a3f5d6bbfae2c9fceedafcf1de',
  '241426301e31685b68887b859d9098baacb2ccc0c4ded4d6e4dadc',
  '28142b35213994849fbaadbdd1c4cfe9e0e3f3ededfaf8f8fcfbfb',
  '291326371c308b425cb35b72cc6d81e88a97f19da5f8b0b3fab8b8',
  '230f1f2d132558182f7a1d368f223cb02a43c5344cd84055df4559',
  '20102329152c4628565c346f6c3d7f844a969b5aaaaf67bab66dc0',
  '241128301b35744e8a976ba9ae80bccc9cd4dcb2dfeac6e9efcfec',
  '190f1f1e132523223f2c2e523337613f45784c548c5a64a15e69a9',
  '1910241e152d1d296823398a2846a22e57bf356bd03e83df418ce3',
  '1d1122231a2c25656f32898e3f9fa250bebd6bd0c88be1d494e6d7',
  '2212262b1d3050877277ad8a90c299b1dbadc3e7bcd8f3cfdef6d4',
]

const dye = (hair: Ctx, index: number) => {
  const hex = DYES[index]
  const color = STOPS.map((_, k) => [0, 2, 4].map((c) => parseInt(hex.slice(k * 6 + c, k * 6 + c + 2), 16)))
  const img = hair.getImageData(0, 0, CW, CH)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue
    const l = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]
    let k = 0
    while (k < STOPS.length - 2 && l > STOPS[k + 1]) k++
    const t = Math.max(0, Math.min(1, (l - STOPS[k]) / (STOPS[k + 1] - STOPS[k])))
    for (let c = 0; c < 3; c++) d[i + c] = color[k][c] + (color[k + 1][c] - color[k][c]) * t
  }
  hair.putImageData(img, 0, 0)
}

/* ---------------- 겹치기 ---------------- */

/** 눈을 감는 순간에 쓰는 표정. 눈이 있는 줄까지만 빌리고 입은 지금 표정을 남긴다 */
const ASLEEP = 'expression-15-sleepy'
const EYES_END = 221
/** 이미 감았거나 모양이 특별한 눈은 깜빡이지 않는다 */
const NO_BLINK = /happy|laugh|heart|sleepy|dizzy/

/** 맨몸 그림에서 팔이 끝나고 다리만 남는 줄 */
const ARMS_END = 390
/** 치마는 몸을 따라간다. 다리를 따라가면 가운데가 갈라진다 */
const isLegs = (p: DollPart) => p.slot === 'shoes' || (p.slot === 'bottom' && !p.id.endsWith('robe-skirt'))

/** 뒤에서 앞으로 겹치는 그림들. 차례로 겹치면 정면 그림이 된다 */
const compose = async (ids: string[], shut = false): Promise<Layer[]> => {
  const c = await catalog()
  const list = ids
    .map((id) => c.parts.find((p) => p.id === id))
    .filter((p) => p !== undefined)
    .sort((a, b) => a.draw[4] - b.draw[4])
  const asleep = c.parts.find((p) => p.id === ASLEEP)
  const load = (p: DollPart) => picture(ROOT + p.file)
  const images = new Map(await Promise.all([...list, ...(shut && asleep ? [asleep] : [])].map(async (p) => [p.id, await load(p)] as const)))
  const draw = (g: Ctx, p: DollPart) => put(g, images.get(p.id)!, p)

  const layers: Layer[] = []
  const on = (legs: boolean): Ctx => {
    const last = layers[layers.length - 1]
    if (last?.legs === legs) return last.g
    const g = canvas(CW, CH)
    layers.push({ legs, g })
    return g
  }
  const hat = list.find((p) => p.slot === 'headwear')
  const style = list.find((p) => p.slot === 'hair')
  const color = list.find((p) => p.slot === 'dye')

  const cap = canvas(CW, CH)
  if (hat) {
    draw(cap, hat)
    const inside = INSIDE[hat.id]
    if (inside) {
      const path = new Path2D()
      inside.forEach(([x, y]) => path.lineTo(headX(x, FIT[hat.id]), headY(y, FIT[hat.id])))
      path.closePath()
      const g = on(false)
      g.save()
      g.clip(path)
      g.drawImage(cap.canvas, 0, 0)
      g.restore()
      cap.globalCompositeOperation = 'destination-out'
      cap.fill(path)
      cap.globalCompositeOperation = 'source-over'
    }
  }
  const hair = canvas(CW, CH)
  if (style ?? color) {
    draw(hair, (style ?? color)!)
    if (style && color) dye(hair, c.parts.filter((p) => p.slot === 'dye').indexOf(color))
    if (hat) press(hair, cap, hat)
  }

  const blink = shut && asleep && !list.some((p) => p.slot === 'expression' && NO_BLINK.test(p.id))
  const eyesEnd = Math.round(headY(EYES_END))
  const armsEnd = Math.round(bodyY(ARMS_END))
  const part = (g: Ctx, p: DollPart, from: number, to: number) => {
    g.save()
    g.beginPath()
    g.rect(0, from, CW, to - from)
    g.clip()
    draw(g, p)
    g.restore()
  }
  let combed = false
  for (const p of list) {
    if (p === hat) on(false).drawImage(cap.canvas, 0, 0)
    else if (p === style || p === color) {
      if (!combed) on(false).drawImage(hair.canvas, 0, 0)
      combed = true
    } else if (blink && (p.slot === 'eyes' || p.slot === 'expression')) {
      part(on(false), asleep, 0, eyesEnd)
      if (p.slot === 'expression') part(on(false), p, eyesEnd, CH)
    } else if (p.slot === 'body') {
      part(on(false), p, 0, armsEnd)
      part(on(true), p, armsEnd, CH)
    } else draw(on(isLegs(p)), p)
  }
  return layers
}

/* ---------------- 동작 ---------------- */

const spot = (x: number, y: number) => (y * W + x) * 4

/** 크게 그린 그림을 칸 크기로 줄인다 */
const shrink = (g: Ctx): Dots => {
  const d = g.getImageData(0, 0, CW, CH).data
  const out: Dots = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const sum = [0, 0, 0, 0]
      for (let j = 0; j < Q; j++) {
        for (let i = 0; i < Q; i++) {
          const k = ((y * Q + j) * CW + x * Q + i) * 4
          for (let c = 0; c < 3; c++) sum[c] += d[k + c] * d[k + 3]
          sum[3] += d[k + 3]
        }
      }
      if (!sum[3]) continue
      const o = spot(x, y)
      for (let c = 0; c < 3; c++) out[o + c] = sum[c] / sum[3]
      out[o + 3] = sum[3] / (Q * Q)
    }
  }
  return out
}

/** 위로 갈수록 몸이 기우는 정도. [이 줄까지, 옆으로 미는 점] */
type Lean = [y: number, dx: number][]
const NONE: Lean = []
const WALK: Lean = [[47, 2], [90, 1]]
const RUN: Lean = [[33, 9], [41, 8], [49, 7], [60, 6], [69, 5], [78, 4], [87, 3], [97, 2], [109, 1]]
const TILT: Lean = [[38, 4], [58, 3], [79, 2], [101, 1]]
const SWAY: Lean = [[34, 7], [44, 6], [57, 5], [69, 4], [80, 3], [93, 2], [107, 1]]

interface Move {
  lean?: Lean
  /** 기우는 쪽. 1은 오른쪽 */
  side?: 1 | -1
  /** 몸, 왼다리, 오른다리를 위아래로 옮기는 점 */
  body: number
  left?: number
  right?: number
  /** 전체를 옆으로 */
  shift?: number
  shut?: boolean
  star?: boolean
}

/** 별 그림의 높이 */
const STAR = 16

/** 원래 캐릭터의 동작 그림에서 잰 값. head는 머리 꼭대기의 줄이라, 모자가 높으면 덜 뛴다 */
const movesOf = (head: number): Move[][] => {
  const jump = Math.max(6, Math.min(14, head - STAR))
  const hop = (rate: number): Move => ({ body: -Math.round(jump * rate), left: -Math.round(jump * rate) - 1, right: -Math.round(jump * rate) - 1 })
  const step = (lean: Lean, list: [number, number, number][]): Move[] => list.map(([body, left, right]) => ({ lean, body, left, right }))
  return [
    [0, -1, -1, -2, -2, -1, -1, 0].map((body, i) => ({ body, shut: i === 3 })),
    step(WALK, [[0, 0, 0], [-1, -2, 0], [-2, -5, 0], [-1, -3, 0], [0, 0, 0], [-1, 0, -2], [-2, 0, -5], [-1, 0, -3]]),
    step(RUN, [[0, 0, 0], [-4, -8, -3], [-7, -14, -5], [-4, -8, -3], [0, 0, 0], [-4, -3, -8], [-7, -5, -14], [-4, -3, -8]]),
    [-2, -3, -2, -3, -2, -2, -3, -2].map((body, i) => ({ body, left: -3, right: -3, shift: 9, shut: i === 4 || i === 5 })),
    [
      { body: 0 }, { lean: TILT, side: -1, body: -1 }, { lean: SWAY, side: -1, body: -2 }, { lean: TILT, side: -1, body: -1 },
      { body: 0 }, { lean: TILT, body: -1 }, { lean: SWAY, body: -2 }, { lean: TILT, body: -1 },
    ],
    [{ body: 0 }, { body: 7 }, { body: -4, left: -2, right: -2 }, hop(0.7), { ...hop(1), shut: true, star: head - jump >= STAR }, hop(0.65), { body: 7 }, { body: 0 }],
  ]
}

/** 칸 하나에 겹쳐 그린다. 색은 투명도를 곱해 쌓고, 마지막에 원래 캐릭터처럼 가장자리를 반투명 없이 끊는다 */
const cell = () => {
  const sum = new Float32Array(W * H * 4)
  return {
    lay: (d: Dots, dx: (x: number, y: number) => number, dy: (x: number, y: number) => number) => {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = spot(x, y)
          if (!d[i + 3]) continue
          const u = x + dx(x, y)
          const v = y + dy(x, y)
          if (u < 0 || u >= W || v < 0 || v >= H) continue
          const a = d[i + 3] / 255
          const o = spot(u, v)
          for (let c = 0; c < 3; c++) sum[o + c] = d[i + c] * a + sum[o + c] * (1 - a)
          sum[o + 3] = a + sum[o + 3] * (1 - a)
        }
      }
    },
    done: (): ImageData => {
      const img = new ImageData(W, H)
      for (let i = 0; i < sum.length; i += 4) {
        if (sum[i + 3] < 0.5) continue
        for (let c = 0; c < 3; c++) img.data[i + c] = sum[i + c] / sum[i + 3]
        img.data[i + 3] = 255
      }
      return img
    },
  }
}

interface Flat {
  legs: boolean
  d: Dots
}
const still = () => 0

const animate = (sheet: Ctx, open: Flat[], shut: Flat[], desk: Dots, star: Dots) => {
  const topOf = (d: Dots) => {
    let i = 3
    while (i < d.length && d[i] < 128) i += 4
    return Math.floor(i / 4 / W)
  }
  movesOf(Math.min(...open.map((l) => topOf(l.d)))).forEach((row, r) =>
    row.forEach((m, c) => {
      const { lean = NONE, side = 1, body, left = 0, right = 0, shift = 0 } = m
      const out = cell()
      for (const { legs, d } of m.shut ? shut : open) {
        if (legs) out.lay(d, () => shift, (x) => (x < W / 2 ? left : right))
        else out.lay(d, (_, y) => shift + side * (lean.find(([to]) => y <= to)?.[1] ?? 0), () => body)
      }
      if (r === 3) out.lay(desk, still, still)
      if (m.star) out.lay(star, still, still)
      sheet.putImageData(out.done(), c * W, r * H)
    }),
  )
}

/* ---------------- 밖에서 쓰는 것 ---------------- */

const dotsOf = async (src: string): Promise<Dots> => {
  const g = canvas(W, H)
  g.drawImage(await picture(src), 0, 0)
  return g.getImageData(0, 0, W, H).data
}

/** 꾸민 캐릭터의 동작 그림. 원래 캐릭터의 그림과 크기와 순서가 같다 */
export const dollSheet = async (ids: string[]): Promise<HTMLCanvasElement> => {
  const [open, shut, desk, star] = await Promise.all([compose(ids), compose(ids, true), dotsOf(deskSrc), dotsOf(starSrc)])
  const flat = open.map(({ legs, g }) => ({ legs, d: shrink(g) }))
  // 눈은 맨 앞 그림에 있다. 감은 그림은 그 한 장만 다르다
  const last = { legs: false, d: shrink(shut[shut.length - 1].g) }
  const g = canvas(W * COLS, H * ROWS)
  animate(g, flat, [...flat.slice(0, -1), last], desk, star)
  return g.canvas
}

const urls = memo<string>(24)
/** 동작 그림의 주소 (홈 섬의 여행자) */
export const dollSheetUrl = (ids: string[]): Promise<string> => urls(`sheet:${ids}`, async () => (await dollSheet(ids)).toDataURL())

/** 정면 그림에서 [왼쪽, 위, 너비, 높이]만 잘라 낸 주소. 칸의 점으로 적는다 */
const cut = async (ids: string[], x: number, y: number, w: number, h: number): Promise<string> => {
  const g = canvas(w * Q, h * Q)
  for (const l of await compose(ids)) g.drawImage(l.g.canvas, -x * Q, -y * Q)
  return g.canvas.toDataURL()
}
/** 정면 그림. assets/portraits.webp의 한 칸(84×126)과 같은 범위를 4배로 */
export const dollFrontUrl = (ids: string[]): Promise<string> => urls(`front:${ids}`, () => cut(ids, 8, 24, 84, 126))
/** 얼굴. ui/theme.css의 .head가 원래 캐릭터에서 보여 주는 범위와 같다 */
export const dollFaceUrl = (ids: string[]): Promise<string> => urls(`face:${ids}`, () => cut(ids, 24, 31, 52, 52))
