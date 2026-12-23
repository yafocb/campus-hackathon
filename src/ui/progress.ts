import { dayText, dday, esc, h, pct, shortDay } from './dom'
import { calendar, dayTitle } from './calendar'
import { portrait } from './portrait'
import { taskRow } from './taskRow'
import { DATE_NAMES } from '../core/dates'
import { round1 } from '../core/fair'
import { hoursOf, type Phase } from '../core/progress'
import type { PlanTask } from '../core/types'
import {
  allDone, allTasks, daysLeft, dueDay, dueTime, emit, goneOf, lateOf, locked, me, memberById, movers, overallProgress, phase, planned, quest, state,
  teamOf, turn,
} from '../state/store'
import type { Quest } from '../state/types'

/**
 * 진척도를 한눈에 보여 주는 부품. 프로젝트 화면, 대시보드, 팀 탭, 3D 공간이 함께 쓴다.
 * 작업 하나가 칸 하나다. 확인까지 끝난 칸만 꽉 채우고 나머지는 빗금이나 빈칸으로 두어서, 채워진 만큼이 그대로 진척도다.
 * 색만으로 구분하지 않고 기호와 이름을 늘 함께 적는다. 모양과 색은 progress.css에 있다.
 */

/** 놓는 순서와 이름: 끝난 것부터, 아직 차례가 아닌 것까지 */
const LOOKS: Record<Phase, [sign: string, name: string]> = {
  done: ['✓', '완료'],
  review: ['◐', '확인 대기'],
  late: ['!', '늦음'],
  now: ['▶\uFE0E', '지금 할 일'],
  open: ['?', '맡을 사람 없음'],
  next: ['', '다음 차례'],
}
const PHASES = Object.keys(LOOKS) as Phase[]

const nameOf = (id: string) => memberById(id)?.name ?? ''
export const sign = (p: Phase) => `<i class="sign" aria-hidden="true">${LOOKS[p][0]}</i>`

/** 상태마다 모은 작업. 비어 있는 상태는 뺀다 */
const byPhase = (q: Quest, tasks: PlanTask[]): [Phase, PlanTask[]][] =>
  PHASES.map((p): [Phase, PlanTask[]] => [p, tasks.filter((t) => phase(t.id, q) === p)]).filter(([, list]) => list.length)

const doneCount = (q: Quest, tasks: PlanTask[]) => tasks.filter((t) => q.plan.works[t.id].status === 'done').length

/** 단계(대주제)를 계획한 순서대로 */
const stagesOf = (q: Quest): { name: string; tasks: PlanTask[] }[] =>
  [...new Set(q.plan.tasks.map((t) => t.topic))].map((name) => ({ name, tasks: q.plan.tasks.filter((t) => t.topic === name) }))

/** 아직 끝나지 않은 첫 단계. 앞 단계는 모두 끝났다는 뜻이다 */
const stageNow = (q: Quest): string => stagesOf(q).find((s) => doneCount(q, s.tasks) < s.tasks.length)?.name ?? ''

/** 사람끼리 견줄 때 쓰는 눈금 */
interface Scale {
  /** 막대를 끝까지 채우는 부담 점수 */
  full: number
  /** + 표시를 붙일 작업 (더 맡은 일, 새로 맡는 일) */
  plus: (t: PlanTask) => boolean
}

/**
 * 게이지. 칸의 너비가 걸리는 시간이라서, 채워진 너비가 진척도와 같다.
 * scale을 넘기면 칸을 부담 점수로 재고, 막대의 길이도 full에 견준 만큼만 그린다.
 */
export const gauge = (q: Quest = quest(), tasks: PlanTask[] = q.plan.tasks, small = true, scale?: Scale): string => {
  const groups = byPhase(q, tasks)
  const size = (t: PlanTask) => (scale && q.plan.result?.points[t.id]) || t.hours
  const length = scale ? ` style="--len:${(tasks.reduce((a, t) => a + size(t), 0) / scale.full).toFixed(4)}"` : ''
  return `<span class="gauge ${small ? 'small' : ''}"${length} role="img" aria-label="${groups.map(([p, list]) => `${LOOKS[p][1]} ${list.length}개`).join(', ') || '작업 없음'}">${groups
    .flatMap(([p, list]) => list.map((t) => `<i class="ph-${p}${scale?.plus(t) ? ' plus' : ''}" style="--w:${size(t)}" title="${esc(t.title)}${scale ? ` ${round1(size(t))}점` : ''} · ${LOOKS[p][1]}"></i>`)).join('')}</span>`
}

/** 퍼센트가 무엇의 몇 퍼센트인지. 작업 수로 센 것과 다르게 보일 수 있어서 시간을 함께 적는다 */
export const basis = (q: Quest = quest()): string => {
  const { done, all } = hoursOf(q.plan.tasks, q.plan.works)
  return `${all}시간 중 ${done}시간`
}

/* ---------------- 맨 위 요약 ---------------- */

/** 색과 기호의 뜻, 그리고 작업 수 */
const legend = (q: Quest): string =>
  `<ul class="legend">${byPhase(q, q.plan.tasks).map(([p, list]) => `<li class="ph-${p}">${sign(p)}${LOOKS[p][1]} <b>${list.length}</b></li>`).join('')}</ul>`

/** 지금 잘 가고 있는지 한 줄, 그 까닭이나 먼저 챙길 일 한 줄 */
const verdict = (q: Quest): string => {
  const say = (p: Phase, text: string, why = '') =>
    `<div class="verdict ph-${p}">${sign(p)}<p><b>${text}</b>${why ? `<span>${why}</span>` : ''}</p></div>`
  const of = (p: Phase) => q.plan.tasks.filter((t) => phase(t.id, q) === p)
  const gap = Math.round(overallProgress(q) * 100) - Math.round(planned(q) * 100)
  const late = of('late')
  if (late.length) {
    const { who, days } = lateOf(late[0].id, q)!
    return say('late', gap < 0 ? `계획보다 ${-gap}% 뒤처졌어요` : `늦은 작업이 ${late.length}개 있어요`,
      `${esc(late[0].title)} · ${esc(who.map(nameOf).join(', '))} · ${days}일 지남${late.length > 1 ? ` · 외 ${late.length - 1}개` : ''}`)
  }
  if (of('open').length) return say('open', `맡을 사람을 찾는 작업이 ${of('open').length}개 있어요`, of('open').map((t) => esc(t.title)).join(', '))
  if (allDone(q)) return say('done', '모든 작업이 끝났어요')
  const stage = `지금 ${esc(stageNow(q))} 단계`
  if (gap < 0) return say('review', `계획보다 ${-gap}% 뒤처졌어요`, of('review').length ? `${stage} · 확인이 끝나면 올라가요` : stage)
  return say('done', gap >= 10 ? `계획보다 ${gap}% 앞서 있어요` : '계획대로 가고 있어요', `${stage} · 늦은 작업 없음`)
}

/** 지금 누가 움직일 차례인지. 내 차례면 눌러서 바로 할 일로 간다 */
const turnList = (q: Quest): string => {
  const list = movers(q)
  if (!list.length) return ''
  return `<div class="movers"><span class="muted">지금 차례</span>${list.map((m) => {
    const what = [m.review ? `확인 ${m.review}` : '', m.work ? `할 일 ${m.work}` : ''].filter((x) => !!x).join(' · ')
    const inner = `${portrait(memberById(m.who)!)}<span><b>${esc(nameOf(m.who))}</b> ${what}</span>`
    return m.who === me().id ? `<button class="mover" data-go="mine">${inner}</button>` : `<span class="mover">${inner}</span>`
  }).join('')}</div>`
}

/** 프로젝트 화면 맨 위: 몇 퍼센트인지, 며칠 남았는지, 잘 가고 있는지, 누구 차례인지 */
export const overview = (q: Quest = quest()): string => {
  const { tasks } = q.plan
  const plan = locked(q) ? 0 : planned(q)
  const n = doneCount(q, tasks)
  return `<div class="hero">
      <p class="big"><b id="progress">${pct(overallProgress(q))}</b><span>${n === tasks.length ? `작업 ${n}개 <strong>모두 끝</strong>` : `작업 ${tasks.length}개 중 <strong>${n}개</strong> 끝 <span class="basis"><i>·</i> ${basis(q)}</span>`}</span></p>
      <p class="until">${q.finishedAt ? '' : `<b class="dday ${daysLeft(q) <= 3 ? 'urgent' : ''}">${dday(daysLeft(q))}</b>`}<span>${DATE_NAMES.final} ${shortDay(dueDay(q))} ${dueTime(q)}
        ${locked(q) ? '' : '<button class="link" id="due">바꾸기</button>'}</span></p>
    </div>
    <div class="track ${plan ? 'planned' : ''}">${gauge(q, tasks, false)}${plan ? `<i class="tick" style="left:${(plan * 100).toFixed(1)}%"></i><span class="tick-name" style="--at:${(plan * 100).toFixed(1)}%">오늘까지 계획 ${pct(plan)}</span>` : ''}</div>
    ${legend(q)}
    ${locked(q) ? '' : `<div class="state">${verdict(q)}${turnList(q)}</div>`}`
}

/** 대시보드의 프로젝트 카드에 넣는 짧은 요약. 챙겨야 하는 상태만 적는다 */
export const cardOverview = (q: Quest): string => {
  const { tasks } = q.plan
  const care = byPhase(q, tasks).filter(([p]) => p === 'late' || p === 'review' || p === 'open')
  return `<span class="sum"><strong class="rate-now" title="${basis(q)} 끝">${pct(overallProgress(q))}</strong><span class="muted count-now">${tasks.length}개 중 ${doneCount(q, tasks)}개 끝</span>
    ${gauge(q)}
    <span class="care">${care.map(([p, list]) => `<span class="ph-${p}">${sign(p)}${LOOKS[p][1]} ${list.length}</span>`).join('') || `<span class="ph-done">${sign('done')}${allDone(q) ? '모두 끝' : '늦은 작업 없음'}</span>`}</span></span>`
}

/* ---------------- 진척도 탭: 단계별 · 사람별 · 날짜별 ---------------- */

/** 줄을 나누는 방법과 지금 누른 작업(프로젝트|작업). 다시 그려도 유지한다 */
let group: 'stage' | 'person' | 'day' = 'stage'
let picked = ''

/** 다음에 진척도 탭을 그릴 때 날짜별로 보여 준다 */
export const showDays = () => (group = 'day')

interface Row {
  label: string
  tasks: PlanTask[]
}

const rowsOf = (q: Quest): Row[] => {
  const { tasks, works } = q.plan
  const count = (list: PlanTask[]) => {
    const n = doneCount(q, list)
    if (!list.length) return '<small>맡은 일 없음</small>'
    return n === list.length ? `<small class="ph-done">${sign('done')}모두 끝</small>` : `<small>${list.length}개 중 ${n}개 끝</small>`
  }
  if (group === 'stage') {
    const now = stageNow(q)
    return stagesOf(q).map(({ name, tasks: list }) => ({ tasks: list, label: `<span class="who"><b>${esc(name)}${name === now ? ' <i class="here">지금</i>' : ''}</b>${count(list)}</span>` }))
  }
  const order = (list: PlanTask[]) => [...list].sort((a, b) => PHASES.indexOf(phase(a.id, q)) - PHASES.indexOf(phase(b.id, q)))
  const gone = goneOf(q).filter((m) => tasks.some((t) => works[t.id].doer === m.id))
  const people = [...teamOf(q), ...gone].map((m): Row => {
    const list = order(tasks.filter((t) => works[t.id].doer === m.id))
    return { tasks: list, label: `${portrait(m)}<span class="who"><b>${esc(m.name)}</b>${gone.includes(m) ? `<small>나간 팀원 · ${list.length}개 끝</small>` : count(list)}</span>` }
  })
  const free = tasks.filter((t) => !works[t.id].doer)
  return free.length ? [...people, { tasks: free, label: `<span class="who"><b>맡을 사람 없음</b><small>${free.length}개</small></span>` }] : people
}

/** 칸의 아랫줄: 누가 언제까지 하는지, 또는 누가 확인할 차례인지 */
const under = (t: PlanTask, q: Quest): string => {
  const p = phase(t.id, q)
  const lead = group === 'person' ? t.topic : nameOf(q.plan.works[t.id].doer)
  if (p === 'done') return lead
  if (p === 'open') return group === 'person' ? t.topic : '맡을 사람 없음'
  const { kind, who } = turn(t.id, q)
  // 날짜별 보기에서는 놓인 자리가 곧 날짜라서, 늦었을 때만 며칠인지 적는다
  if (kind !== 'review') return [lead, group === 'day' && p !== 'late' ? '' : dayText(q.plan.days[t.id] ?? '', p === 'late')].filter((x) => !!x).join(' · ')
  const names = who.length > 2 ? `${nameOf(who[0])} 외 ${who.length - 1}명` : who.map(nameOf).join(', ')
  return `${names} ${p === 'late' ? `확인 ${lateOf(t.id, q)!.days}일째` : '확인 차례'}`
}

const cell = (t: PlanTask, q: Quest): string => {
  const p = phase(t.id, q)
  return `<button class="cell ph-${p}" data-cell="${t.id}" aria-expanded="false" aria-label="${esc(`${t.title}, ${LOOKS[p][1]}, ${under(t, q)}`)}" title="${esc(`${LOOKS[p][1]} · ${t.hours}h`)}">
    <span class="name">${sign(p)}<span>${esc(t.title)}</span></span><span class="under">${esc(under(t, q))}</span></button>`
}

/** 모든 작업을 칸으로 펼쳐 보여 준다. 칸을 누르면 바로 아래에서 결과물을 올리거나 확인한다 */
export const boardPanel = (): HTMLElement => {
  const q = quest()
  const rows = group === 'day' ? [] : rowsOf(q)
  const now = stageNow(q)
  const title = group === 'day' ? dayTitle(q) : group === 'person' ? '누가 어디까지 했나요' : now ? `지금은 ${esc(now)} 단계예요` : '모든 단계를 마쳤어요'
  const wide = Math.min(5, Math.max(3, ...rows.map((r) => r.tasks.length)))
  const wrap = h('div', { class: 'board-page' }, `
    <div class="board-top"><div><h2>${title}</h2><p class="muted">칸을 누르면 ${locked() ? '올린 결과물을 볼 수 있어요' : '결과물을 올리거나 확인할 수 있어요'}.</p></div>
      <div class="switch" role="group" aria-label="나눠 보는 방법"><button data-group="stage" aria-pressed="${group === 'stage'}">단계별</button><button data-group="person" aria-pressed="${group === 'person'}">사람별</button><button data-group="day" aria-pressed="${group === 'day'}">날짜별</button></div></div>
    <div class="board" style="--n:${wide}">${rows.map((r) => `<div class="lane"><div class="lane-name">${r.label}</div><div class="lane-cells">${r.tasks.map((t) => cell(t, q)).join('')}</div></div>`).join('')}</div>`)
  if (group === 'day') wrap.querySelector('.board')!.replaceWith(calendar(q, (t) => cell(t, q)))

  /** 누른 칸의 내용. 누른 줄이나 날 바로 아래에 끼운다 */
  const box = h('div', { class: 'picked' })
  const show = () => {
    const task = allTasks().find((t) => `${q.id}|${t.id}` === picked)
    wrap.querySelectorAll<HTMLElement>('.cell').forEach((c) => {
      const on = c.dataset.cell === task?.id
      c.setAttribute('aria-expanded', String(on))
      if (on) c.closest('.lane-cells, .day')!.after(box)
    })
    if (!task) return box.remove()
    const card = h('section', { class: 'sub' })
    card.appendChild(taskRow(task))
    box.replaceChildren(card)
  }
  wrap.querySelectorAll<HTMLButtonElement>('.cell').forEach((c) => (c.onclick = () => {
    const key = `${q.id}|${c.dataset.cell}`
    picked = picked === key ? '' : key
    show()
    if (picked) box.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }))
  wrap.querySelectorAll<HTMLButtonElement>('[data-group]').forEach((b) => (b.onclick = () => {
    group = b.dataset.group as typeof group
    const next = boardPanel()
    wrap.replaceWith(next)
    next.querySelector<HTMLButtonElement>(`[data-group=${group}]`)!.focus()
  }))
  show()
  return wrap
}

/** 요약 안의 버튼. 내 차례를 누르면 내 할 일로 간다 */
export const bindOverview = (el: HTMLElement) =>
  el.querySelector<HTMLButtonElement>('[data-go]')?.addEventListener('click', () => {
    state.page = 'mine'
    emit()
  })
