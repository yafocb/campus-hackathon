import { dataIn, listOf, wordsOf } from './answer'
import { askFor } from './client'
import { withoutOrders } from '../core/brief'
import prompt from '../core/prompt.json'
import { proofIn } from '../core/proof'
import { scrub } from '../core/safety'

/** 발표 예상 질문. 자료를 보낼 모양으로 묶고, 돌아온 질문이 정말 자료에서 나왔는지 본다 */

/** AI에게 보여 줄 자료 하나. 글은 이름과 연락처를 가린 것이어야 한다 */
export interface Source {
  name: string
  text: string
}

export interface Question {
  q: string
  /** 왜 이것을 물을지 */
  why: string
  /** 대답의 실마리 */
  tip: string
  /** 질문이 나온 곳. 자료에서 찾은 문장만 남긴다 */
  quote: string
  /** quote가 있는 자료의 이름 */
  from: string
}

/** 몇 개까지 받을지 */
const COUNT = 5
/** 자료를 모두 합쳐 이만큼만 보낸다. 자료마다 붙이는 이름이 들어갈 자리를 남긴다 */
const LIMIT = prompt.limits.talk - 1000

/** 앞에 있는 자료부터 담고, 넘치는 뒤쪽은 자른다 */
export const packSources = (sources: Source[]): Source[] => {
  let left = LIMIT
  return sources.flatMap((s) => {
    const text = s.text.trim().slice(0, Math.max(0, left))
    left -= text.length
    return text ? [{ name: s.name, text }] : []
  })
}

/** AI의 답을 검사한다. 자료에 없는 인용은 지우고 질문만 남긴다 */
export const readQuestions = (answer: string, sources: Source[]): Question[] => {
  const { items } = dataIn(answer)
  if (!Array.isArray(items)) throw new Error('질문 목록이 없어요')
  const finders = sources.map((s) => ({ name: s.name, find: proofIn(s.text) }))
  const seen = new Set<string>()
  const questions = listOf(items, 12).flatMap((it): Question[] => {
    const q = wordsOf(it.q, 200)
    if (!q || seen.has(q)) return []
    seen.add(q)
    const quote = wordsOf(it.quote, 240)
    const from = finders.find((f) => f.find(quote))?.name ?? ''
    return [{ q, why: wordsOf(it.why, 240), tip: wordsOf(it.tip, 400), quote: from && quote, from }]
  })
  // 자료가 모자라면 빈 목록이 맞는 답이고, 모양이 틀린 것만 다시 묻는다
  if (items.length && !questions.length) throw new Error('질문의 모양이 맞지 않아요')
  return questions.slice(0, COUNT)
}

export const askQuestions = (task: string, brief: string, sources: Source[]): Promise<Question[]> => {
  const packed = packSources(sources)
  const talk = packed.map((s) => `[${s.name}]\n${s.text}`).join('\n\n')
  return askFor('questions', { task: scrub(task).text, brief: withoutOrders(brief).slice(0, prompt.limits.brief), talk }, (a) => readQuestions(a, packed))
}

/** 복사해서 연습할 때 쓰는 글. 실마리는 따로 모아 먼저 스스로 답해 보게 한다 */
export const questionsText = (task: string, questions: Question[]): string =>
  [
    `${task} 예상 질문 (AI가 만든 질문이라 틀릴 수 있어요)`,
    ...questions.map((x, i) => `${i + 1}. ${x.q}`),
    '',
    '대답의 실마리',
    ...questions.map((x, i) => `${i + 1}. ${x.tip || '없음'}`),
  ].join('\n')
