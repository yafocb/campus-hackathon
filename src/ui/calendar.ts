import { esc, h, shortDay } from './dom'
import { toast } from './toast'
import { calendarWeeks, CROWD, loadOf, timeOf } from '../core/calendar'
import { DATE_NAMES, todayText, type Deadline } from '../core/dates'
import { buildIcs, icsEvents, icsName } from '../core/ics'
import type { PlanTask } from '../core/types'
import { dueDay, me, phase } from '../state/store'
import type { Quest } from '../state/types'

/**
 * 진척도 탭의 날짜별 보기. 작업을 목표일 자리에 놓아서 무엇이 언제까지이고 어느 날에 몰렸는지 보여 준다.
 * 넓은 화면에서는 한 줄이 한 주인 달력, 휴대폰에서는 일이 있는 날만 세로로 늘어놓은 목록이다. 둘 다 같은 요소이고 모양만 calendar.css가 바꾼다.
 */

/** 앞서 끝낸 주를 펼쳐 두었는지. 다시 그려도 유지한다 */
let early = false

const dayOf = (t: PlanTask, q: Quest): string => q.plan.days[t.id] || dueDay(q)
const isDone = (t: PlanTask, q: Quest): boolean => q.plan.works[t.id].status === 'done'

type Mark = Deadline & { kind: keyof typeof DATE_NAMES }
const marksOf = (q: Quest): Mark[] => q.project.dates.filter((d): d is Mark => !!d.kind && !!d.day)
const markText = (d: Mark): string => esc(`${DATE_NAMES[d.kind]} ${timeOf(d)}`.trim())

/** 제목 한 줄: 늦은 일과 이번 주에 끝낼 일, 그리고 몰린 날. 자리가 모자라면 가운뎃점에서 두 줄로 나뉜다 */
export const dayTitle = (q: Quest): string => {
  if (q.finishedAt) return `${shortDay(todayText(new Date(q.finishedAt)))}에 모두 마쳤어요`
  const left = q.plan.tasks.filter((t) => !isDone(t, q)).map((t) => ({ day: dayOf(t, q), late: phase(t.id, q) === 'late' }))
  if (!left.length) return '모든 일을 끝냈어요'
  const { late, week, next, peak } = loadOf(left, todayText())
  const now = [late ? `늦은 일 ${late}개` : '', week ? `이번 주에 끝낼 일 ${week}개` : ''].filter((x) => !!x).join(', ')
  const two = (a: string, b: string) => `<span class="two"><span>${a}</span> <span><i>·</i> ${b}</span></span>`
  if (peak) return two(now || '이번 주에 끝낼 일은 없어요', `${peak.day === todayText() ? '오늘' : `${shortDay(peak.day)}에`} ${peak.count}개가 몰려 있어요`)
  return now ? `${now}가 있어요` : two('이번 주에 끝낼 일이 없어요', `다음은 ${shortDay(next)}이에요`)
}

/** first는 달력이 시작하는 날. 월은 그날과 새 달의 첫날에만 적는다 */
const dayBox = (day: string, first: boolean, q: Quest, today: string, cell: (t: PlanTask) => string): string => {
  // 남은 일을 먼저, 끝난 일은 그 아래에 조용히 둔다
  const tasks = q.plan.tasks.filter((t) => dayOf(t, q) === day).sort((a, b) => Number(isDone(a, q)) - Number(isDone(b, q)))
  const marks = marksOf(q).filter((d) => d.day === day)
  const left = tasks.filter((t) => !isDone(t, q)).length
  const busy = left >= CROWD ? `${left}개 몰림` : ''
  const now = day === today
  const date = new Date(`${day}T12:00:00`)
  const label = [date.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' }), now ? '오늘' : '', busy, ...marks.map(markText)]
  // 아무것도 없는 날은 자리만 지킨다. 휴대폰에서는 빼고, 읽어 주는 프로그램도 건너뛴다
  const empty = !now && !tasks.length && !marks.length
  return `<div class="day ${now ? 'today' : day < today ? 'past' : ''}${first || day.endsWith('-01') ? ' month' : ''}" ${empty ? 'data-empty aria-hidden="true"' : `role="group" aria-label="${label.filter((x) => !!x).join(', ')}"`}>
    <p class="date"><b><span>${date.getMonth() + 1}/</span>${date.getDate()}</b><small>${date.toLocaleDateString('ko-KR', { weekday: 'short' })}</small>${now ? '<i class="here">오늘</i>' : ''}${busy ? `<strong>${busy}</strong>` : ''}</p>
    <div class="things">${marks.map((d) => `<p class="mark-day ${d.kind}">${markText(d)}</p>`).join('')}${tasks.map(cell).join('')
      || (now && !marks.length ? '<p class="none">끝낼 일이 없어요</p>' : '')}</div></div>`
}

/** 달력 전체. 칸은 진척도 화면의 것을 그대로 받아서, 누르면 열리는 내용도 같다 */
export const calendar = (q: Quest, cell: (t: PlanTask) => string): HTMLElement => {
  const today = q.finishedAt ? '' : todayText()
  const days = (done: boolean) => q.plan.tasks.filter((t) => isDone(t, q) === done).map((t) => dayOf(t, q))
  const { past, weeks } = calendarWeeks({ done: days(true), left: days(false), marks: marksOf(q).map((d) => d.day), today })
  const old = past.flat()
  const week = (hide: boolean) => (w: string[], i: number) =>
    `<div class="week" ${hide ? 'data-old hidden' : ''}>${w.map((day, k) => dayBox(day, !i && !k, q, today, cell)).join('')}</div>`
  const wrap = h('div', { class: 'cal' }, `
    ${past.length ? '<button class="link" data-early></button>' : ''}
    <div class="week-names" aria-hidden="true">${[...'월화수목금토일'].map((d) => `<span>${d}</span>`).join('')}</div>
    ${past.map(week(true)).join('')}${weeks.map(week(false)).join('')}`)

  const more = wrap.querySelector<HTMLButtonElement>('[data-early]')
  const fold = () => {
    wrap.querySelectorAll<HTMLElement>('[data-old]').forEach((w) => (w.hidden = !early))
    more!.textContent = early ? '앞서 끝낸 일 접기' : `앞서 끝낸 일 ${days(true).filter((d) => old.includes(d)).length}개 보기`
    more!.setAttribute('aria-expanded', String(early))
  }
  if (more) {
    more.onclick = () => {
      early = !early
      fold()
    }
    fold()
  }
  if (icsEvents(q, me().id, todayText()).length && !q.finishedAt) wrap.appendChild(exportBox(q))
  return wrap
}

/* ---------------- 내 달력에 넣기 ---------------- */

const exportBox = (q: Quest): HTMLElement => {
  const box = h('div', { class: 'to-cal' }, `<p><b>내 달력에 넣어 두면 하루 전에 알려 줘요</b>
    <span class="muted">내 목표일과 제출일이 들어가요. 날짜가 바뀌면 다시 넣어 주세요.</span></p>
    <button class="btn" id="ics">내 달력에 넣기</button>`)
  box.querySelector('button')!.onclick = () => {
    const events = icsEvents(q, me().id, todayText())
    const a = h('a', { href: URL.createObjectURL(new Blob([buildIcs(events)], { type: 'text/calendar;charset=utf-8' })), download: icsName(q.project.name) })
    a.click()
    // 휴대폰은 받을지 먼저 물어봐서, 답할 때까지 파일을 남겨 둔다
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
    toast(`달력 파일을 받았어요. 파일을 열면 일정 ${events.length}개가 내 달력에 들어가요.`)
  }
  return box
}
