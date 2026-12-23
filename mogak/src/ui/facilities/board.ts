import { suggestBalance } from '../../domain/balance.js'
import { dayKey } from '../../domain/dates.js'
import { fairnessOf, imbalance, type Fairness, type FairRow } from '../../domain/fairness.ts'
import { roleOf } from '../../domain/roles.js'
import { round1 } from '../../domain/split.js'
import { changesOf, extras } from '../../state/extras.ts'
import { allTasks, blockersOf, isLate, isLocked, losesTrophyIf, me, progressOf, reassignTask, reviewersFor, state, titleOf } from '../../state/store.js'
import { isDemo } from '../../state/people.ts'
import { el, esc, percent, timeAgo } from '../dom.js'
import { face } from '../face.js'
import { taskCard } from '../panels/tasks.js'
import { history, nameOf, note, recentChanges, section, tally, type Person, type Task } from './parts.ts'

const LABEL = { good: '순조로움', slow: '조금 늦음', check: '확인 필요', idle: '업무 없음' } as const

/** 확인한 사람과 때. 기록이 없는 예전 업무는 비워 둔다 */
const confirmedBy = (id: string) => {
  const last = changesOf(id, titleOf(id)).filter((c) => c.kind === 'confirm').at(-1)
  return last ? { by: last.who, at: last.at } : null
}

export const teamFairness = () => {
  const { plan, members } = state
  return fairnessOf({
    members,
    tasks: plan.tasks,
    works: plan.works,
    owner: plan.result?.owner ?? {},
    points: plan.result?.points ?? {},
    days: plan.days,
    blockers: blockersOf,
    reviewers: reviewersFor,
    confirmed: confirmedBy,
    today: dayKey(),
  })
}

const statusText = (r: FairRow) =>
  r.status === 'done'
    ? r.confirmed
      ? `${nameOf(r.confirmed.by)}님이 ${timeAgo(r.confirmed.at)} 검토`
      : '검토 완료'
    : r.status === 'submitted'
      ? '검토 대기'
      : r.blocked.length
        ? '앞 업무 기다림'
        : r.late
          ? `<span class="late">${r.late}일 지남</span>`
          : '진행 전'

/** 팀원 한 명: 진행률과 그 근거 */
const person = (p: Fairness) => {
  const m = (state.members as Person[]).find((x) => x.id === p.id)!
  const role = m.role ? roleOf(m.role) : null
  const goal = Math.max(p.assigned, p.held, 0.1)
  const box = el('details', { class: 'fair' }) as HTMLDetailsElement
  box.innerHTML = `
    <summary>
      ${face(m)}
      <span class="grow">
        <span class="top"><b>${esc(p.name)}</b>${p.id === me().id ? '<em>나</em>' : isDemo(p.id) ? '<em class="bot">가상</em>' : ''}
          ${role ? `<span class="pill" style="border-color:${role.color};color:${role.color}">${role.emoji} ${role.label}</span>` : ''}
          <span class="state ${p.state}">${LABEL[p.state]}</span></span>
        <span class="split" role="img" aria-label="검토 완료 ${round1(p.finished)}점, 검토 대기 ${round1(p.waiting)}점, 몫 ${round1(goal)}점">
          <i class="done" style="width:${percent(p.finished / goal)}"></i><i class="wait" style="width:${percent(p.waiting / goal)}"></i></span>
        <span class="muted small"><b>${percent(p.finished / goal)}</b> · 검토 완료 ${round1(p.finished)}점 / 맡은 ${round1(p.held)}점 · ${esc(p.why)}</span>
      </span>
    </summary>
    <table class="proof">
      <thead><tr><th>업무</th><th>점수</th><th>상태</th></tr></thead>
      <tbody>${p.rows.map((r) => `<tr><td>${esc(r.title)}${r.helped ? ' <em>대신 맡음</em>' : ''}</td><td class="mono">${r.hours}시간${r.points === r.hours ? '' : ` ×${round1(r.points / r.hours)}`} = ${round1(r.points)}</td><td>${statusText(r)}</td></tr>`).join('') || '<tr><td colspan="3">맡은 업무가 없어요</td></tr>'}</tbody>
    </table>
    <p class="muted small">처음 나눈 몫 ${round1(p.assigned)}점${p.helped ? ` · 대신 해 준 일 ${round1(p.helped)}점` : ''}${p.passed ? ` · 넘긴 일 ${round1(p.passed)}점` : ''} · 다른 팀원 결과물 검토 ${p.reviews}번</p>`
  return box
}

/** 담당자를 바꿀 수 있는 업무 (아직 결과물이 없는 것) */
const reassign = () => {
  const open = (state.plan.tasks as Task[]).filter((t) => state.plan.works[t.id].status === 'todo')
  if (isLocked() || !open.length) return null
  const form = el('form', { class: 'swap' }) as HTMLFormElement
  form.innerHTML = `
    <select name="task" aria-label="바꿀 업무">${open.map((t) => `<option value="${t.id}">${nameOf(state.plan.works[t.id].doer)} · ${esc(t.title)}</option>`).join('')}</select>
    <select name="to" aria-label="새 담당자">${(state.members as Person[]).map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>
    <button class="btn sm">담당 바꾸기</button>
    <p class="muted small" role="status"></p>`
  const task = form.querySelector<HTMLSelectElement>('[name=task]')!
  const to = form.querySelector<HTMLSelectElement>('[name=to]')!
  const say = form.querySelector('p')!
  const button = form.querySelector('button')!
  const check = () => {
    const now = state.plan.works[task.value].doer
    button.disabled = now === to.value
    say.textContent = now === to.value ? '지금 담당자와 다른 사람을 골라 주세요.' : losesTrophyIf(task.value) ? '넘기면 지금 담당자는 트로피 조건을 채우지 못해요. 팀과 먼저 의논하세요.' : '누가 언제 바꿨는지 변경 이력에 남아요.'
  }
  task.onchange = () => {
    to.value = (state.members as Person[]).find((m) => m.id !== state.plan.works[task.value].doer)!.id
    check()
  }
  to.onchange = check
  task.onchange(new Event('change'))
  form.onsubmit = (e) => {
    e.preventDefault()
    reassignTask(task.value, to.value)
  }
  return form
}

/** 팀 칠판: 전체 진행률, 팀원별 진행률과 근거, 지연·검토 대기 업무 */
export const boardView = () => {
  const root = el('div') as HTMLElement
  const tasks = allTasks() as Task[]
  const works = state.plan.works
  const rate = progressOf()
  const count = (f: (t: Task) => boolean) => tasks.filter(f).length
  const late = tasks.filter((t) => isLate(t.id))
  const waiting = tasks.filter((t) => works[t.id].status === 'submitted')
  const people = teamFairness()
  const { gap } = imbalance(people)

  const top = el(
    'section',
    { class: 'board-top' },
    `<span class="muted">팀 진행률 · 검토까지 끝난 업무의 예상 시간 기준</span><strong id="boardRate">${percent(rate)}</strong><span class="bar"><i style="width:${percent(rate)}"></i></span>`,
  ) as HTMLElement
  top.append(
    tally([
      ['검토 완료', count((t) => works[t.id].status === 'done')],
      ['검토 대기', waiting.length],
      ['진행 전', count((t) => works[t.id].status === 'todo')],
      ['지연', late.length, late.length > 0],
    ]),
  )
  root.append(top)

  const team = section('팀원별 진행률', null)
  for (const p of people) team.append(person(p))
  team.append(note('이름을 누르면 점수가 어떻게 나왔는지 볼 수 있어요. 접속 시간이나 앉아 있던 시간은 세지 않아요.'))
  root.append(team)

  const review = section('검토 대기', waiting.length)
  for (const t of waiting) {
    const card = taskCard(t, true) as HTMLElement
    card.append(history(t))
    review.append(card)
  }
  if (!waiting.length) review.append(note('검토를 기다리는 결과물이 없어요.'))
  root.append(review)

  const slow = section('지연 업무', late.length)
  for (const t of late) slow.append(taskCard(t))
  if (!late.length) slow.append(note('목표일이 지난 업무가 없어요.'))
  root.append(slow)

  const points = state.plan.result?.points ?? {}
  const tip = suggestBalance(
    state.members,
    tasks.map((t) => ({ taskId: t.id, title: t.title, ownerId: t.ownerId ?? '', points: points[t.id] ?? t.hours, done: !!t.done })),
  )
  const balance = section('업무량 균형', gap < 1.05 ? '고름' : `차이 ${round1(gap)}점`)
  const most = Math.max(1, ...people.map((p) => p.held))
  balance.append(
    el(
      'ul',
      { class: 'loads' },
      people.map((p) => `<li><span>${esc(p.name)}</span><span class="bar"><i style="width:${percent(p.held / most)}"></i></span><span class="mono">${round1(p.held)}점</span></li>`).join(''),
    ),
  )
  if (tip) balance.append(el('p', { class: 'small' }, `${esc(tip.reason)} <b>${esc(tip.taskTitle)}</b> 업무를 옮겨 보세요.`))
  const swap = reassign()
  if (swap) balance.append(swap)
  root.append(balance)

  if (extras().changes.length) root.append(section('최근 변경', null, recentChanges(12)))
  return root
}
