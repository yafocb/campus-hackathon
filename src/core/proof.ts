/** AI가 근거라고 준 문장이 정말 자료에 있는지 본다. 띄어쓰기와 문장부호는 달라도 된다 */

const squash = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '')

/** 이보다 짧은 말은 어디에나 있어서 근거로 치지 않는다 */
const SHORTEST = 6

/** source에 있는 문장이면 그대로, 없으면 빈 글자를 돌려준다. 여러 문장을 확인할 때는 한 번만 만들어 쓴다 */
export const proofIn = (source: string) => {
  const all = squash(source)
  return (v: unknown, shortest = SHORTEST): string => {
    const s = typeof v === 'string' ? v.trim() : ''
    return squash(s).length >= shortest && all.includes(squash(s)) ? s : ''
  }
}
