import { known, type Catalog, type DollPart } from '../core/doll'
import starSrc from '../assets/doll/star.webp'
import { animate, canvas, CH, CW, Q, W, type Ctx, type Pair, type Pieces, type Point } from './dollRig'
import { makeBreather, type Breather } from './breathe'

/*
 * 카탈로그 파츠를 겹쳐 꾸민 캐릭터 그림을 만든다. 3D가 아니라 원래 캐릭터와 같은 동작 시트(가로 8칸, 세로 6줄)다.
 *
 * 파츠 그림은 고치지 않는다. 카탈로그의 자리(draw)와 쌓는 순서를 그대로 쓰되,
 *  - 머리와 몸의 비율을 원래 캐릭터에 맞추고
 *  - 헤드셋과 마법사 모자처럼 머리에 맞지 않던 것은 크기와 위치만 맞추고
 *  - 모자에 눌린 머리카락은 가린다.
 * 동작은 dollRig.ts가 만든다. 여기서는 파츠를 관절에 맞춰 조각으로 나눠 넘긴다.
 */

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

/** 머리와 함께 움직이는 것 */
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

/** 고른 파츠를 뒤에서 앞으로 늘어놓고 그림을 읽어 둔다 */
const setOut = async (ids: string[]) => {
  const c = await catalog()
  const find = (id: string) => c.parts.find((p) => p.id === id)
  const list = ids
    .map(find)
    .filter((p) => p !== undefined)
    .sort((a, b) => a.draw[4] - b.draw[4])
  const asleep = find(ASLEEP)!
  // 옷을 입으면 맨몸 그림이 빠진다. 팔을 들 때 보일 손과 치마 밑의 다리는 같은 피부색의 맨몸에서 빌린다
  const tone = (p: DollPart) => p.id.split('-')[2]
  const palms = list.find((p) => p.slot === 'hands')
  const bare = palms && c.parts.find((p) => p.slot === 'body' && tone(p) === tone(palms))
  const images = new Map(await Promise.all([...list, asleep, ...(bare ? [bare] : [])].map(async (p) => [p.id, await picture(ROOT + p.file)] as const)))
  const draw = (g: Ctx, p: DollPart) => put(g, images.get(p.id)!, p)
  return { body: list.filter((p) => !onHead(p)), face: list.filter(onHead), asleep, bare, draw, dyes: c.parts.filter((p) => p.slot === 'dye') }
}
type Laid = Awaited<ReturnType<typeof setOut>>

/** 머리에 붙은 것을 모두 겹친 그림 */
const headOf = ({ face, asleep, draw, dyes }: Laid, shut: boolean): Ctx => {
  const out = canvas(CW, CH)
  const hat = face.find((p) => p.slot === 'headwear')
  const style = face.find((p) => p.slot === 'hair')
  const color = face.find((p) => p.slot === 'dye')

  const cap = canvas(CW, CH)
  if (hat) {
    draw(cap, hat)
    const inside = INSIDE[hat.id]
    if (inside) {
      const path = new Path2D()
      inside.forEach(([x, y]) => path.lineTo(headX(x, FIT[hat.id]), headY(y, FIT[hat.id])))
      path.closePath()
      out.save()
      out.clip(path)
      out.drawImage(cap.canvas, 0, 0)
      out.restore()
      cap.globalCompositeOperation = 'destination-out'
      cap.fill(path)
      cap.globalCompositeOperation = 'source-over'
    }
  }
  const hair = canvas(CW, CH)
  if (style ?? color) {
    draw(hair, (style ?? color)!)
    if (style && color) dye(hair, dyes.indexOf(color))
    if (hat) press(hair, cap, hat)
  }

  const blink = shut && !face.some((p) => p.slot === 'expression' && NO_BLINK.test(p.id))
  const eyesEnd = Math.round(headY(EYES_END))
  const part = (p: DollPart, from: number, to: number) => {
    out.save()
    out.beginPath()
    out.rect(0, from, CW, to - from)
    out.clip()
    draw(out, p)
    out.restore()
  }
  let combed = false
  for (const p of face) {
    if (p === hat) out.drawImage(cap.canvas, 0, 0)
    else if (p === style || p === color) {
      if (!combed) out.drawImage(hair.canvas, 0, 0)
      combed = true
    } else if (blink && (p.slot === 'eyes' || p.slot === 'expression')) {
      part(asleep, 0, eyesEnd)
      if (p.slot === 'expression') part(p, eyesEnd, CH)
    } else draw(out, p)
  }
  return out
}

/* ---------------- 조각내기 ---------------- */

/** 맨몸 그림에서 팔이 끝나고 다리만 남는 줄 */
const ARMS_END = 390
const isSkirt = (p: DollPart) => p.id.endsWith('robe-skirt')
const isLegs = (p: DollPart) => p.slot === 'shoes' || (p.slot === 'bottom' && !isSkirt(p))

const points = (list: string): Point[] => list.split(' ').map((p) => p.split(',').map(Number) as Point)
const mirror = (list: Point[]): Point[] => list.map(([x, y]) => [2 * MID - x, y])
/** 몸 쪽 카탈로그 좌표를 잇는다 */
const trace = (path: Path2D, list: Point[]) => {
  list.forEach(([x, y]) => path.lineTo(bodyX(x), bodyY(y)))
  return path
}

/** 소매와 몸통이 만나는 선 [왼쪽, 오른쪽]. 상의 그림의 외곽선을 따라간다 */
const SEAM: Record<string, Pair<string>> = {
  'fantasy-ranger-top-leaf-cape': ['171,304 180,304 182,302 187,302 194,304 211,305 213,307 214,312 211,314 210,317 206,321 205,326 202,330 202,341 200,346', '341,304 337,303 330,304 328,302 324,302 315,302 314,304 297,304 296,304 296,308 298,310 298,312 307,324 308,338 311,342 311,346 312,347'],
  'fantasy-alchemist-top-star-mantle': ['196,290 198,286 205,286 213,290 220,292 226,292 227,294 227,299 225,301 225,306 222,310 222,320 219,325 218,332 215,338 215,344 210,348 210,350 211,352', '316,290 316,288 312,285 310,285 306,288 302,288 296,292 288,292 285,296 285,304 288,309 290,324 292,326 292,330 295,332 296,340 301,349 301,352'],
  'campus-varsity-top-mint-varsity': ['200,273 208,275 213,282 214,286 217,290 218,293 218,308 214,311 212,324 208,328 207,345 204,349 204,368 202,370', '312,273 304,276 301,280 298,288 296,290 296,308 300,311 300,316 302,318 302,324 304,327 305,336 308,340 308,369 310,371'],
  'campus-bunny-top-bunny-hoodie': ['199,284 208,284 214,290 216,294 216,308 215,312 214,314 214,328 212,332 206,338 205,358 203,364', '313,284 312,282 304,282 296,290 298,326 298,332 302,336 302,340 306,344 306,357 308,360 309,364'],
  'steam-mechanic-top-bib-shirt': ['206,268 208,270 212,271 216,279 216,284 218,286 218,292 219,293 219,298 218,298 218,307 219,308 218,332 216,334 215,352 212,358 211,362 208,366 208,372', '306,268 302,274 300,280 298,282 296,292 294,294 294,311 294,329 296,334 298,352 302,358 303,372 304,373'],
  'steam-pilot-top-flight-coat': ['206,275 214,282 214,285 216,287 216,302 218,304 218,317 217,318 217,324 214,328 214,336 210,339 210,346 207,351 202,366', '307,275 300,282 299,286 299,292 298,294 297,299 297,318 300,325 300,330 304,336 304,342 309,356 312,362 312,364 310,366'],
  'cyber-runner-top-tech-bomber': ['210,271 214,272 219,279 218,307 218,308 218,315 216,317 216,328 213,330 210,339 210,355 204,361 204,364', '303,271 298,272 296,274 291,284 291,292 294,294 294,308 298,319 298,328 300,330 300,336 302,338 302,352 308,361 308,364'],
  'cyber-neon-top-pink-poncho': ['216,272 216,275 218,277 218,298 220,300 220,305 216,311 216,320 213,325 208,330 208,336 204,342', '296,272 294,274 294,281 293,286 292,288 292,298 294,302 294,310 296,315 298,317 299,328 302,332 303,337 308,342'],
  'orbital-astronaut-top-space-jacket': ['208,274 210,276 216,278 220,284 222,290 223,292 223,308 220,311 220,314 218,316 218,320 216,324 216,336 214,343 212,358 208,367 202,372 202,378', '304,274 297,278 292,286 292,288 290,290 290,305 291,309 293,311 294,318 296,321 296,342 298,344 298,352 301,356 304,366 312,374 312,376 310,379'],
  'orbital-technician-top-utility-jacket': ['206,271 207,270 214,270 220,275 222,280 222,290 216,298 216,315 214,317 214,349 212,354 210,358 210,364 204,370 205,376', '306,271 297,270 292,274 290,280 290,288 292,297 294,299 296,314 297,316 297,344 298,345 299,354 304,364 309,370 309,374 307,376'],
}
/** 소매 밑에 옷자락이 있는 상의는, 선의 끝에서 바깥으로 나가는 길을 적는다 (왼쪽). 없으면 바로 아래로 내려간다 */
const CUFF: Record<string, string> = {
  'fantasy-ranger-top-leaf-cape': '150,348',
  'fantasy-alchemist-top-star-mantle': '198,349 186,346 160,342',
  'cyber-neon-top-pink-poncho': '196,346 182,343 172,340 150,338',
}
/** 소매 끝에서 손이 얼마나 나와 있는지에 따라 더 내미는 점 */
const SLIDE: Record<string, number> = { 'fantasy-ranger-top-leaf-cape': 0, 'fantasy-alchemist-top-star-mantle': 0, 'cyber-neon-top-pink-poncho': 0 }
/** 망토에 가려 어깨가 없는 소매. 이 줄의 천을 어깨까지 늘인다 */
const FROM: Record<string, number> = { 'fantasy-ranger-top-leaf-cape': 9.5, 'fantasy-alchemist-top-star-mantle': 5.5 }

/** 소매를 떼고 나면 옷자락 옆에 남는 자투리 (왼쪽). 이 선의 바깥을 지운다 */
const TRIM: Record<string, string> = {
  'fantasy-alchemist-top-star-mantle': '215,338 207,349 196,355 184,362',
  'cyber-neon-top-pink-poncho': '207,336 200,354 193,368 196,384',
}
/** 어깨를 덮는 망토의 아랫선 (왼쪽 끝에서 가운데로). 팔은 이 밑에서 나온다 */
const CAPE: Record<string, string> = {
  'fantasy-ranger-top-leaf-cape': '172,304 213,304 232,298 250,288 256,286',
  'fantasy-alchemist-top-star-mantle': '191,288 205,288 220,292 228,290 246,278 256,281',
}

/** 기계 팔이 팔꿈치에서 굽는 가장 큰 각도 */
const MECH_BEND = 40
const REACH: Record<string, Pieces['reach']> = {
  'fantasy-ranger-top-leaf-cape': [[-6, 4], [-4, 1]],
  'fantasy-alchemist-top-star-mantle': [[0, 0], [5, -4]],
}

/** 맨몸 그림의 팔(왼쪽): 손까지, 반소매까지 */
const BARE_ARM = points('150,310 212,310 212,330 207,345 202,362 198,376 195,392 150,392')
const SHORT_SLEEVE = points('150,268 205,266 218,272 222,284 222,322 214,331 210,345 205,362 201,376 198,392 150,392')
/** 벌어진 팔을 가로지르는 선의 기울기 */
const ACROSS = 0.37
/** 맨몸 그림의 바지와 신발이 시작하는 줄 */
const SHORTS = 361
const SOCKS = 443

const dissect = async (laid: Laid, breathe: Breather = async () => {}): Promise<Pieces> => {
  const { body, bare, draw } = laid
  const sheet = () => canvas(CW, CH)
  const pair = (): Pair<Ctx> => [sheet(), sheet()]
  const only = (g: Ctx, path: Path2D, p: DollPart) => {
    g.save()
    g.clip(path)
    draw(g, p)
    g.restore()
  }
  /** 잘린 곳에 외곽선을 넣는다 */
  const edge = (g: Ctx, line: Path2D) => {
    g.save()
    g.globalCompositeOperation = 'source-atop'
    g.strokeStyle = 'rgba(24, 12, 34, .72)'
    g.lineWidth = 1.7 * Q
    g.lineJoin = 'round'
    g.stroke(line)
    g.restore()
  }
  const box = (x0: number, y0: number, x1: number, y1: number, round = 0) => {
    const path = new Path2D()
    path.roundRect(bodyX(x0), bodyY(y0), bodyX(x1) - bodyX(x0), bodyY(y1) - bodyY(y0), [round * Q, round * Q, 0, 0])
    return path
  }
  /** 다리 한쪽. 골반 쪽은 둥글다 */
  const halves: Pair<Path2D> = [box(150, 350, MID, 470, 8), box(MID, 350, 362, 470, 8)]

  const pack = sheet()
  const torso = sheet()
  const hips = sheet()
  const held = sheet()
  const palms = pair()
  const hands = pair()
  const sleeves = pair()
  const legs = pair()
  const shoes = pair()
  const top = body.find((p) => p.slot === 'top')
  const name = top?.id ?? ''
  const slide = top ? SLIDE[name] ?? 3.5 : 0
  let cape: Pair<Ctx> | undefined
  let hood: Pair<Ctx> | undefined
  let stiff: number | undefined
  const skirt = body.some((p) => p.slot === 'bottom' && isSkirt(p))

  /** 맨몸 그림에서 팔이 있는 자리와, 팔이 몸에 닿는 선 */
  const sides = [SHORT_SLEEVE, mirror(SHORT_SLEEVE)]
  const arms = sides.map((l) => trace(new Path2D(), l))
  const inner = sides.map((l) => trace(new Path2D(), l.slice(1, -1)))
  const armless = (g: Ctx) => {
    g.globalCompositeOperation = 'destination-out'
    arms.forEach((a) => g.fill(a))
    g.globalCompositeOperation = 'source-over'
    inner.forEach((l) => edge(g, l))
  }
  const bareLeg = (g: Ctx, i: number, p: DollPart) => {
    only(g, box(i ? MID : 185, SHORTS + 4, i ? 327 : MID, SOCKS + 6, 6), p)
    armless(g)
  }

  for (const p of body) {
    if (p.draw[4] < 10) draw(pack, p)
    else if (p.slot === 'body') {
      only(torso, box(150, 230, 362, SHORTS + 3), p)
      armless(torso)
      only(hips, box(194, SHORTS, 318, 392), p)
      armless(hips)
      sleeves.forEach((g, i) => {
        only(g, arms[i], p)
        edge(g, inner[i])
      })
      legs.forEach((g, i) => bareLeg(g, i, p))
      shoes.forEach((g, i) => only(g, box(i ? MID : 150, SOCKS, i ? 362 : MID, 520), p))
    } else if (p.slot === 'hands') palms.forEach((g, i) => only(g, box(i ? MID : 150, 330, i ? 362 : MID, 400), p))
    else if (p.slot === 'bottom') {
      if (isSkirt(p)) draw(hips, p)
      else {
        legs.forEach((g, i) => {
          only(g, halves[i], p)
          edge(g, trace(new Path2D(), [[MID, 350], [MID, 405]]))
        })
        const seat = trace(new Path2D(), [[150, 340], [150, 388], [205, 389]])
        seat.quadraticCurveTo(bodyX(MID), bodyY(406), bodyX(307), bodyY(389))
        only(hips, trace(seat, [[362, 388], [362, 340]]), p)
      }
    } else if (p.slot === 'shoes') shoes.forEach((g, i) => only(g, i ? box(MID, 400, 362, 520) : box(150, 400, MID, 520), p))
    else if (p === top) {
      draw(torso, p)
      const seam = SEAM[p.id]
      if (seam) {
        ;([0, 1] as const).forEach((i) => {
          const line = points(seam[i])
          const last = line[line.length - 1]
          const cuff = points(CUFF[p.id] ?? '')
          const out: Point[] = !CUFF[p.id] ? [[last[0], 394]] : i ? mirror(cuff) : cuff
          const path = trace(new Path2D(), [...line, ...out, [i ? 380 : 132, out[out.length - 1][1]], [i ? 380 : 132, line[0][1]]])
          only(sleeves[i], path, p)
          torso.globalCompositeOperation = 'destination-out'
          torso.fill(path)
          torso.globalCompositeOperation = 'source-over'
          const cut = trace(new Path2D(), line)
          edge(sleeves[i], cut)
          edge(torso, cut)
          if (TRIM[name]) {
            const rest = i ? mirror(points(TRIM[name])) : points(TRIM[name])
            const far = i ? 380 : 132
            torso.globalCompositeOperation = 'destination-out'
            torso.fill(trace(new Path2D(), [...rest, [far, rest[rest.length - 1][1]], [far, rest[0][1]]]))
            torso.globalCompositeOperation = 'source-over'
            edge(torso, trace(new Path2D(), rest))
          }
        })
      }
      if (CAPE[name]) {
        const low = points(CAPE[name])
        const wing: Point[] = [[MID, 230], [low[0][0], 230], ...low]
        const paths = [wing, mirror(wing)].map((l) => trace(new Path2D(), l))
        cape = pair()
        hood = pair()
        cape.forEach((g, i) => only(g, paths[i], p))
        hood.forEach((g, i) => g.fill(paths[i]))
      }
    } else if (p.id.endsWith('-scroll')) draw(held, p)
    else if (p.id.endsWith('-mech-arm')) {
      draw(sleeves[1], p)
      stiff = MECH_BEND
    } else draw(torso, p)
    await breathe() // 파츠 하나 조각낼 때마다 (시간이 찼으면) 숨을 돌린다
  }
  if (bare) {
    // 소매보다 굵은 맨팔이 비치지 않게 소맷부리 바로 위부터만 쓴다
    const seam = SEAM[name]
    hands.forEach((g, i) => {
      const arm = i ? mirror(BARE_ARM) : BARE_ARM
      g.save()
      if (seam) {
        const [x, y] = points(seam[i]).pop()!
        const cuff = (at: number): Point => [at, y - 8 - slide / BODY_Y + (at - x) * (i ? -ACROSS : ACROSS)]
        g.clip(trace(new Path2D(), [cuff(132), cuff(380), [380, 400], [132, 400]]))
      }
      only(g, trace(new Path2D(), arm), bare)
      g.restore()
      edge(g, trace(new Path2D(), arm.slice(1, 7)))
    })
    if (skirt) legs.forEach((g, i) => bareLeg(g, i, bare))
  }

  /* 가만히 서 있는 그림은 조각내지 않고 카탈로그의 순서대로 겹친다 */
  const still: Pieces['still'] = []
  const on = (l: boolean): Ctx => {
    const last = still[still.length - 1]
    if (last?.legs === l) return last.g
    const g = sheet()
    still.push({ legs: l, g })
    return g
  }
  const whole = (from: number, to: number) => {
    const path = new Path2D()
    path.rect(0, from, CW, to - from)
    return path
  }
  const line = Math.round(bodyY(ARMS_END))
  await breathe()
  for (const p of body) {
    if (p.slot === 'body') {
      only(on(false), whole(0, line), p)
      only(on(true), whole(line, CH), p)
    } else draw(on(isLegs(p)), p)
  }
  await breathe()
  const head: Pair<Ctx> = [headOf(laid, false), headOf(laid, true)]
  still.push({ legs: false, g: head[0] })

  return { still, pack, torso, hips, head, palms, hands, sleeves, held, legs, shoes, slide, from: FROM[name] ?? -99, cape, hood, stiff, reach: REACH[name] ?? [[0, 0], [0, 0]] }
}

/* ---------------- 밖에서 쓰는 것 ---------------- */

/** 꾸민 캐릭터의 동작 그림. 원래 캐릭터의 그림과 크기와 순서가 같다.
 * 조각내기·관절 돌리기·48칸 그리기를 8ms마다 끊어 그려, 한 사람이 들어와도 화면이 멈칫하지 않게 한다.
 * (조각내는 캔버스도, 48칸을 담는 캔버스도 모두 이 호출 안에서만 새로 만들어 쓰므로,
 *  중간에 쉬어 여러 사람의 그림 만들기가 섞여도 서로의 그림을 건드리지 않는다.) */
export const dollSheet = async (ids: string[]): Promise<HTMLCanvasElement> => {
  const [laid, star] = await Promise.all([setOut(ids), picture(starSrc)])
  const breathe = makeBreather()
  const pieces = await dissect(laid, breathe) // 조각내기도 8ms마다 끊는다
  return animate(pieces, star, breathe) // 이어서 48칸을 끊어 그린다

}

const urls = memo<string>(24)
/** 동작 그림의 주소 (홈 섬의 여행자) */
export const dollSheetUrl = (ids: string[]): Promise<string> => urls(`sheet:${ids}`, async () => (await dollSheet(ids)).toDataURL())

/** 몸(기본 옷·상의·하의·신발) 자리에 실제로 그릴 파츠가 하나라도 있는지.
 * 다른 사람에게서 받은 겉모습이 이상한 값뿐이면 false → 투명한 사람 대신 기본 옷으로 그리게 한다 */
const DRESSABLE = new Set(['body', 'top', 'bottom', 'shoes'])
export const canDress = async (ids: string[]): Promise<boolean> => {
  const c = await catalog()
  return known(c, ids).some((id) => DRESSABLE.has(c.parts.find((p) => p.id === id)!.slot))
}

/** 정면 그림에서 [왼쪽, 위, 너비, 높이]만 잘라 낸 주소. 칸의 점으로 적는다 */
const cut = async (ids: string[], x: number, y: number, w: number, h: number): Promise<string> => {
  const laid = await setOut(ids)
  const g = canvas(w * Q, h * Q)
  g.translate(-x * Q, -y * Q)
  for (const p of laid.body) laid.draw(g, p)
  g.drawImage(headOf(laid, false).canvas, 0, 0)
  return g.canvas.toDataURL()
}
/** 정면 그림. assets/portraits.webp의 한 칸(84×126)과 같은 범위를 4배로 */
export const dollFrontUrl = (ids: string[]): Promise<string> => urls(`front:${ids}`, () => cut(ids, 8, 24, 84, 126))
/** 얼굴. ui/theme.css의 .head가 원래 캐릭터에서 보여 주는 범위와 같다 */
export const dollFaceUrl = (ids: string[]): Promise<string> => urls(`face:${ids}`, () => cut(ids, 24, 31, 52, 52))
