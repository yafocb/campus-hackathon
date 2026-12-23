import { mend, STORAGE_KEY } from './storage.js'
import { me, refresh, state } from './store.js'

interface Quest {
  id: string
  startedAt?: number
}
interface Member {
  id: string
  isMe?: boolean
  [key: string]: unknown
}

/** 새 프로젝트를 만드는 중에는 적던 내용을 지키고, 끝난 뒤에 합친 것을 쓴다 */
const DRAFTING = ['landing', 'brief', 'survey', 'game', 'assign']

/** 다른 창이 저장한 내용을 이 창에 합친다. 보고 있는 화면과 '보는 사람'은 창마다 따로 둔다. */
export const adopt = (saved: { quests: Quest[]; members: Member[]; profiles: unknown }) => {
  const drafting = DRAFTING.includes(state.screen)
  const mine = me().id
  const here = new Map((state.quests as Quest[]).map((q) => [q.id, q]))
  const quests = saved.quests.map((q) => (drafting && q.id === state.current ? here.get(q.id)! : q))
  if (drafting && !quests.some((q) => q.id === state.current)) quests.push(here.get(state.current)!)
  state.quests = quests as typeof state.quests
  if (!quests.some((q) => q.id === state.current)) {
    state.current = (quests.filter((q) => q.startedAt).at(-1) ?? quests[0]).id
    if (state.screen === 'project' || state.screen === 'workspace') state.screen = 'home'
  }
  // 화면이 붙잡고 있는 객체를 바꾸지 않고 내용만 옮긴다
  for (const from of saved.members) {
    const to = (state.members as Member[]).find((m) => m.id === from.id)
    if (!to) {
      ;(state.members as Member[]).push(from)
      continue
    }
    if (drafting && to.id === mine) continue
    for (const k of Object.keys(to)) if (!(k in from)) delete to[k]
    Object.assign(to, from)
  }
  for (const m of state.members as Member[]) m.isMe = m.id === mine
  state.profiles = saved.profiles as typeof state.profiles
  refresh()
}

/** 같은 브라우저의 다른 창에서 바꾸면 바로 따라간다 */
export const watchOtherTabs = (redraw: () => void) =>
  addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY && e.key !== null) return
    if (!e.newValue) return
    let saved = null
    try {
      saved = mend(JSON.parse(e.newValue))
    } catch {}
    if (!saved) return
    adopt(saved)
    if (!DRAFTING.includes(state.screen) && state.screen !== 'login' && state.screen !== 'campus') redraw()
  })


