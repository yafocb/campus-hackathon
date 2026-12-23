import './style.css'
import './ui/features.css'
import './ui/theme.css'
import './ui/campus.css'

import type { Space } from './scene/space'
import { renderAssign } from './ui/assignView'
import { renderBrief } from './ui/brief'
import { backToCampus, cleanupCampus, renderCampus } from './ui/campus'
import { renderGame } from './ui/game'
import { renderGate } from './ui/gate'
import { renderDashboard } from './ui/dashboard'
import { renderLanding } from './ui/landing'
import { renderProject } from './ui/project'
import { renderSurvey } from './ui/survey'
import { renderWorkspace } from './ui/workspace'
import { seedDemo } from './state/demo'
import { settle } from './state/project'
import { firstVisit, goHome, setPanel, state, subscribe } from './state/store'

const stage = document.getElementById('stage')!
const tagsEl = document.getElementById('tags')!
const app = document.getElementById('app')!

/* ---------------- 3D 공간 ---------------- */

let space: Space | undefined
let opening = false
let failed = false

/** 3D는 입장할 때 처음 불러온다. 3D가 안 되는 기기에서도 프로젝트 관리는 그대로 된다 */
const openSpace = async () => {
  if (opening) return
  opening = true
  try {
    space = (await import('./scene/space')).createSpace(stage, tagsEl)
  } catch (e) {
    console.warn('3D 공간을 열지 못했습니다', e)
    failed = true
  }
  opening = false
  render()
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
  game: renderGame,
  assign: renderAssign,
  campus: renderCampus,
}

let last = ''

const render = () => {
  // 홈 섬 화면의 애니메이션/입력 리스너는 다시 그리기 전에 먼저 정리한다
  cleanupCampus()
  const { screen } = state
  // 같은 화면을 다시 그릴 때는 보던 위치를 지킨다
  const scroller = () => app.querySelector('.panel-body, .home')
  const view = [screen, screen === 'home' ? '' : state.current, screen === 'project' ? state.page : state.panel].join()
  const scroll = view === last ? (scroller()?.scrollTop ?? 0) : 0
  last = view
  app.innerHTML = ''

  if (screen === 'workspace') {
    app.appendChild(
      renderWorkspace(space ? '' : failed ? '3D 화면을 열지 못했어요. 인터넷 연결이나 브라우저를 확인해 주세요. 아래쪽 메뉴는 그대로 쓸 수 있어요.' : '3D 공간을 여는 중이에요…'),
    )
    if (space) {
      space.show()
      const stick = document.getElementById('joystick')
      if (stick) space.attachJoystick(stick)
    } else if (!failed) void openSpace()
  } else {
    failed = false
    space?.hide()
    app.appendChild(SCREENS[screen]())
  }
  if (scroll) scroller()?.scrollTo(0, scroll)
}

/** Esc: 열린 창을 닫고, 3D 공간이면 홈 섬으로, 아니면 대시보드로. H: 3D 공간과 홈 섬에서 바로 대시보드로 */
addEventListener('keydown', (e) => {
  if (e.isComposing || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
  if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return
  const { screen } = state
  if (e.code === 'KeyH' && (screen === 'workspace' || screen === 'campus')) return goHome()
  if (e.key !== 'Escape' || screen === 'login' || screen === 'home') return
  if (screen !== 'workspace') goHome()
  else if (state.panel) setPanel(null)
  else backToCampus()
})

if (firstVisit) seedDemo()
else settle()
// 앱은 언제나 닉네임 로그인(관문)에서 시작한다
state.screen = 'login'
subscribe(render)
render()
