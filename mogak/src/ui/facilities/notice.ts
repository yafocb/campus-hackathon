import { dayKey, daysBetween } from '../../domain/dates.js'
import { addNotice, extras, removeNotice } from '../../state/extras.ts'
import { allTasks, blockersOf, daysLeft, dueDay, isLocked, me, state } from '../../state/store.js'
import { dday, el, esc, timeAgo } from '../dom.js'
import { addForm, dateText, nameOf, note, section, wire, type Task } from './parts.ts'

/** 이 날 수 안에 목표일이 오면 마감 임박 */
const SOON = 3

const line = (t: Task) => {
  const work = state.plan.works[t.id]
  const wait = work.status === 'todo' && blockersOf(t.id).length
  return `<li class="${work.doer === me().id ? 'mine' : ''}"><span>${esc(t.title)}</span><span class="owner">${nameOf(work.doer)}${work.status === 'submitted' ? ' · 검토 대기' : wait ? ' · 앞 업무 기다림' : ''}</span></li>`
}

/** 안내판: 공지, 마감 임박, 날짜별 일정 */
export const noticeView = () => {
  const root = el('div') as HTMLElement
  const today = dayKey()
  const { works, days } = state.plan
  const open = (allTasks() as Task[]).filter((t) => works[t.id].status !== 'done' && days[t.id])
  const left = (t: Task) => daysBetween(days[t.id], today)
  const end = dueDay()

  if (end) root.append(el('p', { class: 'next' }, `프로젝트 마감 <b class="${daysLeft() <= SOON ? 'late' : ''}">${dday(daysLeft())}</b> ${dateText(end)}`))

  const soon = open.filter((t) => left(t) <= SOON).sort((a, b) => days[a.id].localeCompare(days[b.id]))
  const near = section('마감 임박', soon.length)
  near.append(
    soon.length
      ? el(
          'ul',
          { class: 'due-list' },
          soon.map((t) => `<li><b class="${left(t) < 0 ? 'late' : ''}">${left(t) < 0 ? `${-left(t)}일 지남` : left(t) ? `${left(t)}일 남음` : '오늘'}</b><span>${esc(t.title)}</span><span class="owner">${nameOf(works[t.id].doer)}</span></li>`).join(''),
        )
      : note(`${SOON}일 안에 끝내야 하는 업무가 없어요.`),
  )
  root.append(near)

  const { notices } = extras()
  const board = section('공지', notices.length)
  const list = el(
    'ul',
    { class: 'notes' },
    notices.map((n) => `<li><p>${esc(n.text)}</p><span class="owner">${nameOf(n.by)} · ${timeAgo(n.at)}</span>${isLocked() ? '' : `<button class="x" data-drop="${n.id}" aria-label="공지 지우기">✕</button>`}</li>`).join(''),
  ) as HTMLElement
  wire(list, 'drop', removeNotice)
  board.append(notices.length ? list : note('붙어 있는 공지가 없어요.'))
  if (!isLocked()) board.append(addForm('notice', '팀에 알릴 내용', '붙이기', addNotice))
  root.append(board)

  const byDay = new Map<string, Task[]>()
  for (const t of open.sort((a, b) => days[a.id].localeCompare(days[b.id]))) byDay.set(days[t.id], [...(byDay.get(days[t.id]) ?? []), t])
  if (end && !state.quests.find((q: { id: string }) => q.id === state.current)?.finishedAt && !byDay.has(end)) byDay.set(end, [])
  const plan = section('일정', null)
  plan.append(
    byDay.size
      ? el(
          'ol',
          { class: 'days' },
          [...byDay]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([day, list]) => `<li class="${day === today ? 'today' : day < today ? 'past' : ''}"><b>${dateText(day)}</b><ul>${list.map(line).join('')}${day === end ? '<li class="end"><span>프로젝트 마감</span></li>' : ''}</ul></li>`)
            .join(''),
        )
      : note('남은 일정이 없어요.'),
  )
  root.append(plan)
  return root
}
