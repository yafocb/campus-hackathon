import { h } from './dom'

/**
 * 자판이나 화면 낭독기로 쓰는 사람의 자리(초점)를 지킨다.
 * 누를 때마다 화면을 다시 그리기 때문에, 그대로 두면 초점이 매번 맨 위로 돌아간다.
 * 누르던 것이 다시 그려졌으면 같은 것으로, 사라졌으면 그다음 줄이나 묶음의 제목으로 보낸다.
 */

/** 누를 수 있는 것 하나의 생김새. 다시 그린 화면에서 같은 것을 찾는 데 쓴다 */
export interface Print {
  id: string
  /** 태그, name, data-* 값. 대개 이것만으로 알아본다 */
  key: string
  /** key에서 값을 뺀 것. 줄마다 하나씩 있는 같은 버튼을 찾는 데 쓴다 */
  kind: string
  text: string
  /** 들어 있는 묶음의 제목 */
  group: string
  /** 들어 있는 줄의 제목과, 묶음 안에서 몇 번째 줄인지. 줄 안에 있지 않으면 -1 */
  row: string
  at: number
}

const named = (p: Print) => p.key !== p.kind

const isSame = (a: Print, b: Print): boolean =>
  a.id || b.id ? a.id === b.id : a.key === b.key && a.row === b.row && (named(a) || a.text === b.text)

/** 다시 그린 화면에서 같은 것이 몇 번째인지. 없으면 -1 */
export const findSame = (was: Print, now: Print[]): number => {
  const hits = now.filter((p) => isSame(was, p))
  const near = hits.filter((p) => p.group === was.group)
  return now.indexOf(near.find((p) => p.at === was.at) ?? near[0] ?? hits[0])
}

/** 사라진 것 대신 갈 곳: 줄이 남아 있으면 그 줄, 아니면 같은 묶음에서 그 자리를 이어받은 줄. 줄이 없으면 -1 */
export const findNext = (was: Print, now: Print[]): number => {
  if (was.at < 0) return -1
  const list = now.filter((p) => p.group === was.group && p.at >= 0)
  const own = list.filter((p) => p.row && p.row === was.row)
  if (own.length) return now.indexOf(own[0])
  const after = list.filter((p) => p.at >= was.at)
  const at = after.length ? Math.min(...after.map((p) => p.at)) : Math.max(...list.map((p) => p.at))
  const row = list.filter((p) => p.at === at)
  return now.indexOf(row.find((p) => p.key === was.key) ?? row.find((p) => named(p) && p.kind === was.kind) ?? row[0])
}

export interface View {
  screen: string
  quest: string
  page: string
  panel: string | null
}

/** 화면이 바뀌었을 때 초점을 둘 곳. 앞의 것부터 찾는다. 그대로면 null, 일부러 건드리지 않을 3D 공간이면 빈 목록 */
export const landing = (was: View | null, now: View): string[] | null => {
  if (!was) return null
  if (was.screen !== now.screen || (now.screen === 'project' && was.quest !== now.quest))
    return now.screen === 'workspace' ? [] : ['h1', 'h2', '.isles']
  if (now.screen === 'workspace' && was.panel !== now.panel)
    return now.panel ? ['.window [data-first]', '.window h2'] : [`.dock [data-tab=${was.panel}]`]
  if (now.screen === 'project' && was.page !== now.page) return ['.tabs [aria-selected=true]']
  return null
}

/* ---------------- 화면에서 읽기 ---------------- */

const CONTROLS = 'a[href], button, input, select, textarea, summary, [tabindex="0"]'
const ROWS = 'li, .task, .plan-task, .member, .lane'
const GROUPS = 'section, .sub, .topic, .card, fieldset, details, .window'
const HEADS = 'h1, h2, h3, h4, h5, legend, summary, .sub-head b'

const textOf = (el: Element | null | undefined) => (el?.getAttribute('aria-label') ?? el?.textContent ?? '').replace(/\s+/g, ' ').trim()

/** 줄의 제목. 뒤에 붙었다 떨어지는 표시(지금, 개수)는 빼고 읽는다 */
const rowTitle = (row: Element): string => {
  const el = row.querySelector('.title, b, .grow, .link')
  const first = el?.firstChild
  return (first instanceof Text && first.data.trim()) || textOf(el)
}

/** 가장 가까운 제목 있는 묶음과 그 제목 */
const groupOf = (el: Element, root: Element): [Element | null, string] => {
  for (let g = el.closest(GROUPS); g && root.contains(g); g = g.parentElement?.closest(GROUPS) ?? null) {
    const head = g.querySelector(HEADS)
    if (head) return [g, textOf(head)]
  }
  return [null, '']
}

const printOf = (el: HTMLElement, root: Element): Print => {
  const [group, title] = groupOf(el, root)
  const row = el.closest(ROWS)
  const input = el instanceof HTMLInputElement ? (/checkbox|radio/.test(el.type) ? el.value : el.placeholder) : ''
  const kind = [el.tagName, el.getAttribute('type') ?? '', ...Object.keys(el.dataset).sort()].join(' ')
  const values = [el.getAttribute('name') ?? '', ...Object.keys(el.dataset).sort().map((k) => el.dataset[k])].filter((x) => !!x)
  return {
    id: el.id,
    kind,
    key: values.length ? `${kind} = ${values.join(' ')}` : kind,
    text: textOf(el) || input,
    group: title,
    row: row ? rowTitle(row) : '',
    at: row && group ? [...group.querySelectorAll(ROWS)].indexOf(row) : -1,
  }
}

const controls = (root: Element) => [...root.querySelectorAll<HTMLElement>(CONTROLS)]
const usable = (el: HTMLElement) => !el.matches(':disabled') && (el.checkVisibility?.({ visibilityProperty: true }) ?? el.getClientRects().length > 0)

/* ---------------- 초점 돌려놓기 ---------------- */

type Field = HTMLInputElement | HTMLTextAreaElement
const isField = (el: Element): el is Field => el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.selectionStart !== null)

interface Held {
  el: HTMLElement
  was: Print
  /** 그때 화면에 있던 것 모두와 그중 몇 번째였는지. 묶음째 사라졌을 때 가까운 것을 찾는다 */
  order: Print[]
  scroll: number
}

let held: Held | null = null
let app: HTMLElement
/** 마지막으로 누른 것이 자판이나 화면 낭독기인지. 마우스로 누른 사람의 초점은 다른 버튼으로 옮기지 않는다 */
let byKeys = false
/** 지금 무언가를 누른 결과로 다시 그리는 중인지. 아니면 뒤에서 저절로 다시 그린 것이라 적던 글을 살린다 */
let acting = false
let seen: View | null = null

const hold = (el: HTMLElement) => {
  held = { el, was: printOf(el, app), order: controls(app).map((c) => printOf(c, app)), scroll: 0 }
}

const focusOn = (el: HTMLElement) => {
  if (!el.matches(CONTROLS)) el.tabIndex = -1
  el.focus({ preventScroll: true })
  if (el.matches(':focus-visible')) el.scrollIntoView({ block: 'nearest' })
}

/** 같은 칸이면 적던 글과 커서까지 되살린다 */
const resume = (el: HTMLElement, { el: old, scroll }: Held) => {
  if (!isField(el) || !isField(old)) return focusOn(el)
  if (!acting && old.value !== old.defaultValue && el.value === el.defaultValue) el.value = old.value
  focusOn(el)
  el.setSelectionRange(old.selectionStart, old.selectionEnd, old.selectionDirection ?? 'none')
  el.scrollTop = scroll
}

const restore = (kept: Held) => {
  held = null
  const { was, order } = kept
  const list = controls(app).filter(usable)
  const now = list.map((c) => printOf(c, app))
  const to = (i: number) => (i < 0 ? undefined : list[i])

  const same = to(findSame(was, now))
  if (same) return resume(same, kept)
  const next = byKeys && to(findNext(was, now))
  if (next) return focusOn(next)
  const head = [...app.querySelectorAll<HTMLElement>(HEADS)].find((x) => !!was.group && textOf(x) === was.group)
  if (head) return focusOn(head)
  // 묶음째 사라졌으면 같은 작업을 다룬 줄로, 그것도 없으면 바로 뒤나 앞에 있던 것으로 간다
  if (byKeys) {
    const at = order.findIndex((p) => p.key === was.key && p.row === was.row && p.group === was.group && p.text === was.text)
    const near = to(now.findIndex((p) => !!was.row && p.row === was.row))
      ?? [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0)).reverse()].map((p) => to(findSame(p, now))).find((x) => !!x)
    if (near) return focusOn(near)
  }
  const title = app.querySelector<HTMLElement>('h1, h2')
  if (title) focusOn(title)
}

/** 초점 자리를 적어 두었다가 나중에 돌아온다. 알림의 [되돌리기]처럼 화면 밖을 누른 뒤에 쓴다 */
export const bookmark = (): (() => void) => {
  const kept = held
  return () => {
    if (kept && !app.contains(document.activeElement)) restore(kept)
  }
}

/* ---------------- 본문으로 건너뛰기 ---------------- */

let skipLink: HTMLAnchorElement

/** 다시 그릴 때마다 부른다. 화면이 바뀌었으면 새 제목으로, 3D의 창을 여닫았으면 그 창이나 메뉴로 초점을 옮긴다 */
export const land = (now: View) => {
  const to = landing(seen, now)
  seen = now
  skipLink.hidden = !app.querySelector('.home')
  if (!to) return
  held = null
  const el = to.map((q) => app.querySelector<HTMLElement>(q)).find((x) => !!x)
  if (el) focusOn(el)
}

/** 앱을 열 때 한 번. 어디서 다시 그리든 초점이 있던 것이 사라지면 돌려놓는다 */
export const watchFocus = (root: HTMLElement) => {
  app = root
  skipLink = h('a', { class: 'skip', href: '#main' }, '본문으로 건너뛰기')
  // 주소의 #은 화면을 가리키는 데 쓰고 있어서, 링크를 따라가지 않고 초점만 옮긴다
  skipLink.onclick = (e) => {
    e.preventDefault()
    const title = app.querySelector<HTMLElement>('h1, h2')
    if (title) focusOn(title)
  }
  document.body.prepend(skipLink)

  root.addEventListener('focusin', (e) => hold(e.target as HTMLElement))
  root.addEventListener('focusout', (e) => {
    // 지워져서 잃은 것인지 일부러 떠난 것인지는 조금 뒤에야 알 수 있다
    setTimeout(() => {
      if (held?.el === e.target && held?.el.isConnected && document.activeElement !== held.el) held = null
    })
  })
  root.addEventListener('scroll', (e) => {
    if (held && e.target === held.el) held.scroll = held.el.scrollTop
  }, true)
  for (const type of ['click', 'submit', 'change'])
    addEventListener(type, (e) => {
      // 자판이나 화면 낭독기로 누르면 누른 횟수가 0이다
      if (e.type === 'click') byKeys = (e as MouseEvent).detail === 0
      acting = true
      setTimeout(() => (acting = false))
    }, true)
  addEventListener('keydown', (e) => {
    // 누르고 있는 Enter가 새로 초점을 받은 다음 버튼까지 누르지 않게
    if (e.repeat && e.key === 'Enter' && (e.target as HTMLElement).closest?.('button, a, summary')) e.preventDefault()
  }, true)
  new MutationObserver(() => {
    if (held && !held.el.isConnected && (!document.activeElement || document.activeElement === document.body)) restore(held)
  }).observe(root, { childList: true, subtree: true })
}
