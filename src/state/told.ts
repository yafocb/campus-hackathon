import { inBatch } from './store'

/**
 * 방금 내가 한 일을 적어 두는 자리. 화면이 꺼내서 잠깐 알린다 (ui/news.ts).
 * 시연처럼 한꺼번에 처리하는 일(batch)은 내가 누른 것이 아니라서 적지 않는다.
 */
let told = ''

export const tell = (what: string) => {
  if (!inBatch()) told = what
}

/** 적어 둔 것을 꺼내고 비운다. 없으면 빈 글자 */
export const takeTold = (): string => {
  const was = told
  told = ''
  return was
}
