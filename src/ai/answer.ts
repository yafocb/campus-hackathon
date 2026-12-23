import { jsonIn } from '../core/brief'

/** AI의 답에서 값을 꺼낸다. 모양이 틀린 값은 빈 값으로 본다 */

/** 답에 든 JSON. 묶지 않고 목록만 보냈으면 items에 담는다 */
export const dataIn = (answer: string): Record<string, unknown> => {
  const data = jsonIn(answer)
  if (!data || typeof data !== 'object') throw new Error('묶음이 아니에요')
  return Array.isArray(data) ? { items: data } : (data as Record<string, unknown>)
}

/** 글자만, 정해진 길이까지 */
export const wordsOf = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** 목록만, 정해진 개수까지 */
export const listOf = (v: unknown, max: number): Record<string, unknown>[] =>
  Array.isArray(v) ? v.slice(0, max).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []
