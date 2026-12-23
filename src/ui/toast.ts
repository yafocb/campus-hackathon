import { h } from './dom'
import { bookmark } from './focus'

/**
 * 누른 결과를 잠깐 알려 주는 한 줄. 화면을 다시 그려도 사라지지 않게 #app 밖에 둔다.
 * 화면을 읽어 주는 프로그램도 읽는다. undo를 넘기면 되돌리는 버튼이 함께 뜬다.
 * about을 넘기면 같은 것을 다시 알릴 때 먼저 뜬 줄이 사라져서, 이미 되돌린 일의 버튼이 남지 않는다.
 */
interface Row {
  el: HTMLElement
  /** 남은 시간(ms) */
  left: number
  undo: boolean
  /** 무엇에 대한 알림인지. 같은 것을 다시 알리면 먼저 것은 치운다 */
  about?: string
}

/** 두 줄까지만 쌓는다. 더 쌓이면 읽기도 전에 화면을 가린다 */
const MAX = 2
/** 이보다 좁은 화면에서는 새것 한 줄만 두고, 되돌릴 수 있는 줄만 함께 남긴다 */
const NARROW = 600
const TICK = 250

let rows: Row[] = []
let box: HTMLElement | null = null
let timer = 0

/** 저절로 뜬 알림. 같은 일을 화면이 직접 알리면 그것으로 바꾼다 */
let auto: Row | null = null
/** 이번에 누른 것을 화면이 이미 직접 알렸는지 */
let spoken = false

/** 화면 낭독기는 먼저 있던 자리에 새로 생긴 글만 읽는다. 그래서 앱을 열 때 빈 자리부터 만들어 둔다 */
export const readyToasts = (): HTMLElement =>
  (box ??= document.body.appendChild(h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'false' })))

const drop = (row: Row) => {
  rows = rows.filter((r) => r !== row)
  row.el.remove()
}

/** 마우스를 올리거나 버튼에 초점이 있는 동안, 다른 창을 보는 동안에는 시간이 가지 않는다 */
const tick = () => {
  const hover = matchMedia('(hover: hover)').matches && box!.matches(':hover')
  if (hover || document.hidden || box!.contains(document.activeElement)) return
  for (const row of rows) if ((row.left -= TICK) <= 0) drop(row)
  if (rows.length) return
  clearInterval(timer)
  timer = 0
}

/* ---------------- 띄울 자리 ---------------- */

export interface Spot {
  /** 화면 아래에서 몇 px 위인지, 가운데에서 옆으로 몇 px인지 */
  lift: number
  shift: number
}
export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/** 화면 아래쪽 여백과, 알림과 버튼 사이에 두는 틈 */
const EDGE = 20
const GAP = 4

/** b가 a에 덮이는 비율 */
const covered = (a: Rect, b: Rect): number => {
  const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left) + GAP
  const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top) + GAP
  return w > 0 && h > 0 ? (w * h) / (b.width * b.height) : 0
}

/**
 * 알림을 띄울 자리. 아래 가운데가 기본이고, 거기에 버튼이 있으면 아무것도 덮지 않는 가장 가까운 자리로 비킨다.
 * 그런 자리가 없으면 가장 적게 덮는 자리다.
 */
export const spotFor = (size: { width: number; height: number }, view: { width: number; height: number }, taken: Rect[]): Spot => {
  const side = Math.max(0, (view.width - size.width) / 2 - 16)
  const shifts = [0]
  for (let x = 20; x <= Math.min(side, 240); x += 20) shifts.push(-x, x)
  let best = { lift: EDGE, shift: 0 }
  let least = [Infinity, 0]
  for (let lift = EDGE; lift + size.height <= view.height * 0.92; lift += 4)
    for (const shift of shifts) {
      const at = { left: (view.width - size.width) / 2 + shift, top: view.height - lift - size.height, ...size }
      const far = lift + Math.abs(shift) / 2
      if (!least[0] && far >= least[1]) continue
      const cost = taken.reduce((sum, b) => sum + covered(at, b), 0)
      if (cost > least[0] || (cost === least[0] && far >= least[1])) continue
      best = { lift, shift }
      least = [cost, far]
    }
  return best
}

const BUTTONS = 'button, a, input, select, textarea, summary, label'
/** 버튼은 아니지만 통째로 비켜 가는 곳 */
const SOLID = '.dock, .window, .joystick, .hint'

/** 지금 눈에 보이는 것 가운데 덮으면 안 되는 것. 창이나 목록 밖으로 밀려나 가려진 것은 뺀다 */
const takenNow = (): Rect[] =>
  [...document.querySelectorAll<HTMLElement>(`#app :is(${BUTTONS}, ${SOLID}), #tags button`)].flatMap((el) => {
    const r = el.getBoundingClientRect()
    // 프로젝트 카드처럼 큰 버튼은 조금 덮여도 누르는 데 문제가 없다
    if (r.height > 80 && !el.matches(SOLID)) return []
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return top && el.contains(top) ? [r] : []
  })

const place = () => {
  const el = readyToasts()
  // 재는 동안 이미 떠 있는 알림이 그 아래 버튼을 가리지 않게 한다
  el.style.visibility = 'hidden'
  const { lift, shift } = spotFor({ width: el.offsetWidth, height: el.offsetHeight }, { width: innerWidth, height: innerHeight }, takenNow())
  el.style.visibility = ''
  el.style.bottom = `${lift}px`
  el.style.marginLeft = `${shift}px`
}

/** 알림이 떠 있는 채로 다른 화면에 갔으면, 새 화면의 버튼을 덮지 않는 자리로 옮긴다 */
export const placeToasts = (): void => {
  if (rows.length) place()
}

/* ---------------- 띄우기 ---------------- */

const show = (text: string, undo?: () => void, about?: string): Row => {
  const el = h('div', { class: 'toast' }, '<span></span>')
  el.querySelector('span')!.textContent = text
  const row: Row = { el, left: undo ? 7000 : 4000, undo: !!undo, about }
  if (undo) {
    const b = h('button', { class: 'link' }, '되돌리기')
    const back = bookmark()
    b.onclick = () => {
      drop(row)
      undo()
      back()
    }
    el.appendChild(b)
  }
  // 같은 말이 겹치면 새것만 남긴다. 되돌릴 수 있는 줄은 되도록 끝까지 둔다
  rows.filter((r) => (about && r.about === about) || (!r.undo && r.el.textContent === text)).forEach(drop)
  rows.push(row)
  readyToasts().appendChild(el)
  const plain = rows.slice(0, -1).filter((r) => !r.undo)
  if (innerWidth < NARROW) plain.forEach(drop)
  if (rows.length > MAX) drop(plain[0] ?? rows[0])
  place()
  timer ||= window.setInterval(tick, TICK)
  return row
}

export const toast = (text: string, undo?: () => void, about?: string): void => {
  if (auto) drop(auto)
  auto = null
  spoken = true
  setTimeout(() => (spoken = false))
  show(text, undo, about)
}

/** 활동 기록에서 저절로 뜨는 알림. 화면이 같은 일을 직접 알리면 자리를 내준다 (news.ts) */
export const autoToast = (text: string): void => {
  if (spoken) return
  const row = show(text)
  auto = row
  setTimeout(() => {
    if (auto === row) auto = null
  }, 600)
}
