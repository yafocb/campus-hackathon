import { suggestBalance } from '../domain/balance.js'
import { acknowledgeLevel, allTasks, isLocked, me, newLevel, requestHelp, state } from '../state/store.js'
import { el, esc } from './dom.js'

export const levelNotice = () => {
  const n = newLevel()
  if (!n) return null
  const e = el('div', { class: 'card nudge', role: 'status' })
  e.innerHTML = `
    <h5>레벨 ${n.level} 달성</h5>
    <div>새로 열린 것: ${n.items.map((t) => esc(t.name)).join(', ')}</div>
    <div class="actions"><button class="btn sm primary" id="gotIt">확인</button></div>`
  e.querySelector('#gotIt').onclick = acknowledgeLevel
  return e
}

export const dismissed = new Set()

export const balanceNotice = () => {
  if (isLocked()) return null
  const n = state.plan.result?.points ?? {}
  const e = suggestBalance(
    state.members,
    allTasks().map((r) => ({
      taskId: r.id,
      title: r.title,
      ownerId: r.ownerId ?? '',
      points: n[r.id] ?? r.hours,
      done: r.done,
    })),
  )
  if (!e || e.fromId !== me().id || state.plan.works[e.taskId].help) return null
  const t = `${state.current}|${e.taskId}|${e.toId}`
  if (dismissed.has(t)) return null
  const i = el('div', { class: 'card nudge' })
  i.innerHTML = `
    <h5>⚖️ 도움을 요청해 볼까요?</h5>
    <div>${esc(e.reason)}</div>
    <div style="margin-top:6px"><b>${esc(e.taskTitle)}</b> 하나를 넘기면 비슷해져요.</div>
    <div class="actions">
      <button class="btn sm primary" id="apply">도움 요청</button>
      <button class="btn sm ghost" id="skip">나중에</button>
    </div>
  `
  i.querySelector('#apply').onclick = () => requestHelp(e.taskId)
  i.querySelector('#skip').onclick = () => {
    dismissed.add(t)
    i.remove()
  }
  return i
}
