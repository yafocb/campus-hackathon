import './style.css'
import './ui/features.css'
import './ui/theme.css'
import './ui/progress.css'
import './ui/review.css'
import './ui/fair.css'
import './ui/calendar.css'
import './ui/online.css'
import './ui/ai.css'
import './ui/aiHelp.css'
import './ui/toast.css'
import './ui/campus.css'
import './ui/weather.css'
import './ui/trophy.css'
import './ui/touch.css'
import './ui/light.css'
import './ui/mini.css'
import './ui/ta.css'

import { createSpace, type Space } from './scene/space'
import { renderAssign } from './ui/assignView'
import { watchNotices } from './ui/bell'
import { renderBrief } from './ui/brief'
import { backToCampus, cleanupCampus, renderCampus } from './ui/campus'
import { land, watchFocus } from './ui/focus'
import { watchNews } from './ui/news'
import { followLink, initRoute, markHeight, restoreRoute, startRoute, syncRoute, takeHeight } from './ui/route'
import { dressTabs } from './ui/tabs'
import { renderGame } from './ui/game'
import { renderMini } from './ui/mini'
import { renderGate } from './ui/gate'
import { renderDashboard } from './ui/dashboard'
import { renderLanding } from './ui/landing'
import { startLive } from './ui/live'
import { renderProject } from './ui/project'
import { renderSurvey } from './ui/survey'
import { renderWorkspace } from './ui/workspace'
import { hydratePortraits } from './ui/portrait'
import { placeToasts, toast } from './ui/toast'
import { paintTheme } from './ui/theme'
import { seedDemo } from './state/demo'
import { settle } from './state/project'
import { normalizeTrophies } from './state/trophy'
import { firstVisit, goHome, goneOf, joined, me, pickCurrent, quest, setPanel, state, subscribe } from './state/store'
import { loginMode, restoreGuest } from './state/account'
import { readGuest } from './state/save'
import { hasNaverSession, initNaver, onAuthChange } from './state/auth'
import { syncReveal } from './ui/trophyReveal'
import { syncAmbience } from './ambience'
import { syncIsland } from './net/island'
import { syncTeam } from './net/team'

const stage = document.getElementById('stage')!
const tagsEl = document.getElementById('tags')!
const app = document.getElementById('app')!

/* ---------------- 3D 공간 ---------------- */

let space: Space | undefined
let failed = false

/** 3D 공간은 처음 입장할 때 한 번 만든다. 3D가 안 되는 기기에서도 프로젝트 관리는 그대로 된다 */
const openSpace = () => {
  if (space || failed) return
  try {
    space = createSpace(stage, tagsEl, backToCampus)
  } catch (e) {
    console.warn('3D 공간을 열지 못했습니다', e)
    failed = true
  }
}

/* ---------------- 화면 라우팅 ---------------- */

/** 처음 뜨는 화면은 대시보드다. 역할 분담은 새 프로젝트를 만들 때만, 3D 공간(workspace)은 입장할 때만 연다 */
const SCREENS = {
  login: renderGate,
  home: renderDashboard,
  project: renderProject,
  landing: renderLanding,
  brief: renderBrief,
  survey: renderSurvey,
  // '게임처럼 나누기'는 역할 고르기 게임, 'AI 역할 추천'은 기피 업무(거부권) 게임
  game: () => (state.mode === 'game' ? renderMini() : renderGame()),
  assign: renderAssign,
  campus: renderCampus,
}

let last = ''

const render = () => {
  // 받은 링크로 열었으면 닉네임을 적은 뒤 그 화면으로 바로 간다
  if (followLink()) return
  // 홈 섬 화면의 애니메이션/입력 리스너는 다시 그리기 전에 먼저 정리한다
  cleanupCampus()
  // 보고 있던 프로젝트에서 내가 빠지게 됐으면 대시보드로 돌아간다
  if (!joined() && (state.screen === 'project' || (state.screen === 'workspace' && state.place === 'office'))) {
    if (goneOf(quest()).includes(me())) toast(`‘${state.project.name}’ 팀에서 나갔어요. 끝낸 일과 경험치는 남아 있어요.`)
    pickCurrent()
    state.screen = 'home'
  }
  const { screen } = state
  paintTheme()
  // 같은 화면을 다시 그릴 때는 보던 위치를 지킨다
  const scroller = () => app.querySelector('.panel-body, .home')
  const view = [screen, screen === 'home' ? '' : state.current, screen === 'project' ? '' : state.panel].join()
  const moved = view !== last
  const scroll = moved ? takeHeight() : (scroller()?.scrollTop ?? 0)
  last = view
  markHeight()
  app.innerHTML = ''

  if (screen === 'workspace') {
    openSpace()
    app.appendChild(
      renderWorkspace(space ? '' : '3D 화면을 열지 못했어요. 인터넷 연결이나 브라우저를 확인해 주세요. 아래쪽 메뉴는 그대로 쓸 수 있어요.'),
    )
    if (space) {
      space.show()
      const stick = document.getElementById('joystick')
      if (stick) space.attachJoystick(stick)
    }
  } else {
    failed = false
    space?.hide()
    app.appendChild(SCREENS[screen]())
  }
  if (scroll) scroller()?.scrollTo(0, scroll)
  // 꾸민 차림의 얼굴은 그림이 준비되면 배경만 바꿔 끼운다
  hydratePortraits(app)
  dressTabs(app)
  syncRoute()
  land({ screen, quest: state.current, page: state.page, panel: state.panel })
  if (moved) placeToasts()
  // 지금 화면에 맞춰 날씨·배경음악을 켜고 끈다
  syncAmbience()
  // 섬 화면이면 진짜 다른 사람들과 연결하고, 섬을 떠나면 끊는다
  syncIsland()
  // 함께 쓰는 프로젝트의 작업실이면 진짜 팀원과 연결하고, 떠나면 끊는다
  syncTeam()
  // 아직 안 보여 준 새 트로피가 있으면 획득 장면을 띄운다 (어느 화면에서든)
  syncReveal()
}

/**
 * 섬 지도·3D 공간에서만 H와 Esc를 받는다. (조합키·반복 입력·입력창은 무시)
 * H: 창을 닫고 대시보드로. Esc: 창이 열려 있으면 닫고, 공간이면 섬으로, 섬이면 대시보드로.
 */
addEventListener('keydown', (e) => {
  if (
    e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey ||
    (e.target as HTMLElement | null)?.closest?.('input,textarea,select,[contenteditable=true]') ||
    (state.screen !== 'workspace' && state.screen !== 'campus')
  )
    return
  if (e.code === 'KeyH') {
    setPanel(null)
    goHome()
  } else if (e.key === 'Escape') {
    if (state.panel) setPanel(null)
    else if (state.screen === 'workspace') backToCampus()
    else goHome()
  } else return
  e.preventDefault()
})

// 네이버로 들어왔던 사람이 새로고침한 것이면(게스트가 아니고 저장된 네이버 세션이 있으면),
// 세션을 확인하는 동안 예전 기록(teamquest:3)이나 다른 계정을 열지도 저장하지도 않는다.
// 관문(로그인)을 보이며 기다렸다가, 입장하면 보던 화면으로 되돌린다.
const naverPending = readGuest() === '' && hasNaverSession()
if (naverPending) {
  state.screen = 'login'
  initRoute()
} else {
  if (firstVisit) seedDemo()
  else settle()
  // 예전·예시 저장 데이터의 트로피에 조합이 없거나 깨졌으면 메운다 (기존 기록은 그대로 둔다)
  normalizeTrophies()
  // 로그인 유지: 이 탭에 게스트가 로그인돼 있으면 그 계정으로 되돌린다
  const restored = restoreGuest()
  // 앱은 닉네임 로그인(관문)에서 시작한다. 같은 탭에서 새로고침한 것이면 보던 화면으로 돌아간다
  if (!startRoute() && !restored) state.screen = 'login'
}
watchFocus(app)
watchNews()
subscribe(render)
watchNotices()

// 네이버 세션을 확인해 입장하면, 새로고침 전에 보던 화면으로 한 번 되돌린다
let pendingNaver = naverPending
onAuthChange(() => {
  if (pendingNaver && loginMode() === 'naver') {
    pendingNaver = false
    restoreRoute(true)
  }
  render()
})
// 네이버 세션이 있으면 그 계정으로 입장하고, 없으면 게스트 로그인을 그대로 둔다
void initNaver()

render()
startLive()
