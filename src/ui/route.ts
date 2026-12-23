import { backToCampus } from './campus'
import { miniChosen } from './mini'
import { PAGES } from './project'
import { toast } from './toast'
import { MINI_GAMES } from '../core/mini'
import { DOCK, PANELS } from './workspace'
import { goneCount, isMaking, moveTo, readHash, writeHash, type Making, type Route } from '../core/route'
import {
  batch, emit, enterSpace, firstVisit, go, goHome, joined, me, memberById, openProject, pickCurrent, quest, startedQuests, state,
} from '../state/store'
import type { AppState, Screen } from '../state/types'

/**
 * 주소를 화면에 맞추고, 뒤로 가기와 새로고침을 받는다. 주소의 모양과 기록을 쌓는 규칙은 core/route.ts에 있다.
 * 주소는 #뒤에만 적어서 파일로 열어도 되고, ?join= 같은 앞부분은 건드리지 않는다.
 */

/** 이 탭에서 닉네임을 적고 들어왔는지와 보던 높이. 탭을 닫으면 사라져서, 새로 열면 다시 닉네임부터 적는다 */
const KEY = 'teamquest:in'
let inside = false

/** 저장이 막힌 브라우저에서는 새로고침하면 닉네임부터 다시 적는다 */
const session = (work: (s: Storage) => string | null | void): string | null => {
  try {
    return work(sessionStorage) ?? null
  } catch {
    return null
  }
}

const setInside = (on: boolean) => {
  inside = on
  session((s) => (on ? s.setItem(KEY, '0') : s.removeItem(KEY)))
}

/* ---------------- 화면 안에서 쪽을 넘기는 화면 ---------------- */

/** 지금 보이는 쪽(0부터)과 마지막 쪽, 그 쪽을 펼치는 방법 */
let inner: { screen: Screen; now: number; last: number; move: (to: number) => void } | null = null

/** 할 일 확인이나 역량 테스트처럼 한 화면에서 쪽을 넘기는 화면이 그릴 때마다 부른다. 넘긴 뒤에는 syncRoute()를 부른다 */
export const atStep = (now: number, last: number, move: (to: number) => void) => {
  inner = { screen: state.screen, now, last, move }
}

/** 떠나기 전에 되돌려 놓을 것이 있는 화면이 맡겨 둔 일 */
let tidy: { screen: Screen; fn: () => void } | null = null
export const beforeLeave = (fn: () => void) => {
  tidy = { screen: state.screen, fn }
}
const leave = () => {
  // 적던 칸은 떠날 때 값이 정해진다. 주소로 떠나면 그럴 틈이 없어서 먼저 마무리한다
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  if (tidy?.screen === state.screen) tidy.fn()
}

/* ---------------- 상태 ↔ 주소 ---------------- */

/** 만들던 프로젝트. 초대받은 것까지 둘이면 마지막으로 보던 것이다 */
let making = ''
const draft = () => {
  const drafts = state.quests.filter((q) => !q.startedAt)
  return drafts.find((q) => q.id === state.current) ?? drafts.find((q) => q.id === making) ?? drafts[0]
}

/** 주소가 가리키는 화면이 아직 있는지 */
const alive = (address: string): boolean => {
  const { screen, quest: id } = readHash(address)
  if (screen === 'project') return startedQuests().some((q) => q.id === id)
  return !isMaking(screen) || !!draft()
}

const routeNow = (screen: Route['screen']): Route => {
  const { current, page, place, panel } = state
  if (isMaking(screen)) making = current
  if (screen === 'project') return { screen, quest: current, page }
  if (screen === 'workspace') return { screen, place, panel: panel ?? '', page: panel === 'tasks' && page === 'all' ? page : '' }
  return { screen, step: inner?.screen === screen ? inner.now + 1 : 0 }
}

/** 주소에 적힌 쪽. 화면을 그린 다음에 넘긴다 */
let asked = 0

/** 주소가 가리키는 화면을 연다. 없는 곳이면 대시보드로 간다 */
const open = (r: Route) => {
  leave()
  asked = r.step ?? 0
  if (r.screen === 'project' && startedQuests().some((q) => q.id === r.quest))
    return openProject(r.quest, PAGES.find(([k]) => k === r.page)?.[0] ?? 'board')
  if (r.screen === 'campus') return state.screen === 'workspace' ? backToCampus() : go('campus')
  if (r.screen === 'workspace') {
    pickCurrent()
    const place: AppState['place'] = r.place === 'office' && joined() ? 'office' : 'room'
    return batch(() => {
      enterSpace(place)
      if (r.page === 'all') state.page = 'all'
      state.panel = DOCK[place].find((p) => p === r.panel) ?? null
    })
  }
  const q = draft()
  if (!isMaking(r.screen) || !q) return goHome()
  state.current = q.id
  if (r.screen === state.screen) return
  go(q.plan.tasks.length ? r.screen : 'landing')
}

/* ---------------- 창 이름 ---------------- */

const STEPS: Record<Making, string> = { landing: '새 프로젝트', brief: '할 일 확인', survey: '역량 테스트', game: '기피 업무 나누기', assign: '역할 배정 결과' }

/** '게임처럼 나누기'의 게임 화면은 고른 게임 이름으로 보여 준다 */
const stepTitle = (screen: Making): string => (screen === 'game' && state.mode === 'game' ? MINI_GAMES[miniChosen()].name : STEPS[screen])

const titleNow = (screen: Route['screen']): string => {
  const { page, place, panel, host } = state
  const parts =
    screen === 'home' ? ['대시보드']
    : screen === 'campus' ? ['캠퍼스']
    : screen === 'project' ? [quest().project.name, PAGES.find(([k]) => k === page)?.[1]]
    : screen === 'workspace' ? [...(place === 'office' ? [quest().project.name, '작업실'] : [host === me().id ? '내 방' : `${memberById(host)?.name}님의 방`]), panel && PANELS[panel][1]]
    : [screen !== 'landing' && '새 프로젝트', stepTitle(screen)]
  return `${parts.filter((x) => !!x).join(' · ')} | 모각팀플`
}

/* ---------------- 기록 남기기 ---------------- */

/** 이 탭에서 지나온 주소. 마지막이 지금이다. 기록마다 함께 적어 두어서 새로고침해도 남는다 */
let trail: string[] = []
/** 주소를 바꿀 수 있는 곳인지. 다른 페이지 안에 끼워져 있으면 막혀 있을 수 있다. 그래도 앱은 그대로 쓴다 */
let able = true
/** 뒤로 가 달라고 해 놓고 기다리는 중. 그동안 새 기록을 쌓으면 엉뚱한 자리에 들어간다. ours면 화면은 이미 바꿔 놓았다 */
let waiting: { ours: boolean; timer: number } | null = null
/** 뒤로 가기나 새로고침으로 온 화면을 여는 중. 주소가 조금 달라져도 새로 쌓지 않고 고쳐 쓴다 */
let following = false
let firstTitle = ''

const savedTrail = (): string[] | undefined => (Array.isArray(history.state?.trail) ? history.state.trail : undefined)

/** 보던 높이와, 돌아온 화면에서 다시 보여 줄 높이. 긴 목록에서 하나를 보고 돌아왔을 때 그 자리부터 이어서 보게 한다 */
let height = 0
let askedHeight = 0
export const markHeight = () => {
  height = document.querySelector('#app .panel-body, #app .home')?.scrollTop ?? 0
}
export const takeHeight = (): number => {
  const h = askedHeight
  askedHeight = 0
  return h
}

const write = (how: 'push' | 'replace', address: string) => {
  try {
    if (how === 'push') history.replaceState({ trail, height }, '')
    // 너무 길어지면 오래된 것부터 잊는다. 뒤에서부터 세기 때문에 앞이 없어도 된다
    trail = [...(how === 'push' ? trail : trail.slice(0, -1)), address].slice(-80)
    if (how === 'push') history.pushState({ trail }, '', address)
    else history.replaceState({ trail }, '', address)
  } catch {
    able = false
  }
}

const goBack = (by: number, ours: boolean) => {
  history.go(-by)
  // 보통은 바로 돌아온다. 소식이 끝내 오지 않으면 지나온 길을 잊고 지금 자리를 고쳐 쓴다
  const timer = window.setTimeout(() => {
    waiting = null
    trail = trail.slice(-1)
    syncRoute()
  }, 3000)
  waiting = { ours, timer }
}

const HOME = writeHash({ screen: 'home' })

/** 화면을 그린 뒤마다 부른다. 화면이 바뀌었으면 주소와 창 이름을 맞춘다 */
export const syncRoute = () => {
  const { screen } = state
  if (screen === 'login') {
    document.title = firstTitle
    // 로그아웃하면 보던 화면을 잊고 대시보드부터 다시 시작한다
    if (inside && able && trail.at(-1) !== HOME) write('push', HOME)
    setInside(false)
    return
  }
  if (!inside) {
    setInside(true)
    if (!trail.length) write('replace', HOME)
  }
  const to = Math.min(asked - 1, inner?.last ?? 0)
  asked = 0
  if (to >= 0 && inner?.screen === screen && inner.now !== to) inner.move(to)

  document.title = titleNow(screen)
  if (!able || waiting) return
  const address = writeHash(routeNow(screen))
  const move = moveTo(trail, address, alive)
  if (typeof move === 'number') goBack(-move, true)
  else if (move !== 'stay') write(following ? 'replace' : move, address)
  following = false
}

const onPop = () => {
  const at = location.hash || HOME
  // 손으로 고친 주소에는 기록이 없다. 바로 앞의 주소면 돌아온 것으로, 아니면 새로 연 것으로 본다
  trail = savedTrail() ?? (trail.at(-2) === at ? trail.slice(0, -1) : [...trail, at])
  const was = waiting
  if (was) clearTimeout(was.timer)
  waiting = null
  if (was?.ours) return syncRoute()
  // 로그아웃한 뒤에는 뒤로 가도 닉네임 화면이다
  if (state.screen === 'login') return
  const gone = goneCount(trail, alive)
  if (gone && gone < trail.length) return goBack(gone, false)
  following = true
  askedHeight = Number(history.state?.height) || 0
  open(readHash(at))
  // 같은 화면에서 쪽만 바뀐 것은 다시 그리지 않아서 여기서 맞춘다
  syncRoute()
  askedHeight = 0
}

/** 링크를 열고 닉네임을 적었으면 그 화면으로 간다. 대시보드를 밑에 깔아 두어 뒤로 가도 앱을 나가지 않는다. 옮겨 갔으면 true */
export const followLink = (): boolean => {
  if (inside || state.screen !== 'home' || trail.length) return false
  const link = readHash(location.hash)
  if (link.screen === 'home') return false
  setInside(true)
  write('replace', HOME)
  open(link)
  return true
}

/* ---------------- 만들다가 나가기 ---------------- */

/** 만드는 화면 어디에나 있는 나가는 버튼. 화면마다 따로 다시 그려서, 누른 것은 아래 한곳에서 받는다 */
export const EXIT = '<button type="button" class="exit" data-exit>나가기</button>'

const exit = () => {
  leave()
  goHome()
  toast('만들던 내용은 남아 있어요')
}

/** 앱을 열 때 처음 본 주소. 로그인(관문)을 거치며 주소가 바뀌어도 새로고침 복원에 이 값을 쓴다 */
let bootHash = ''

/** 앱을 열 때 한 번. 뒤로 가기·새로고침·나가기를 받을 준비만 한다 (화면 복원은 restoreRoute가 맡는다) */
export const initRoute = () => {
  firstTitle = document.title
  bootHash = location.hash || HOME
  addEventListener('popstate', onPop)
  addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest?.('[data-exit]')) exit()
  })
  addEventListener('pagehide', () => {
    markHeight()
    if (inside) session((s) => s.setItem(KEY, String(height)))
    // 만드는 중에 고친 것은 다음 화면으로 갈 때 저장된다. 그 전에 새로고침해도 잃지 않게 한다
    if (!isMaking(state.screen)) return
    leave()
    emit()
  })
}

/**
 * 같은 탭에서 새로고침한 것이면 처음 보던 화면으로 돌려놓고 true를 돌려준다.
 * force는 네이버 세션을 확인한 뒤에 쓴다(예전 기록 유무와 상관없이 그 계정 화면으로 되돌린다).
 */
export const restoreRoute = (force = false): boolean => {
  const kept = session((s) => s.getItem(KEY))
  // 초대 링크로 왔으면 새로 온 것으로 보고 닉네임부터 묻는다
  if (kept === null || (!force && firstVisit) || new URLSearchParams(location.search).has('join')) return false
  inside = true
  askedHeight = Number(kept) || 0
  trail = savedTrail() ?? [bootHash]
  following = true
  open(readHash(bootHash))
  return true
}

/** 앱을 열 때 한 번. 준비 + 새로고침 복원을 함께 한다 (게스트·로그인 전 경로) */
export const startRoute = (): boolean => {
  initRoute()
  return restoreRoute()
}
