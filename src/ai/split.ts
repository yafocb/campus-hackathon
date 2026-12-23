import { dataIn, wordsOf } from './answer'
import { askFor } from './client'
import type { Parts } from '../core/plan'
import { scrub } from '../core/safety'
import type { PlanTask } from '../core/types'

/** 큰 작업을 어떻게 둘로 나눌지 AI에게 묻는다. 나누는 것은 사람이 버튼을 눌러야 된다 */
export interface Split {
  first: string
  second: string
  /** 두 번째 조각의 시간 */
  hours: number
  /** 조각마다 확인할 완료 조건. 원래 조건은 빠짐없이 어느 한쪽에 들어 있다 */
  parts: Parts
  why: string
}

type Whole = Pick<PlanTask, 'title' | 'hours' | 'doneWhen' | 'evidence'>

const clean = (s: string) => scrub(s).text

/** 작업 이름, 시간, 완료 조건, 가려진 안내문의 근거 문장만 보낸다 */
export const splitInput = (t: Whole) => ({ task: JSON.stringify({ 이름: clean(t.title), 시간: t.hours, '완료 조건': t.doneWhen.map(clean), '안내문의 근거': clean(t.evidence).slice(0, 500) }, null, 1) })

const NAME_MAX = 40
/** 조각에 확인할 것이 하나도 없을 때 */
const HAND_OVER = '이어받는 사람이 바로 쓸 수 있음'

/** 1, 2만 붙인 이름은 나눈 것이 아니다 */
const root = (s: string) => s.replace(/[\s\d()]+$/, '')

const plain = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '')
const alike = (a: string, b: string) => plain(a).includes(plain(b)) || plain(b).includes(plain(a))

/** 두 조각을 합쳐 원래 시간이 되어야 받아들인다. AI가 빠뜨린 완료 조건은 나중 조각에 되살린다 */
export const readSplit = (text: string, { hours, doneWhen }: Pick<Whole, 'hours' | 'doneWhen'>): Split => {
  const data = dataIn(text)
  const piece = (v: unknown) => {
    const p = (v ?? {}) as Record<string, unknown>
    // AI에게는 가린 글을 보냈으니, 원래 조건을 그대로 옮긴 것은 가리기 전의 글로 되돌린다
    const checks = (Array.isArray(p.checks) ? p.checks : []).map((c) => wordsOf(c, NAME_MAX)).filter((c) => plain(c))
      .map((c) => doneWhen.find((d) => plain(clean(d)) === plain(c)) ?? c)
    return { title: wordsOf(p.title, NAME_MAX), hours: Number(p.hours), checks: [...new Set(checks)].slice(0, 4) }
  }
  const [a, b] = [piece(data.first), piece(data.second)]
  const whole = (n: number) => Number.isInteger(n) && n >= 1
  if (!a.title || !b.title || root(a.title) === root(b.title)) throw new Error('두 조각의 이름이 같아요')
  if (!whole(a.hours) || !whole(b.hours) || a.hours + b.hours !== hours) throw new Error('두 조각의 시간이 맞지 않아요')
  const lost = doneWhen.filter((d) => ![...a.checks, ...b.checks].some((c) => alike(c, d) || alike(c, clean(d))))
  const orBasic = (checks: string[]) => (checks.length ? checks : [HAND_OVER])
  return { first: a.title, second: b.title, hours: b.hours, parts: { first: orBasic(a.checks), second: orBasic([...b.checks, ...lost]) }, why: wordsOf(data.why, 120) }
}

export const askSplit = (t: Whole): Promise<Split> => askFor('split', splitInput(t), (text) => readSplit(text, t))
