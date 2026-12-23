import { h } from './dom'
import type { TaWindow } from './taWindow'
import type { TaMode } from '../ta/contract'
import type { WorldId } from '../core/worlds'
import { emit, me, quest, setPanel, state, subscribe, worldHere } from '../state/store'
import type { AppState } from '../state/types'

/**
 * 조교 컨트롤러 (가벼운 부분만 첫 화면 번들에 둔다).
 * 창·그림·규칙 엔진 등 무거운 코드와 카탈로그는 창을 처음 열 때 지연 로딩한다.
 * 여는 버튼과 단축키 T로 열고, Esc로 조교 창만 닫는다. 내 방·섬·대시보드에는 두지 않는다.
 */

let open = false
let current: TaWindow | null = null
let pending: { tab: TaMode; target?: string } | null = null
let token = 0
let justOpened = false
let focusOpenBtn = false

export const isTaOpen = () => open

export const openTa = (tab: TaMode = 'review', target?: string) => {
  pending = { tab, target }
  if (!open) {
    open = true
    justOpened = true
    emit()
  } else {
    current?.focus(tab, target)
  }
}

export const closeTa = () => {
  if (!open) return
  open = false
  current?.destroy()
  current = null
  focusOpenBtn = true
  emit()
}

export const toggleTa = () => (open ? closeTa() : openTa())

/* ---- 인용을 누르면 조교 창을 닫고 그 자료 자리로 옮겨 잠깐 강조한다 (읽기 전용) ---- */
export const navigateFromTa = (opt: { page: AppState['page']; taskId?: string; head?: boolean; flash?: string }) => {
  if (state.screen === 'workspace') setPanel('tasks')
  else state.page = opt.page
  closeTa() // emit() → 다시 그린다. (창은 닫고 자료만 보여 준다)
  focusOpenBtn = false // 이동할 때는 조교 버튼으로 포커스를 끌고 가지 않는다
  const flash = () => {
    const el = opt.taskId
      ? document.querySelector<HTMLElement>(`[data-ta-task="${opt.taskId}"]`)
      : opt.flash
        ? document.querySelector<HTMLElement>(opt.flash)
        : opt.head
          ? document.querySelector<HTMLElement>('.summary')
          : document.querySelector<HTMLElement>('.page')
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.add('ta-flash')
    setTimeout(() => el.classList.remove('ta-flash'), 1400)
  }
  requestAnimationFrame(() => requestAnimationFrame(flash))
}

/** 로그인·프로젝트가 있어야 조교를 쓸 수 있다 */
const usable = (): boolean => {
  try {
    return !!quest() && !!me()
  } catch {
    return false
  }
}

/** 지금 화면이 조교를 둘 곳인지 (프로젝트 화면 또는 작업실) */
const hostScreen = (): boolean => state.screen === 'project' || (state.screen === 'workspace' && state.place === 'office')

/* ---- 버튼 얼굴 (정지 그림의 얼굴 부분, 세계관마다 캐시) ---- */
const faceCache = new Map<string, string>()
const paintFace = (span: HTMLElement, world: WorldId) => {
  const cached = faceCache.get(world)
  if (cached) {
    span.style.backgroundImage = `url(${cached})`
    return
  }
  void import('./taAvatar').then(async ({ loadFaceForWorld }) => {
    const face = await loadFaceForWorld(world)
    if (!face) return
    const url = face.toDataURL()
    faceCache.set(world, url)
    span.style.backgroundImage = `url(${url})`
  })
}

const openButton = (variant: 'workspace' | 'project'): HTMLElement => {
  const world = worldHere().id
  const btn = h('button', { class: `ta-open ${variant}`, 'aria-label': '조교 열기 (T)', 'aria-pressed': String(open) })
  btn.innerHTML = `<span class="ta-face" aria-hidden="true"></span><span class="ta-open-label">조교</span><kbd>T</kbd>`
  paintFace(btn.querySelector<HTMLElement>('.ta-face')!, world)
  btn.onclick = toggleTa
  return btn
}

/**
 * 버튼과 (열려 있으면) 창을 화면에 붙인다. renderProject / renderWorkspace 끝에서 부른다.
 * 창 상태는 모듈이 들고 있어 다시 그려도 그대로 열려 있다.
 */
export const mountTa = (root: HTMLElement, variant: 'workspace' | 'project') => {
  if (!usable()) return
  // 넓은 화면(≥1240px)에서는 창이 찬성/반대 버튼을 가리지 않게 본문에 자리를 비운다
  document.body.classList.toggle('ta-roomy', open && variant === 'project')
  const btn = openButton(variant)
  root.appendChild(btn)
  if (focusOpenBtn) {
    focusOpenBtn = false
    requestAnimationFrame(() => btn.focus())
  }
  if (!open) return
  const holder = h('div', { 'aria-hidden': 'true' })
  root.appendChild(holder)
  const mine = ++token
  void import('./taWindow').then(({ createTaWindow }) => {
    if (mine !== token || !open) return
    const win = createTaWindow(closeTa)
    current = win
    holder.replaceWith(win.el)
    if (pending) {
      win.focus(pending.tab, pending.target)
      pending = null
    }
    // 열 때만 현재 탭 버튼으로 포커스를 옮긴다 (텍스트 칸은 피해 모바일 키보드가 뜨지 않게)
    if (justOpened) {
      justOpened = false
      win.focusTab()
    }
  })
}

/* ---- 로그인·프로젝트·사람이 바뀌면 진행 중 요청을 취소하고 창을 닫고 이전 자료를 지운다 ---- */
let lastKey = ''
const keyNow = (): string => {
  try {
    return `${me().id}:${quest().id}`
  } catch {
    return ''
  }
}

/* ---- 다시 그리기 전에 이전 창의 애니메이션을 정리한다 (ta는 main보다 먼저 구독한다) ---- */
subscribe(() => {
  token++
  current?.destroy()
  current = null
  const key = keyNow()
  if (key !== lastKey) {
    // 사용자·프로젝트가 바뀌었거나 로그아웃했다. 창을 닫고 이전 쌍의 메모리를 비운다
    if (lastKey && open) {
      open = false
      pending = null
    }
    if (lastKey) void import('./taWindow').then(({ forgetTaMemory }) => forgetTaMemory(lastKey))
    lastKey = key
  }
})

/* ---- 키보드: T 열고 닫기, Esc 조교 창만 닫기 ---- */
const typing = (t: EventTarget | null) => (t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable=true]')

addEventListener(
  'keydown',
  (e) => {
    if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
    if (e.key === 'Escape' && open) {
      closeTa()
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    if (e.code === 'KeyT' && !typing(e.target) && hostScreen() && usable()) {
      toggleTa()
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  },
  true,
)
