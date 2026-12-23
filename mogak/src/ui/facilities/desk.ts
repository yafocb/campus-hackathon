import { dayLabel, el, esc } from '../dom.js'
import { allTasks, isLate, me, reviewersFor, state } from '../../state/store.js'
import { myTasksPanel } from '../panels/tasks.js'
import { history, note, tally, type Task } from './parts.ts'

/** 개인 책상: 내 담당 업무, 상태, 목표일, 결과물, 검토 요청 */
export const deskView = () => {
  const root = el('div') as HTMLElement
  const { works, days } = state.plan
  const tasks = allTasks() as Task[]
  const mine = tasks.filter((t) => works[t.id].doer === me().id)
  const count = (s: string) => mine.filter((t) => works[t.id].status === s).length
  const asks = tasks.filter((t) => works[t.id].status === 'submitted' && reviewersFor(t.id).includes(me().id)).length
  root.append(
    tally([
      ['할 일', count('todo')],
      ['검토 대기', count('submitted')],
      ['검토 완료', count('done')],
      ['내가 검토할 것', asks],
    ]),
  )
  const next = mine.filter((t) => works[t.id].status === 'todo' && days[t.id]).sort((a, b) => days[a.id].localeCompare(days[b.id]))[0]
  if (next) root.append(el('p', { class: 'next' }, `먼저 할 일 <b class="${isLate(next.id) ? 'late' : ''}">${dayLabel(days[next.id])}</b> ${esc(next.title)}`))
  else if (mine.length) root.append(note('남은 할 일이 없어요.'))
  root.append(myTasksPanel(true, (card: HTMLElement, t: Task) => card.append(history(t))))
  return root
}
