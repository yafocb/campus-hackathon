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
  } else if (current) {
    current.focus(tab, target)
    pending = null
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
  // 쓰던 창이 있으면 새 화면에 그대로 옮겨 붙인다 (진행 중 요청·입력·스크롤·초점 유지)
  if (current) {
    root.appendChild(current.el)
    current.sync()
    // 스크롤·초점은 문서에 붙은 다음 프레임에 되살린다 (붙기 전에는 먹지 않는다). 그때도 같은 창일 때만
    const win = current
    requestAnimationFrame(() => current === win && win.restoreView())
    if (pending) {
      current.focus(pending.tab, pending.target)
      pending = null
    }
    return
  }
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
let lastHost: '' | 'project' | 'office' = ''
let lastWorld = ''
let lastPanel: AppState['panel'] = null
const keyNow = (): string => {
  try {
    return `${me().id}:${quest().id}`
  } catch {
    return ''
  }
}
/** 조교를 둘 수 있는 곳인지와 어디인지 */
const hostKind = (): '' | 'project' | 'office' =>
  state.screen === 'project' ? 'project' : state.screen === 'workspace' && state.place === 'office' ? 'office' : ''
const safeWorld = (): string => {
  try {
    return worldHere().id
  } catch {
    return ''
  }
}
/** 창을 버린다 (요청 중이면 destroy가 "멈췄어요"를 저장한다) */
const dropWindow = () => {
  token++
  current?.destroy()
  current = null
}

/*
 * ta는 main보다 먼저 구독한다. 화면이 다시 그려질 때 창을 버릴지(새로 만들지) 유지할지 고른다.
 * 같은 사람·프로젝트·장소에서 화면만 다시 그려지면 창을 그대로 두고(mountTa가 옮겨 붙인다) 진행 중 요청을 잇는다.
 * 사람·프로젝트·세계관이 바뀌거나 작업실↔프로젝트를 오가면 새로 만든다. 작업실에서 다른 창이 열리면 닫는다.
 */
subscribe(() => {
  const key = keyNow()
  const host = hostKind()
  const world = host ? safeWorld() : ''
  const panel = host === 'office' ? state.panel : null

  if (key !== lastKey) {
    // 사용자·프로젝트가 바뀌었거나 로그아웃했다. 창을 닫고 이전 쌍의 메모리를 비운다
    dropWindow()
    if (lastKey && open) {
      open = false
      pending = null
    }
    if (lastKey) void import('./taWindow').then(({ forgetTaMemory }) => forgetTaMemory(lastKey))
    lastKey = key
  } else if (open) {
    if (!host) {
      // 프로젝트 화면·작업실을 떠났다 → 닫는다
      open = false
      pending = null
      dropWindow()
    } else if (host !== lastHost || world !== lastWorld) {
      // 프로젝트↔작업실, 장소(세계관)가 바뀌었다 → 새로 만든다 (open은 그대로)
      dropWindow()
    } else if (host === 'office' && panel && panel !== lastPanel) {
      // 작업실에서 다른 창(.window)이 열렸다 → 조교를 닫아 그 창이 보이게 한다
      open = false
      pending = null
      dropWindow()
    } else {
      // 같은 곳 재렌더(탭 이동·시점 등) → 쓰던 창을 유지한다. 스크롤·초점을 저장해 둔다
      current?.saveView()
    }
  }
  lastHost = host
  lastWorld = world
  lastPanel = panel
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
