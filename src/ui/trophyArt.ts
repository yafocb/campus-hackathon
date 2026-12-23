/**
 * 트로피 파츠를 겹쳐 투명한 96×96 그림을 만든다.
 * 획득 장면(trophyReveal.ts)과 받은 트로피 목록(growth.ts)이 같은 함수를 쓴다.
 * 나중에 방에 트로피를 놓는 작업도 trophyCanvas()를 그대로 쓰면 된다.
 * 파츠 그림은 하나의 무손실 시트(8열 × 5줄, 한 칸 96px)에 들어 있어 따로 불러오지 않는다.
 */
import { drawOrder, partName, TROPHY_SLOTS } from '../core/trophy'
import type { Trophy } from '../core/growth'
import sheetUrl from '../assets/trophy/sheet.png'

/** 파츠 한 칸의 크기(픽셀). 완성 그림도 이 정사각형이다 */
export const TROPHY_SIZE = 96

let sheetPromise: Promise<HTMLImageElement> | undefined

/** 파츠 시트를 한 번만 읽어 둔다 */
export const loadTrophySheet = (): Promise<HTMLImageElement> =>
  (sheetPromise ??= (async () => {
    const img = new Image()
    img.src = sheetUrl
    await img.decode()
    return img
  })().catch((e) => {
    sheetPromise = undefined
    throw e
  }))

/** 투명 캔버스 하나 */
const makeCanvas = (px: number): HTMLCanvasElement => {
  const c = document.createElement('canvas')
  c.width = c.height = px
  return c
}

/** 시트에서 파츠 칸을 캔버스에 그린다. 배율만큼 또렷하게(픽셀 보간 끔) 그린다 */
export const drawPart = (ctx: CanvasRenderingContext2D, sheet: HTMLImageElement, part: { row: number; col: number }, scale: number, dx = 0, dy = 0): void => {
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(
    sheet,
    part.col * TROPHY_SIZE, part.row * TROPHY_SIZE, TROPHY_SIZE, TROPHY_SIZE,
    dx * scale, dy * scale, TROPHY_SIZE * scale, TROPHY_SIZE * scale,
  )
}

/**
 * 파츠 id 5개로 완성 그림을 그린다. scale은 96의 정수배로 키우는 배수.
 * 받침대 → 손잡이 → 컵 → 문장 → 꼭대기 순서로 겹친다.
 */
export const renderTrophyParts = async (parts: readonly string[], scale = 1): Promise<HTMLCanvasElement> => {
  const sheet = await loadTrophySheet()
  const canvas = makeCanvas(TROPHY_SIZE * scale)
  const ctx = canvas.getContext('2d')!
  for (const part of drawOrder([...parts])) drawPart(ctx, sheet, part, scale)
  return canvas
}

/** 트로피 기록을 받아 완성 그림을 돌려준다. 방에 놓는 작업이 이어받을 함수 */
export const trophyCanvas = (trophy: Pick<Trophy, 'parts'>, scale = 1): Promise<HTMLCanvasElement> =>
  renderTrophyParts(trophy.parts ?? [], scale)

/** 대체 텍스트: 카탈로그의 파츠 이름들 */
export const trophyAlt = (parts: readonly string[] | undefined): string => {
  const names = (parts ?? []).map(partName).filter(Boolean)
  return names.length === TROPHY_SLOTS.length ? `트로피: ${names.join(' · ')}` : '트로피'
}

const urls = new Map<string, Promise<string>>()

/** <img>에 바로 넣을 주소. 같은 조합·배율은 한 번만 그린다 */
export const trophyUrl = (parts: readonly string[] | undefined, scale = 1): Promise<string> => {
  const key = `${scale}:${(parts ?? []).join(',')}`
  let p = urls.get(key)
  if (!p) {
    p = renderTrophyParts(parts ?? [], scale).then((c) => c.toDataURL())
    p.catch(() => urls.delete(key))
    urls.set(key, p)
  }
  return p
}
