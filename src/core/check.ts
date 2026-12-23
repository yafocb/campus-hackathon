import { jsonIn } from './brief'

/** AI가 결과물을 먼저 살펴본 것. 확인은 사람이 하고, 이것은 참고만 한다 */
export interface Look {
  /** yes 보임, no 안 보임, unsure 준 자료만으로는 알 수 없음 */
  found: 'yes' | 'no' | 'unsure'
  /** 결과물에서 무엇을 보았는지, 또는 무엇이 없어서 모르는지 */
  why: string
}

const FOUND: unknown[] = ['yes', 'no', 'unsure']

/** AI 답변을 조건마다 하나씩 나눠 읽는다. 형식이 맞지 않는 것은 버려서 빈자리로 두고, 하나도 읽지 못하면 오류를 던진다 */
export const readLooks = (answer: string, count: number): (Look | undefined)[] => {
  let items: Record<string, unknown>[] = []
  try {
    const data = jsonIn(answer) as { checks?: unknown }
    const list = Array.isArray(data) ? data : data.checks
    if (Array.isArray(list)) items = list
  } catch {
    // 아래에서 빈 목록으로 다룬다
  }
  const looks = Array.from({ length: count }, (_, i): Look | undefined => {
    const it = items.find((x) => Number(x?.n) === i + 1)
    const why = typeof it?.why === 'string' ? it.why.trim().slice(0, 120) : ''
    return why && FOUND.includes(it?.found) ? { found: it!.found as Look['found'], why } : undefined
  })
  if (!looks.some((l) => l)) throw new Error('AI의 답을 읽지 못했어요.')
  return looks
}
