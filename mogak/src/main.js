import { seedDemo } from './state/demo.js'
import { goHome, isFirstVisit, state, subscribe, togglePanel } from './state/store.js'
import { assignView } from './ui/assign.js'
import { briefView } from './ui/brief.js'
import { campusView, leaveToCampus, stopCampus } from './ui/campus.js'
import { gameView } from './ui/game.js'
import { homeView } from './ui/home.js'
import { landingView } from './ui/landing.js'
import { loginView } from './ui/login.js'
import { projectView } from './ui/project.js'
import { surveyView } from './ui/survey.js'
import { workspaceView } from './ui/workspace.js'

export const stage = document.getElementById('stage')

export const tagLayer = document.getElementById('tags')

export const app = document.getElementById('app')

export let space

export let opening = false

export let failed = false

export const openSpace = async () => {
  if (!opening) {
    opening = true
    try {
      const { createSpace } = await import('./space/space.ts')
      space = createSpace(stage, tagLayer)
      if (__DEBUG__) globalThis.__mogak = { state, space }
    } catch (n) {
      console.warn('3D 공간을 열지 못했습니다', n)
      failed = true
    }
    opening = false
    render()
  }
}

export const VIEWS = {
  login: loginView,
  campus: campusView,
  home: homeView,
  project: projectView,
  landing: landingView,
  brief: briefView,
  survey: surveyView,
  game: gameView,
  assign: assignView,
}

export let lastKey = ''

export const render = () => {
  stopCampus()
  const { screen: n } = state
  const e = () => app.querySelector('.panel-body, .home')
  const t = [n, n === 'home' ? '' : state.current, n === 'project' ? state.page : state.panel].join()
  const i = t === lastKey ? (e()?.scrollTop ?? 0) : 0
  lastKey = t
  app.innerHTML = ''
  if (n === 'workspace') {
    app.appendChild(
      workspaceView(
        space
          ? ''
          : failed
            ? '3D 화면을 열지 못했어요. 인터넷 연결이나 브라우저를 확인해 주세요. 아래쪽 메뉴는 그대로 쓸 수 있어요.'
            : '3D 공간을 여는 중이에요…',
      ),
    )
    if (space) {
      space.show()
      const a = document.getElementById('joystick')
      if (a) {
        space.attachJoystick(a)
      }
    } else {
      if (!failed) {
        openSpace()
      }
    }
  } else {
    failed = false
    space?.hide()
    app.appendChild(VIEWS[n]())
  }
  if (i) {
    e()?.scrollTo(0, i)
  }
}

if (isFirstVisit) {
  seedDemo()
}

state.screen = 'login'

addEventListener('keydown', (n) => {
  if (
    !(
      n.repeat ||
      n.isComposing ||
      n.altKey ||
      n.ctrlKey ||
      n.metaKey ||
      n.target?.closest?.('input,textarea,select,[contenteditable=true]')
    ) &&
    !(state.screen !== 'workspace' && state.screen !== 'campus')
  ) {
    if (n.code === 'KeyH') {
      state.panel = null
      goHome()
    } else if (n.key === 'Escape') {
      if (state.panel) {
        togglePanel(null)
      } else if (state.screen === 'workspace') {
        leaveToCampus()
      } else {
        goHome()
      }
    } else return
    n.preventDefault()
  }
})

subscribe(render)

render()
