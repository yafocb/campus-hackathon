import { dday, h, shortDay } from './dom'
import { toast } from './toast'
import { round1 } from '../core/fair'
import { todayText } from '../core/dates'
import { changeText } from '../core/vote'
import { contribution, daysLeft, dueDay, dueTime, goneOf, inbox, me, memberById, overallProgress, teamOf, type Ask } from '../state/store'
import type { Quest } from '../state/types'

/** 앱 밖(단톡방, 과제 게시판)에 붙여 넣을 글을 만든다. 이름은 별명만 쓴다 */

/** 누르면 글을 복사하는 버튼. 복사가 막힌 브라우저에서는 직접 복사할 수 있게 글을 띄운다 */
export const copyButton = (label: string, textOf: () => string): HTMLElement => {
  const wrap = h('div', { class: 'copy' })
  const btn = h('button', { class: 'btn sm' }, label)
  const byHand = () => {
    const box = h('textarea', { rows: '7', readonly: '', 'aria-label': label })
    box.value = textOf()
    wrap.replaceChildren(btn, box)
    box.select()
  }
  btn.onclick = () => {
    if (!navigator.clipboard) return byHand()
    navigator.clipboard.writeText(textOf()).then(() => {
      btn.textContent = '복사했어요'
      toast('복사했어요. 원하는 곳에 붙여 넣으세요')
      setTimeout(() => (btn.textContent = label), 1500)
    }, byHand)
  }
  wrap.appendChild(btn)
  return wrap
}

const askLine = ({ kind, task, who, motion }: Ask): string => {
  const name = memberById(who)?.name ?? ''
  const title = `‘${task?.title ?? ''}’`
  switch (kind) {
    case 'offer': return `${title} 도와주겠다는 ${name}님에게 답하기`
    case 'keep': return `${title} 계속할지 답하기`
    case 'review': return `${title} 결과물 확인하기 (${name}님이 올림)`
    case 'finish': return '최종 제출 확인하기'
    case 'vote': return `${changeText(motion!.change)} 찬반 고르기 (${name}님 제안)`
    case 'open': return `${title} 맡을 사람 찾는 중`
    case 'help': return `${title} 도움 요청 보기 (${name}님)`
  }
}

/** 나를 뺀 팀원 중 답할 것이 있는 사람과 그 내용 */
const waitingOn = (q: Quest) =>
  teamOf(q)
    .filter((m) => m.id !== me().id)
    .map((m) => ({ name: m.name, asks: inbox(m.id).filter((a) => a.quest === q) }))
    .filter((x) => x.asks.length)

/** 답을 기다리는 일이 있을 때만 단톡방에 알릴 글을 만든다. 독촉이 아니라 답해야 남이 움직이는 일만 적는다 */
export const noticeText = (q: Quest): string => {
  const people = waitingOn(q)
  if (!people.length) return ''
  return [
    `[${q.project.name}] 답을 기다리고 있어요`,
    ...people.map((p) => `\n${p.name}\n${p.asks.map((a) => `- ${askLine(a)}`).join('\n')}`),
    `\n최종 제출 ${shortDay(dueDay(q))} ${dueTime(q)} (${dday(daysLeft(q))})`,
  ].join('\n')
}

/** 누가 무엇을 했는지. 순위를 매기지 않고, 다른 팀원이 확인한 것만 적는다 */
export const reportText = (q: Quest): string => {
  const { tasks, works, result } = q.plan
  const gone = goneOf(q)
  const people = [...teamOf(q), ...gone].map((m) => {
    const c = contribution(m.id, q)
    const did = tasks.filter((t) => works[t.id].doer === m.id && works[t.id].status === 'done')
    return [
      `\n${m.name}${gone.includes(m) ? ' (나간 팀원)' : ''}: 맡은 ${round1(c.assigned)}점, 끝낸 ${round1(c.finished)}점${c.helped ? ` (더 맡은 일 ${round1(c.helped)}점)` : ''}${c.passed ? `, 넘긴 ${round1(c.passed)}점` : ''}`,
      ...did.map((t) => {
        const last = works[t.id].rounds.at(-1)!
        return `- ${t.title} ${round1(result!.points[t.id])}점 · ${shortDay(todayText(new Date(last.at)))} 제출, ${memberById(last.ok!.by)?.name} 확인`
      }),
    ].join('\n')
  })
  return [
    `${q.project.name} 기여 기록 (${todayText()}, 진척도 ${Math.round(overallProgress(q) * 100)}%)`,
    '점수는 작업별 표준 시간에 기피 업무 가산점을 곱한 값이고, 다른 팀원이 확인한 작업만 셉니다.',
    ...people,
  ].join('\n')
}
