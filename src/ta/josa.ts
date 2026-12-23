/**
 * 한국어 조사를 받침에 맞춰 고른다. 앱 문구가 "1개예요 / 32명이에요 / 12쪽으로 / 15장 이내를 / '보고서 초안'은"처럼
 * 자연스럽게 읽히도록, 낱말의 마지막 글자 받침을 보고 조사를 붙인다.
 */

/**
 * 마지막 글자의 받침 코드. 한글이 아니면 -1 (0 받침 없음, 8 ㄹ)
 * 끝에 괄호 묶음이 있으면("보고서 초안(담당 팀원4님)") 빼고 그 앞 낱말의 받침을 본다.
 * 쉼표로 이은 글이면 자연히 마지막 작업 이름을 보게 된다.
 */
export const jong = (word: string): number => {
  const w = word.trimEnd().replace(/\s*\([^()]*\)$/, '').trimEnd()
  const ch = w.charCodeAt(w.length - 1)
  if (Number.isNaN(ch) || ch < 0xac00 || ch > 0xd7a3) return -1
  return (ch - 0xac00) % 28
}

const pick = (word: string, withJong: string, noJong: string): string => (jong(word) > 0 ? withJong : noJong)

/** 은/는 */
export const topic = (word: string): string => word + pick(word, '은', '는')
/** 이/가 */
export const subj = (word: string): string => word + pick(word, '이', '가')
/** 을/를 */
export const obj = (word: string): string => word + pick(word, '을', '를')
/** 이에요/예요 */
export const iyeyo = (word: string): string => word + pick(word, '이에요', '예요')
/** 으로/로 (ㄹ 받침은 '로') */
export const dir = (word: string): string => {
  const j = jong(word)
  return word + (j > 0 && j !== 8 ? '으로' : '로')
}
