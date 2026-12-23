import { dataIn, wordsOf } from './answer'
import { askFor, Unreadable } from './client'
import { labelIn, labelsOf } from './names'
import { round1 } from '../core/fair'
import { MINI_GAMES, miniStale } from '../core/mini'
import { assignPlan, MAX_REFUSALS, rootOf, type Plan } from '../core/plan'
import { scrub } from '../core/safety'
import type { Person, PlanTask } from '../core/types'

/**
 * "왜 제가 이 일이에요?"에 답하기.
 * 배정은 계산이 하고(core/fair.ts) AI는 설명만 한다. 그래서 이미 계산된 사실만 보내고,
 * 그 사실에 없는 숫자가 답에 나오면 답을 버린다.
 */

/* ---------------- 계산한 사실 ---------------- */

export type Facts = Record<string, unknown>

const point = (v: number) => `${round1(v)}점`
/** 작업 이름은 팀이 적은 것이라 사람 이름이 들어 있을 수 있다 */
const nameOf = (t: PlanTask) => scrub(t.title).text

/** AI에게 보내는 사실의 전부. 다른 팀원은 점수 합계만 있고, 무엇을 답했는지는 없다 */
export const factsOf = (plan: Plan, people: Person[], meId: string, relief: number): Facts => {
  const r = plan.result!
  const my = people.find((p) => p.id === meId)!
  const labels = labelsOf(people, meId)
  const mine = plan.tasks.filter((t) => r.owner[t.id] === meId)
  const multOf = new Map(plan.auctions.map((a) => [a.taskId, a.mult]))
  const rest = people.length - 1
  const left = MAX_REFUSALS - plan.refusals.length
  const off = round1(round1(r.load[meId]) - round1(r.share[meId]))
  const veto = plan.tasks.find((t) => t.id === plan.vetoes[meId])
  // 게임으로 나눴으면 '팀에 가장 잘 맞는 조합을 계산으로 골랐다'가 거짓이라, 게임에 맞는 사실만 보낸다
  const game = plan.mini?.done && !miniStale(plan, people) ? plan.mini : undefined
  return {
    팀: `나까지 ${people.length}명, 나머지 ${rest}명`,
    규칙: game
      ? [
          '담당은 역할 고르기 게임에서 뽑은 묶음 그대로 정해졌다. 팀에 잘 맞는 조합을 계산으로 고른 것이 아니다',
          game.type === 'card'
            ? '운명의 카드: 높은 카드를 뽑은 사람부터 남은 업무 묶음 중 하나를 골랐고, 조커를 뽑으면 한 명과 묶음을 바꿀 수 있었다'
            : `${MINI_GAMES[game.type].name}: 남은 업무 묶음 가운데 하나가 무작위로 나왔다`,
          '부담 점수는 작업 시간을 더한 값이다. 게임으로 나눌 때는 기피 업무 가산점이 없다',
        ]
      : [
          '부담 점수는 작업 시간에 기피 업무 가산점을 곱한 값이다',
          '몫은 모두 똑같다. 시간이나 역량을 적게 적어도 줄지 않는다. 적은 만큼 줄여 주면 나머지 팀원이 그만큼 더 맡게 되기 때문이다',
          '다음 작업이 기다리는 일은 할 줄 아는 정도를 먼저 보고, 나머지는 하고 싶은 정도를 먼저 본다',
          `모두가 자기 몫에 가깝게 맡는 조합 가운데 팀 전체에 가장 잘 맞는 것을 계산으로 골랐다. 몫에서 가장 많이 벗어난 사람도 ${point(r.gap)} 차이다`,
        ],
    나: {
      '내 몫': point(r.share[meId]),
      '맡은 점수': point(r.load[meId]),
      '몫과 비교': off ? `몫보다 ${Math.abs(off)}점 ${off > 0 ? '많음' : '적음'}` : '몫과 같음',
      '맡은 작업': `${mine.length}개, 모두 ${r.hours[meId]}시간`,
      '적어 낸 시간': `일주일에 ${my.hours}시간`,
      ...(!game && my.easing && { '몫 감면': `팀원이 모두 동의해서 ${my.easing}% 감면을 받음` }),
      ...(!game && veto && { '거부권을 쓴 작업': nameOf(veto) }),
    },
    '내 작업': mine.map((t) => {
      const mult = multOf.get(rootOf(t))
      const { text, own } = r.reasons[t.id]
      return {
        이름: nameOf(t),
        시간: `${t.hours}시간`,
        ...(!game && { '기피 업무 가산점': mult ? `${mult}배` : '없음' }),
        점수: point(r.points[t.id]),
        '맡은 까닭': text,
        // 부담 점수와 헷갈리지 않게 '점' 대신 '단계'로 적는다
        ...(own && { '내가 답한 것': `할 줄 아는 정도는 5단계 중 ${my.skill[t.role]}단계, 하고 싶은 정도는 5단계 중 ${my.taste[t.role]}단계` }),
      }
    }),
    '다른 팀원의 점수': people.filter((p) => p.id !== meId).map((p) => `${labels.get(p.id)}: ${point(r.load[p.id])}${!game && p.easing ? ` (몫 ${p.easing}% 감면을 받음)` : ''}`),
    '배정을 바꾸는 방법': game
      ? [
          '역할 고르기 게임에서 뽑은 결과라 “이 일은 못 하겠어요”로 바꿀 수 없다',
          '할 일이나 팀원이 바뀌면 게임을 처음부터 다시 뽑는다',
          '시작한 뒤에는 작업마다 도움을 요청할 수 있고, 돕겠다고 나선 사람이 있으면 그 사람에게 넘어간다',
        ]
      : [
          left > 0
            ? `작업 아래의 “이 일은 못 하겠어요”를 누르면 다시 계산한다. 팀 전체에서 ${MAX_REFUSALS}번까지이고 ${left}번 남았다. 기피 업무 게임으로 맡은 일에는 쓸 수 없다`
            : `“이 일은 못 하겠어요”는 팀 전체에서 ${MAX_REFUSALS}번까지인데 모두 썼다`,
          ...(my.easing ? [] : [`사정이 있으면 몫 ${relief}% 감면을 신청할 수 있다. 나머지 ${rest}명이 모두 동의해야 한다`]),
          '시작한 뒤에는 작업마다 도움을 요청할 수 있고, 돕겠다고 나선 사람이 있으면 그 사람에게 넘어간다',
        ],
    ...(r.warnings.length && { 알림: r.warnings }),
  }
}

export interface Change {
  /** 대신 맡는 사람. 다시 계산해도 나일 수 있다 */
  to: string
  /** 팀원 id → 다시 계산한 점수 */
  load: Record<string, number>
  /** 나에게서 빠지는 작업과 내가 새로 맡는 작업. 하나를 빼도 몫을 맞추느라 여러 개가 바뀔 수 있다 */
  out: PlanTask[]
  into: PlanTask[]
}

/**
 * 내가 이 작업을 못 하겠다고 하면 어떻게 되는지 실제로 다시 계산한다. 지금 배정은 바꾸지 않는다.
 * 못 하겠다고 할 수 없는 작업이면 그 까닭을 돌려준다.
 */
export const withoutMe = (plan: Plan, people: Person[], meId: string, task: PlanTask): Change | string => {
  if (plan.mini?.done && !miniStale(plan, people)) return '역할 고르기 게임에서 뽑은 일이라 바꿀 수 없어요'
  const won = plan.auctions.find((a) => a.taskId === rootOf(task) && a.winner)
  if (won) return `기피 업무 게임에서 ${won.by === 'hand' ? '손들어' : '추첨으로'} 맡은 일이라 바꿀 수 없어요`
  if (plan.refusals.length >= MAX_REFUSALS) return `못 하겠다는 말을 팀이 ${MAX_REFUSALS}번 모두 써서 바꿀 수 없어요`
  const next = assignPlan({ ...plan, refusals: [...plan.refusals, { personId: meId, taskId: task.id }] }, people)
  const was = plan.result!.owner
  return {
    to: next.owner[task.id],
    load: next.load,
    out: plan.tasks.filter((t) => was[t.id] === meId && next.owner[t.id] !== meId),
    into: plan.tasks.filter((t) => was[t.id] !== meId && next.owner[t.id] === meId),
  }
}

const moved = (from: number, to: number) => (round1(from) === round1(to) ? `${point(from)} 그대로` : `${point(from)}에서 ${point(to)}으로 바뀜`)

/** 물어본 작업과, 못 하겠다고 했을 때의 계산을 사실에 더한다 */
export const factsAbout = (facts: Facts, plan: Plan, people: Person[], meId: string, task: PlanTask): Facts => {
  const r = plan.result!
  const c = withoutMe(plan, people, meId, task)
  const labels = labelsOf(people, meId)
  return {
    ...facts,
    '물어본 작업': nameOf(task),
    '이 일을 못 하겠다고 하면': typeof c === 'string' ? c
      : c.to === meId ? '다시 계산해도 내가 맡는다'
      : {
          설명: '미리 계산만 해 본 것이고 아직 바꾸지 않았다',
          '대신 맡는 사람': labels.get(c.to),
          '내 점수': moved(r.load[meId], c.load[meId]),
          '대신 맡는 사람의 점수': moved(r.load[c.to], c.load[c.to]),
          '나에게서 빠지는 작업': c.out.map(nameOf),
          '내가 새로 맡는 작업': c.into.length ? c.into.map(nameOf) : '없음',
        },
  }
}

/* ---------------- AI 없이 하는 설명 ---------------- */

/** 계산한 값으로만 적은 설명. AI가 답하지 못해도 이것은 보여 준다 */
export const plainWhy = (plan: Plan, people: Person[], meId: string, task?: PlanTask): string => {
  const r = plan.result!
  if (!task)
    return `내 몫은 ${point(r.share[meId])}이고 ${point(r.load[meId])}을 맡았어요. 모두 자기 몫에서 ${point(r.gap)} 안에 들었어요.`
  const { text, own } = r.reasons[task.id]
  const why = `${text}${own ? ` (${own})` : ''}.`
  const c = withoutMe(plan, people, meId, task)
  if (typeof c === 'string') return `${why} ${c}.`
  if (c.to === meId) return `${why} 못 하겠다고 해도 다시 계산하면 내가 맡게 돼요.`
  const [now, then] = [r.load[meId], c.load[meId]].map(point)
  const name = people.find((p) => p.id === c.to)!.name
  const instead = c.into.length ? `나는 ${c.into.map((t) => `‘${t.title}’`).join(', ')} 작업을 새로 맡고, ` : '내 '
  return `${why} 못 하겠다고 하면 ${name}님이 대신 맡아요. ${instead}점수는 ${now === then ? `${now} 그대로예요` : `${now}에서 ${then}으로 바뀌어요`}.`
}

/* ---------------- 답 검사 ---------------- */

/** 같은 뜻의 단위는 하나로 본다 */
const SAME: Record<string, string> = { 사람: '명', 인: '명', 회: '번', 차례: '번', 건: '개', 퍼센트: '%', 프로: '%' }
/** 뒤에 다른 글자가 붙으면 단위가 아닌 것은 뺀다 (점수, 배정, 두 번째) */
const COUNT = '점(?!수)|시간|배(?!정|분|점)|명(?!확|단)|사람|번(?!째)|차례|개(?!월)|건'
const UNIT = `${COUNT}|단계|인(?!데)|회(?!의)|퍼센트|프로(?!젝)|%|일(?!정)|주|쪽|장|분(?!의|석)`
const ONES: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9 }
const TENS: Record<string, number> = { 열: 10, 스물: 20, 스무: 20, 서른: 30, 마흔: 40, 쉰: 50 }
const SINO = '일이삼사오육칠팔구'

const DIGITS = new RegExp(`(\\d{1,3}(?:,\\d{3})+|\\d+)(\\.\\d+)?\\s?(${UNIT})?`, 'g')
/** 두 명, 열두 시간. "두 일을 맡아서"의 일은 날짜가 아니라서 보지 않는다 */
const NATIVE = new RegExp(`(?<![가-힣])(${Object.keys(TENS).join('|')})?(${Object.keys(ONES).join('|')})?\\s?(${COUNT})`, 'g')
/** 십이 점, 오십 퍼센트. "이 점은"과 헷갈리지 않게 십이나 백이 든 것만 본다 */
const CHINESE = new RegExp(`(?<![가-힣])(?:([${SINO}])?(백))?(?:([${SINO}])?(십))?([${SINO}])?\\s?(${COUNT}|퍼센트|프로(?!젝))`, 'g')

interface Amount {
  n: number
  unit: string
}

/** 글에 나온 숫자와 단위. "1.2배", "두 명", "십이 점", "절반"을 모두 읽는다 */
const amountsIn = (text: string): Amount[] => {
  const out: Amount[] = []
  const add = (n: number, unit = '') => {
    const u = SAME[unit] ?? unit
    // "한 사람", "한 번", "1인 몫"은 세어 본 숫자가 아니라 말버릇이다
    if (n !== 1 || !['명', '번', '개'].includes(u)) out.push({ n, unit: u })
  }
  for (const [, whole, part = '', unit] of text.matchAll(DIGITS)) add(Number(whole.replaceAll(',', '') + part), unit)
  for (const [, ten, one, unit] of text.matchAll(NATIVE)) if (ten || one) add((TENS[ten] ?? 0) + (ONES[one] ?? 0), unit)
  const digit = (c?: string) => (c ? SINO.indexOf(c) + 1 : 1)
  for (const [, h, hundred, t, ten, one, unit] of text.matchAll(CHINESE))
    if (hundred || ten) add((hundred ? digit(h) * 100 : 0) + (ten ? digit(t) * 10 : 0) + (one ? digit(one) : 0), unit)
  if (/절반/.test(text)) add(50, '%')
  return out
}

/**
 * 답에 나온 숫자 중 사실에 없는 것. 단위까지 같아야 있는 것으로 본다 (12점과 12시간은 다르다).
 * 단위 없이 적은 숫자는 값만 본다. 사실에 없는 팀원을 불러도 잡아낸다.
 */
export const strayNumbers = (answer: string, facts: string): string[] => {
  const label = labelIn()
  const team = new Set([...facts.matchAll(label)].map((m) => m[1]))
  const strangers = [...answer.matchAll(label)].filter((m) => !team.has(m[1])).map((m) => `팀원 ${m[1]}`)
  const known = amountsIn(facts.replace(label, ''))
  const exact = new Set(known.map((a) => a.n + a.unit))
  const values = new Set(known.map((a) => a.n))
  const made = amountsIn(answer.replace(label, '')).filter((a) => (a.unit ? !exact.has(a.n + a.unit) : !values.has(a.n)))
  return [...new Set([...strangers, ...made.map((a) => a.n + a.unit)])]
}

const readWhy = (text: string): string => {
  const answer = wordsOf(dataIn(text).answer, 500)
  if (answer.length < 5) throw new Error('답이 비어 있어요')
  return answer
}

/** 묻는다. 계산에 없는 숫자가 나온 답은 버리고 한 번 더 묻고, 그래도 나오면 보여 주지 않는다 */
export const askWhy = async (question: string, facts: Facts): Promise<string> => {
  const known = JSON.stringify(facts)
  let stray: string[] = []
  try {
    return await askFor('why', { question, facts: known }, (text) => {
      stray = []
      const answer = readWhy(text)
      stray = strayNumbers(answer, known)
      if (stray.length) throw new Error(`계산에 없는 숫자: ${stray.join(', ')}`)
      return answer
    })
  } catch (e) {
    if (stray.length && e instanceof Unreadable) throw new Error('AI의 답에 계산에 없는 숫자가 있어서 보여 드리지 않았어요.')
    throw e
  }
}
