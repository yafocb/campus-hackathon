import { analyzeBrief } from '../core/brief'
import type { Deadline } from '../core/dates'
import { planFrom, type Plan } from '../core/plan'
import { applyAnswer } from '../state/project'
import { state, within } from '../state/store'
import { askBrief } from './client'

/**
 * 안내문을 읽은 두 목록: 정해진 규칙으로 뽑은 것과 AI가 뽑은 것.
 * 둘 다 들고 있다가 팀이 견줘 보고 고른다. 고친 내용은 목록마다 따로 남는다.
 */
export interface List {
  plan: Plan
  dates: Deadline[]
  /** 처음 찾은 할 일의 이름. 팀이 지우거나 더한 뒤에도 누가 무엇을 찾았는지 견줄 수 있다 */
  found: string[]
}

export interface Reading {
  rules: List
  ai?: List
  /** AI의 답이 아직 오지 않았는지, 그동안 화면도 함께 기다리는지 */
  asking: boolean
  waiting: boolean
  /** AI가 뽑지 못한 까닭 */
  error: string
}

export type Reader = 'ai' | 'rules'

/** 프로젝트마다 하나. 새로고침하면 지금 쓰는 목록만 남는다 */
const readings = new Map<string, Reading>()

const take = (): List => ({ plan: state.plan, dates: state.project.dates, found: state.plan.tasks.map((t) => t.title) })

const put = (list: Pick<List, 'plan' | 'dates'>) => {
  state.plan = list.plan
  state.project.dates = list.dates
}

export const readerNow = (): Reader => state.plan.reader ?? 'rules'

/** 지금 프로젝트의 두 목록. AI에게 묻지 않았으면 없다 */
export const readingNow = (): Reading | undefined => {
  const kept = readings.get(state.current)
  if (kept && (kept.rules.plan === state.plan || kept.ai?.plan === state.plan)) return kept
  if (readerNow() === 'rules') return undefined
  // 규칙은 언제 뽑아도 똑같아서, AI가 뽑은 것만 남아 있어도 견줄 수 있다
  const a = analyzeBrief(state.plan.brief)
  const made: Reading = { rules: { plan: planFrom(a), dates: a.dates, found: a.tasks.map((t) => t.title) }, ai: take(), asking: false, waiting: false, error: '' }
  readings.set(state.current, made)
  return made
}

/**
 * 규칙으로 뽑은 목록을 둔 채 AI에게도 묻는다. 답이 오면 그 목록으로 바꾸고, 기다리지 않기로 했으면 견줄 수 있게 옆에만 둔다.
 * 답이 온 때까지 화면이 기다리고 있었는지 돌려준다.
 */
export const startReading = async (): Promise<boolean> => {
  const id = state.current
  const r: Reading = { rules: take(), asking: true, waiting: true, error: '' }
  readings.set(id, r)
  let waited = true
  try {
    const answer = await askBrief(state.plan.brief)
    waited = r.waiting
    const q = state.quests.find((x) => x.id === id)
    // 그사이 안내문을 바꿨거나 프로젝트를 시작했으면 이 답은 쓸 데가 없다
    if (q && !q.startedAt && q.plan === r.rules.plan)
      within(id, () => {
        const now = { plan: state.plan, dates: state.project.dates }
        try {
          applyAnswer(answer)
        } catch {
          r.error = 'AI의 답을 읽지 못했어요.'
          return
        }
        r.ai = take()
        if (!waited) put(now)
      })
  } catch (e) {
    waited = r.waiting
    r.error = (e as Error).message
  }
  Object.assign(r, { asking: false, waiting: false })
  return waited
}

/** 기다리지 않고 규칙으로 뽑은 것부터 본다. AI의 답은 오는 대로 견줄 수 있다 */
export const stopWaiting = () => {
  const r = readingNow()
  if (r) r.waiting = false
}

/** 다른 AI에게 받아 온 답변으로 바꾼다. 쓰던 목록은 견줄 수 있게 남긴다 */
export const usePasted = (answer: string) => {
  const rules = readingNow()?.rules ?? take()
  applyAnswer(answer)
  readings.set(state.current, { rules, ai: take(), asking: false, waiting: false, error: '' })
}

/** 쓰는 목록을 바꾼다 */
export const useList = (who: Reader) => {
  const r = readingNow()
  const next = r?.[who]
  if (!r || !next || who === readerNow()) return
  r[readerNow()]!.dates = state.project.dates
  put(next)
}

/** 두 목록에서 이름이 다른 할 일과 같은 할 일의 수 */
export const compare = (a: string[], b: string[]) => ({
  same: a.filter((t) => b.includes(t)).length,
  onlyA: a.filter((t) => !b.includes(t)),
  onlyB: b.filter((t) => !a.includes(t)),
})
