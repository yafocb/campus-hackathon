import { esc } from './dom'
import { gauge } from './progress'
import { round1 } from '../core/fair'
import type { Plan } from '../core/plan'
import type { Phase } from '../core/progress'
import type { PlanTask } from '../core/types'
import { phase, quest, teamOf } from '../state/store'
import { heldBy, oneShare, pointsOf, sharesOf } from '../state/team'
import type { Member, Quest } from '../state/types'

/**
 * 누가 얼마나 맡았는지 견줘 보는 막대. 배정 결과, 팀 탭, 팀원이 바뀔 때의 미리 보기가 함께 쓴다.
 * 모두 한 눈금 위에 놓고 1인 몫에 세로선을 긋는다. 그래서 막대의 길이만 봐도 공평한지 보인다.
 * 색과 모양은 fair.css에 있다.
 */
interface Row {
  name: string
  bar: string
  /** 막대가 나타내는 점수 */
  load: number
  /** 막대 끝에 적는 말 */
  text: string
  /** 이 사람의 몫. 나간 사람은 없다 */
  share?: number
}

export const nameText = (m: Member): string => `${m.name}${m.isMe && m.name !== '나' ? ' (나)' : ''}`

const chart = (rows: Row[], full: number, kind = ''): string => {
  const at = (share: number) => `--at:${(share / full).toFixed(4)}`
  const usual = Math.max(...rows.map((r) => r.share ?? 0))
  const goal = (r: Row) => (r.share === undefined ? '' : `<i class="goal ${r.load > r.share ? 'over' : ''}" style="${at(r.share)}"></i>`)
  return `<ul class="fair ${kind}">${rows.map((r) => `<li><b class="name" title="${esc(r.name)}">${esc(r.name)}</b>
      <span class="rail">${r.bar}${goal(r)}</span><span class="end">${r.text}</span></li>`).join('')}
    <li class="goal-name"><span style="${at(usual)}">1인 몫 <b>${round1(usual)}점</b></span></li></ul>`
}

/* ---------------- 배정 결과: 아직 아무것도 시작하지 않은 몫 ---------------- */

const COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱']

/** 공평한지 한 줄로. 차이는 올림해서 적는다. "0.9점 안쪽"이라고 했으면 정말 그 안에 있어야 한다 */
const verdict = (members: Member[], r: NonNullable<Plan['result']>, game: boolean): string => {
  // 게임으로 뽑은 결과는 공평하게 맞춘 것이 아니라서 기피 업무 가산점을 말하지 않는다
  if (game)
    return `<div class="verdict ph-done"><i class="sign" aria-hidden="true">✓</i>
    <p><b>게임으로 뽑은 결과예요</b><span>묶음마다 맡은 점수를 막대로 견줘 보세요. 점수는 작업 시간을 더한 값이에요.</span></p></div>`
  const usual = Math.max(...Object.values(r.share))
  const equal = members.every((m) => usual - r.share[m.id] < 1e-9)
  const mark = equal ? `1인 몫 ${round1(usual)}점` : '자기 몫'
  const say = (even: boolean, text: string) => `<div class="verdict ph-${even ? 'done' : 'review'}"><i class="sign" aria-hidden="true">${even ? '✓' : '!'}</i>
    <p><b>${text}</b><span>점수는 작업 시간에 기피 업무 가산점을 곱한 값이에요.</span></p></div>`
  if (r.gap < 1 + 1e-9) return say(true, `${COUNT[members.length]} 사람 모두 ${mark}에서 ${Math.ceil(r.gap * 10 - 1e-6) / 10}점 안쪽이에요`)
  const off = (m: Member) => r.load[m.id] - r.share[m.id]
  const far = members.reduce((a, b) => (Math.abs(off(b)) > Math.abs(off(a)) ? b : a))
  return say(false, `아직 고르지 않아요. ${esc(far.name)}님이 ${mark}보다 ${round1(Math.abs(off(far)))}점 ${off(far) > 0 ? '많아요' : '적어요'}`)
}

/** 사람마다 맡은 작업을 이어 붙인 막대. 칸을 누르거나 올려 보면 무슨 일이고 몇 점인지 나온다 */
const stack = (tasks: PlanTask[], points: Record<string, number>, full: number): string => {
  let before = 0
  const cells = tasks.map((t) => {
    // 오른쪽 칸의 설명은 왼쪽으로 펼쳐서 화면 밖으로 나가지 않게 한다
    const side = before + points[t.id] / 2 > full / 2 ? 'right' : 'left'
    before += points[t.id]
    const text = esc(`${t.title} ${round1(points[t.id])}점`)
    return `<i class="${side}" style="--w:${points[t.id]}" tabindex="0" role="img" title="${text}" aria-label="${text}"></i>`
  })
  return `<span class="stack" style="--len:${(before / full).toFixed(4)}">${cells.join('')}</span>`
}

/** 배정 결과 맨 위: 모두 비슷하게 맡았다는 것을 글보다 먼저 보여 준다. note는 감면처럼 몫이 다른 까닭 */
export const planCompare = (members: Member[], plan: Plan, note: (m: Member) => string): string => {
  const r = plan.result!
  const full = Math.max(1, ...members.flatMap((m) => [r.load[m.id], r.share[m.id]]))
  const rows = members.map((m): Row => ({
    name: nameText(m),
    bar: stack(plan.tasks.filter((t) => r.owner[t.id] === m.id), r.points, full),
    load: r.load[m.id],
    text: `${round1(r.load[m.id])}점${note(m)}`,
    share: r.share[m.id],
  }))
  return `<section class="fair-box">${verdict(members, r, !!plan.mini?.done)}${chart(rows, full)}</section>`
}

/* ---------------- 진행 중: 맡은 것과 끝낸 것 ---------------- */

/** 가장 긴 막대나 몫. 이만큼을 눈금의 끝으로 본다 */
const fullOf = (...quests: Quest[]): number => Math.max(1, ...quests.flatMap((q) => [oneShare(q), ...q.team.map((id) => pointsOf(heldBy(id, q), q))]))

/** 처음 맡은 것이 아닌데 이어받았거나 나서서 맡은 일 */
const isExtra = (t: PlanTask, q: Quest) => q.plan.result?.owner[t.id] !== q.plan.works[t.id].doer

const KEYS: [Phase, string][] = [['done', '끝낸 일'], ['review', '확인 대기'], ['late', '늦음'], ['now', '지금 할 일'], ['next', '남은 일']]

/** 색과 무늬의 뜻. 지금 막대에 나온 것만 적는다 */
const key = (q: Quest): string => {
  const tasks = q.plan.tasks.filter((t) => q.team.includes(q.plan.works[t.id].doer))
  const cells = KEYS.filter(([p]) => tasks.some((t) => phase(t.id, q) === p))
    .map(([p, name]) => `<span><span class="gauge small" aria-hidden="true"><i class="ph-${p}" style="--w:1"></i></span>${name}</span>`)
  if (tasks.some((t) => isExtra(t, q))) cells.push('<span><i class="plus-mark" aria-hidden="true">+</i>더 맡은 일</span>')
  return `<p class="fair-key">${cells.join('')}</p>`
}

/** 팀 탭 맨 위: 막대의 길이는 맡은 점수, 채워진 만큼이 끝낸 점수다 */
export const teamCompare = (q: Quest = quest()): string => {
  const share = sharesOf(q)
  const usual = oneShare(q)
  const full = fullOf(q)
  const rows = teamOf(q).map((m): Row => {
    const tasks = heldBy(m.id, q)
    const done = tasks.filter((t) => q.plan.works[t.id].status === 'done')
    const [all, now] = [tasks, done].map((list) => round1(pointsOf(list, q)))
    const less = usual - share[m.id] > 1e-9 ? ` <small>몫 ${round1(share[m.id])}점</small>` : ''
    return {
      name: nameText(m),
      bar: gauge(q, tasks, true, { full, plus: (t) => isExtra(t, q) }),
      load: pointsOf(tasks, q),
      text: `${!tasks.length ? '맡은 일 없음' : done.length === tasks.length ? `${all}점 <b>모두 끝</b>` : `${all}점 중 <b>${now}점</b> 끝`}${less}`,
      share: share[m.id],
    }
  })
  return `<section class="fair-box"><h4 class="mini">누가 얼마나 맡고 끝냈나요</h4>${chart(rows, full, 'wordy')}${key(q)}</section>`
}

/**
 * 바꾸기 전과 후를 같은 눈금으로 나란히. people은 빠질 사람과 새로 올 사람까지 모두다.
 * 양쪽에 같은 사람을 같은 순서로 세워서, 줄을 따라가며 견줄 수 있다.
 */
export const beforeAfter = (before: Quest, after: Quest, people: Member[]): string => {
  const full = fullOf(before, after)
  const held = (m: Member, q: Quest) => pointsOf(heldBy(m.id, q), q)
  const side = (title: string, q: Quest, text: (m: Member) => string, plus: (t: PlanTask) => boolean) => {
    const share = sharesOf(q)
    const rows = people.map((m): Row => ({ name: nameText(m), bar: gauge(q, heldBy(m.id, q), true, { full, plus }), load: held(m, q), text: text(m), share: share[m.id] }))
    return `<figure class="fair-box"><figcaption>${title}</figcaption>${chart(rows, full)}</figure>`
  }
  const now = (m: Member) => {
    const has = held(m, before)
    return before.team.includes(m.id) ? `${round1(has)}점` : has ? `${round1(has)}점 <small>나감</small>` : '<small>아직 없음</small>'
  }
  const then = (m: Member) => {
    const [has, diff] = [round1(held(m, after)), round1(held(m, after) - held(m, before))]
    if (!after.team.includes(m.id)) return `${has}점 <small>나감</small>`
    return `${has}점${diff ? ` <small>${diff > 0 ? '+' : '−'}${Math.abs(diff)}</small>` : ''}`
  }
  const moved = (t: PlanTask) => before.plan.works[t.id].doer !== after.plan.works[t.id].doer
  return `<div class="fair-pair">${side('지금', before, now, () => false)}${side('바뀌면', after, then, moved)}</div>`
}
