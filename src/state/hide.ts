import { scrubShort } from '../core/safety'

/**
 * 팀원이 함께 보는 글은 저장하기 전에 연락처와 번호를 가린다.
 * 이 폴더는 화면을 모르므로 무엇을 가렸는지만 남겨 두고, 알리는 일은 ui/hidden.ts가 한다.
 */
const found = new Set<string>()

export const hide = (text: string): string => {
  const safe = scrubShort(text)
  for (const f of safe.found) found.add(f.replace(/ \d+건$/, ''))
  // 규칙에 어긋나 저장하지 못한 글까지 가렸다고 알리지 않게, 이번 동작이 끝나면 비운다
  if (found.size) queueMicrotask(() => found.clear())
  return safe.text
}

/** 받침이 있으면 을, 없으면 를 */
const objectOf = (word: string) => word + ((word.charCodeAt(word.length - 1) - 0xac00) % 28 ? '을' : '를')

/** 방금 저장한 글에서 무엇을 가렸는지 한 줄로. 가린 것이 없으면 빈 글자. 한 번 읽으면 비운다 */
export const hiddenNote = (): string => {
  const names = [...found].join(', ')
  found.clear()
  return names && `${objectOf(names)} 가리고 올렸어요`
}
