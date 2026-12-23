import { seedDemo } from './state/demo.js'
import { goHome, isFirstVisit, state, subscribe, togglePanel } from './state/store.js'
import { watchOtherTabs } from './state/sync.ts'
import { assignView } from './ui/assign.js'
import { briefView } from './ui/brief.js'
import { campusView, leaveToCampus, stopCampus } from './ui/campus.js'
import { gameView } from './ui/game.js'
import { homeView } from './ui/home.js'
import { landingView } from './ui/landing.js'
import { loginView } from './ui/login.js'
import { projectView } from './ui/project.js'
import { saveAlert } from './ui/saveAlert.ts'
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

const FIELDS = 'input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select'

/** 다른 창 때문에 다시 그릴 때, 쓰던 글이 지워지지 않게 옮겨 둔다 */
const keepTyping = () => {
  const old = [...app.querySelectorAll(FIELDS)]
  const now = document.activeElement
  const at = old.indexOf(now)
  const caret = at >= 0 && 'selectionStart' in now ? [now.selectionStart, now.selectionEnd] : null
  const values = old.map((n) => (n.value !== (n.tagName === 'SELECT' ? n.querySelector('[selected]')?.value : n.defaultValue) ? n.value : null))
  const names = old.map((n) => n.getAttribute('aria-label') ?? n.name)
  return () => {
    const next = [...app.querySelectorAll(FIELDS)]
    const used = new Set()
    old.forEach((_, i) => {
      if (values[i] === null && i !== at) return
      const to = next.find((n) => !used.has(n) && (n.getAttribute('aria-label') ?? n.name) === names[i])
      if (!to) return
      used.add(to)
      if (values[i] !== null) to.value = values[i]
      if (i !== at) return
      to.focus({ preventScroll: true })
      if (caret && caret[0] !== null) {
        try {
          to.setSelectionRange(...caret)
        } catch {}
      }
    })
  }
}

export const render = () => {
  stopCampus()
  const { screen: n } = state
  const e = () => app.querySelector('.panel-body, .home')
  const t = [n, n === 'home' ? '' : state.current, n === 'project' ? state.page : state.panel].join()
  const i = t === lastKey ? (e()?.scrollTop ?? 0) : 0
  const opened = t !== lastKey
  const field = !opened && document.activeElement?.dataset?.focus
  lastKey = t
  app.innerHTML = ''
  if (n === 'workspace') {
    app.appendChild(
      workspaceView(
        space
          ? ''
          : failed
            ? '3D 화면을 열지 못했어요. 브라우저의 하드웨어 가속을 켜거나 다른 브라우저로 열어 주세요. 시설물과 아래쪽 메뉴는 그대로 쓸 수 있어요.'
            : '3D 공간을 여는 중이에요…',
        failed,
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
  if (opened && n === 'workspace' && state.panel) {
    app.querySelector('.window h2')?.focus({ preventScroll: true })
  } else if (field) {
    app.querySelector(`[data-focus="${field}"]`)?.focus({ preventScroll: true })
  }
  saveAlert()
}

if (isFirstVisit) {
  seedDemo()
}

state.screen = 'login'

addEventListener('keydown', (n) => {
  if (n.repeat || n.isComposing || n.altKey || n.ctrlKey || n.metaKey) return
  if (state.screen !== 'workspace' && state.screen !== 'campus') return
  const typing = n.target?.closest?.('input,textarea,select,[contenteditable=true]')
  // 글을 쓰다가도 ESC 로 창을 닫을 수 있다. 다른 단축키는 글자로 둔다
  if (typing && !(n.key === 'Escape' && state.panel)) return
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
})

watchOtherTabs(() => {
  const restore = keepTyping()
  render()
  restore()
})

subscribe(render)

render()
