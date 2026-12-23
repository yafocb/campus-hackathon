import { h } from './dom'
import { paintOnline } from './online'
import { chatLog } from './panels'
import { toast } from './toast'
import { same } from '../core/merge'
import type { Saved } from '../core/shared'
import { settle } from '../state/project'
import { startRooms } from '../state/room'
import { me, memberById, pickCurrent, redraw, refresh, state, subscribe } from '../state/store'
import { follow } from '../state/sync'
import type { Quest, Screen } from '../state/types'

/**
 * 다른 창이나 다른 기기에서 온 변경을 이 창의 화면에 보여 준다.
 * 내용은 오는 즉시 합쳐지지만, 화면은 적고 있던 것이 사라지지 않을 때까지 기다렸다가 다시 그린다.
 */
const app = document.getElementById('app')!

/* ---------------- 다시 그려도 되는 때를 기다리기 ---------------- */

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
const FIELDS = 'input, textarea, select'

/** 처음 그렸을 때와 달라졌는지. 체크해 둔 조건, 골라 둔 파일과 날짜도 적은 것이다 */
const dirty = (el: Field): boolean => {
  if (el instanceof HTMLSelectElement) return el.value !== ([...el.options].find((o) => o.defaultSelected) ?? el.options[0])?.value
  if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) return el.checked !== el.defaultChecked
  return el.value !== el.defaultValue
}

/** 누르는 사이에 버튼이 새것으로 바뀌면 누른 것이 사라진다. 이때까지는 다시 그리지 않는다 */
let pressed = 0

/** 다시 그리면 보던 문제나 골라 둔 카드가 처음으로 돌아가는 화면. 누를 때마다 스스로 새 내용을 읽는다 */
const STEPS: Screen[] = ['brief', 'survey', 'game', 'assign']

const writing = (): boolean => {
  if (STEPS.includes(state.screen)) return true
  const on = document.activeElement
  if (on?.matches(FIELDS) && app.contains(on) && (on as Field).value) return true
  // 스스로 연 입력 칸은 비어 있어도 닫지 않는다
  return !!app.querySelector('.slot > .mini-form') || [...app.querySelectorAll<Field>(FIELDS)].some(dirty)
}

const textOf = (el: Element) => el.textContent ?? ''
const all = (q: string) => [...app.querySelectorAll<HTMLElement>(q)]

/** 초점이 있던 버튼이나 칸을 새로 그린 화면에서 다시 찾는 법 */
const finder = (el: Element | null): (() => HTMLElement | undefined) => {
  if (!(el instanceof HTMLElement) || !app.contains(el)) return () => undefined
  const mark = (x: HTMLElement) => JSON.stringify([x.id, x.dataset, x.getAttribute('aria-label'), textOf(x)])
  const like = () => all(el.tagName).filter((x) => mark(x) === mark(el))
  const i = like().indexOf(el)
  return () => like()[i]
}

/** 펼쳐 둔 작업과 접는 칸, 보던 자리, 초점을 그대로 두고 다시 그린다 */
const gently = (): void => {
  const rows = all('.task > .title[aria-expanded=true]').map(textOf)
  const folds = all('details[open] > summary').map(textOf)
  const top = app.querySelector('.overlay')?.scrollTop ?? 0
  const focused = finder(document.activeElement)
  redraw()
  for (const el of all('.task > .title[aria-expanded=false]')) if (rows.includes(textOf(el))) el.click()
  for (const el of all('details:not([open]) > summary')) if (folds.includes(textOf(el))) (el.parentElement as HTMLDetailsElement).open = true
  app.querySelector('.overlay')?.scrollTo(0, top)
  focused()?.focus({ preventScroll: true })
}

let pending = false
let since = 0
let timer = 0

/** 적는 중이라 아직 보여 주지 못한 것이 있다고 알린다. 누르면 적던 것을 두고 바로 본다 */
const news = h('button', { class: 'btn sm news' }, '새 소식이 있어요 · 지금 보기')
news.onclick = gently

const show = (): void => {
  if (!pending) return
  const wait = writing()
  if (!wait && pressed < Date.now()) return gently()
  if (wait && Date.now() - since > 1500) document.body.appendChild(news)
  clearTimeout(timer)
  timer = window.setTimeout(show, 300)
}

const showSoon = (): void => {
  if (!pending) since = Date.now()
  pending = true
  clearTimeout(timer)
  timer = window.setTimeout(show)
}

/* ---------------- 온 것을 살피기 ---------------- */

const talking = (): boolean => (state.screen === 'project' ? state.page === 'chat' : state.screen === 'workspace' && state.panel === 'chat')

/** 지금 화면에 보이는 것. 이것이 달라졌을 때만 다시 그린다. 대화는 따로 바꿔 끼우고, 상태 말은 열어 둔 프로젝트마다 다시 계산한다 */
const shown = (s: Saved) => ({
  quests: s.quests.filter((q) => state.screen === 'home' || q.id === state.current).map((q) => ({ ...q, chat: 0 })),
  people: s.people.map((p) => ({ ...p, status: 0, role: 0, bonus: 0 })),
  profiles: s.profiles,
})
const chatIn = (s: Saved) => s.quests.find((q) => q.id === state.current)?.chat

/** 보고 있던 것이 바뀌었으면 있을 자리로 옮긴다 */
const settleView = (before: Saved, after: Saved): void => {
  const { screen } = state
  if (screen === 'login') return
  const old = before.quests.find((q) => q.id === before.current)
  const now = state.quests.find((q) => q.id === before.current)
  if (before.era !== after.era || !now) {
    pickCurrent()
    state.panel = null
    if (screen !== 'campus') state.screen = 'home'
    return
  }
  if ([...STEPS, 'landing'].includes(screen) && now.startedAt && !old?.startedAt) {
    Object.assign(state, { screen: 'project', page: 'mine' })
    refresh()
    // 만들던 화면은 더 쓸 수 없다. 적던 것이 있어도 기다리지 않고 걷어 낸다
    redraw()
    toast('팀원이 배정에 동의하고 프로젝트를 시작했어요')
  }
  // 대신 보던 가상 팀원의 자리에 진짜 팀원이 들어왔다
  const own = state.people[0]
  if (screen !== 'home' && !now.team.includes(me().id) && now.team.includes(own.id)) for (const m of state.people) m.isMe = m === own
}

const nameOf = (id: string) => memberById(id)?.name ?? ''

/** 다른 사람이 방금 한 일을 한 줄로 알린다. 여럿이면 가장 나중 것만 */
const tell = (before: Saved): void => {
  if (state.screen === 'login') return
  const heard = state.quests.flatMap((q: Quest) => {
    const old = before.quests.find((x) => x.id === q.id)
    if (!old) return []
    const did = q.log.filter((a) => a.who !== me().id && !old.log.some((b) => b.at === a.at && b.what === a.what))
      .map((a) => ({ at: a.at, text: `${nameOf(a.who)}님이 ${a.what}${a.task ? ` · ${a.task}` : ''}` }))
    const said = q.chat.filter((c) => c.authorId !== me().id && !(talking() && q.id === state.current) && !old.chat.some((d) => d.id === c.id))
      .map((c) => ({ at: c.at, text: `${nameOf(c.authorId)}님: ${c.text}` }))
    return [...did, ...said]
  })
  const last = heard.sort((a, b) => a.at - b.at).at(-1)
  if (last) toast(last.text)
}

/** 이 창에서 정해진 제안의 수. 흩어져 있던 표가 모이면 늘어난다 */
const decided = () => state.quests.reduce((n, q) => n + 1000 + q.motions.filter((m) => m.end).length, 0)

const arrived = (before: Saved, after: Saved): boolean => {
  const count = decided()
  if (!same(before.quests, after.quests)) settle()
  settleView(before, after)
  tell(before)
  if (state.screen !== 'login' && state.screen !== 'campus') {
    if (!same(shown(before), shown(after)) || count !== decided()) showSoon()
    else if (talking() && !same(chatIn(before), chatIn(after))) app.querySelector('.chat-log')?.replaceWith(chatLog())
  }
  return count !== decided()
}

/** 앱을 열 때 한 번 부른다 */
export const startLive = (): void => {
  // 어떤 까닭으로든 다시 그렸으면 이미 새 내용이 보인다
  subscribe(() => {
    pending = false
    news.remove()
  })
  // 고르는 칸을 누르면 손을 뗀 것을 알려 주지 않는 브라우저가 있어 오래 기다리지 않는다. 조이스틱은 떼는 것까지 기다린다
  addEventListener('pointerdown', (e) => (pressed = (e.target as Element).closest?.('.joystick') ? Infinity : Date.now() + 800), true)
  for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => setTimeout(() => (pressed = 0)), true)
  follow(state, arrived)
  startRooms(paintOnline)
}
