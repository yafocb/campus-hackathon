import { esc, h, pct } from './dom'
import { tellHidden } from './hidden'
import { changeText, editText, needed, type Change, type Edit, type Motion } from '../core/vote'
import { dropTask } from '../core/plan'
import { progressOf } from '../core/progress'
import { propose, vote } from '../state/project'
import { teamEffect } from '../state/team'
import { me, memberById, motionTask, quest, state, votersIn, within } from '../state/store'
import type { Quest } from '../state/types'

/** 혼자 정할 수 없는 일을 팀에 묻는 화면: 제안하는 칸과, 찬반을 고르는 줄 */

/**
 * 버튼을 누르면 그 자리에 열리는 작은 입력 칸.
 * 규칙에 어긋나면 보내지 않고 그 이유를 칸 아래에 보여 준다.
 */
export const miniForm = (html: string, send: (d: FormData) => void): HTMLFormElement => {
  const form = h('form', { class: 'mini-form' }, `${html}<p class="form-error" role="alert" hidden></p>`)
  form.onsubmit = (e) => {
    e.preventDefault()
    const error = form.querySelector<HTMLElement>('.form-error')!
    try {
      error.hidden = true
      send(new FormData(form))
      tellHidden()
    } catch (err) {
      error.textContent = err instanceof Error ? err.message : '다시 시도해 주세요'
      error.hidden = false
    }
  }
  return form
}

/** 같은 자리에 칸을 하나만 연다. 같은 버튼을 다시 누르면 닫힌다 */
export const openIn = (slot: HTMLElement, key: string, make: () => HTMLElement) => {
  const same = slot.dataset.open === key
  slot.replaceChildren()
  slot.dataset.open = same ? '' : key
  if (same) return
  const el = make()
  slot.appendChild(el)
  el.querySelector<HTMLElement>('input:not([type=checkbox]), textarea')?.focus()
}

/** 이유를 적어 팀에 제안하는 칸. fields는 바꿀 값, hint는 바뀌면 어떻게 되는지 */
export const proposeForm = (changeOf: (d: FormData) => Change, hint: string, fields = ''): HTMLFormElement =>
  miniForm(
    `<p class="muted">${hint} 팀원 과반이 찬성하면 바뀌어요.</p>${fields}
     <div class="line"><input name="why" maxlength="100" placeholder="이유를 적어 주세요" aria-label="이유" />
     <button class="btn sm primary">팀에 제안하기</button></div>`,
    (d) => propose(changeOf(d), String(d.get('why'))),
  )

/** 작업을 지우면 진척도가 어떻게 달라지는지 */
export const removeEffect = (taskId: string, q: Quest = quest()): string => {
  const { tasks, works } = q.plan
  const [now, after] = [progressOf(tasks, works), progressOf(dropTask(tasks, taskId), works)].map(pct)
  return `지우면 진척도가 ${now}에서 ${after}로 바뀌고, 맡은 점수는 그대로예요.`
}

/** 작업을 고치면 무엇이 달라지는지. 시간이 바뀌면 진척도도 달라진다 */
const editEffect = (c: Edit, q: Quest): string => {
  const { tasks, works } = q.plan
  const next = tasks.map((t) => (t.id === c.taskId ? { ...t, hours: c.hours } : t))
  const [now, after] = [progressOf(tasks, works), progressOf(next, works)].map(pct)
  return `${esc(editText(tasks.find((t) => t.id === c.taskId)!, c))}.${now === after ? '' : ` 통과되면 진척도가 ${now}에서 ${after}로 바뀌어요.`}`
}

const effect = (m: Motion, q: Quest): string => {
  if (m.change.kind === 'remove') return removeEffect(m.change.taskId, q)
  if (m.change.kind === 'edit') return editEffect(m.change, q)
  if (m.change.kind === 'handover') return '통과되면 맡을 사람을 새로 찾아요.'
  if (m.change.kind === 'due') return '통과되면 남은 작업의 목표일도 다시 잡아요.'
  if (m.change.kind === 'leave' || m.change.kind === 'join') return `통과되면 ${esc(teamEffect(m.change, q))}`
  if (m.change.kind === 'scrap') return '통과되면 작업, 결과물, 토론이 모두 지워져요.'
  return ''
}

/** 제안 한 줄: 무엇을, 누가, 왜, 지금 표. 목록 안에 넣을 수 있게 글자로 돌려준다 */
export const motionText = (m: Motion, q: Quest = quest()): string => {
  const voters = votersIn(m, q)
  const count = (yes: boolean) => voters.filter((id) => m.votes[id] === yes).length
  const title = motionTask(m, q)
  return `<b>${esc(changeText(m.change))}${title ? `: ${esc(title)}` : ''}</b>
    <span>${esc(memberById(m.by)?.name ?? '')}님 제안 · ${esc(m.why)}</span>
    <span class="muted">${effect(m, q)} 찬성 ${count(true)}, 반대 ${count(false)} (${needed(voters)}명이 찬성하면 바뀌어요)</span>`
}

/** 한쪽을 권하지 않게 두 버튼을 똑같이 그린다 */
export const voteButtons = (m: Motion): string =>
  `<button class="btn sm" data-vote="${m.id}" data-yes="1">찬성</button><button class="btn sm" data-vote="${m.id}">반대</button>`

/** el 안의 찬성·반대 버튼을 켠다 */
export const bindVotes = (el: HTMLElement, questId = state.current) =>
  el.querySelectorAll<HTMLButtonElement>('[data-vote]').forEach((b) => {
    b.onclick = () => within(questId, () => vote(b.dataset.vote!, !!b.dataset.yes))
  })

/** 내가 답할 제안 */
export const myVotes = (q: Quest = quest()): Motion[] =>
  q.motions.filter((m) => !m.end && !(me().id in m.votes) && votersIn(m, q).includes(me().id))
