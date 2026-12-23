/**
 * 글 안의 큰따옴표를 \"로 적지 않아서 JSON.parse가 읽지 못하는 답을 읽는다.
 * AI는 {"answer":"팀원 1이 "자료 조사"를 맡아요."}처럼 이름을 큰따옴표로 묶다가 자주 틀린다.
 * 큰따옴표 바로 뒤에 다음 칸이나 닫는 괄호가 올 때만 글이 끝난 것으로 보고, 나머지는 글의 일부로 읽는다.
 */

const KEY_END = /\s*:/y
const IN_OBJECT = /\s*(?:\}|,\s*(?:"\w+"\s*:|\}))/y
const IN_LIST = /\s*(?:\]|,\s*["{[\]\d-])/y
const PLAIN = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y
const ESCAPED = /\\(?:u[\da-fA-F]{4}|[^])/y
const SPACE = /\s*/y

const lettersOf = (escaped: string): string => {
  try {
    return JSON.parse(`"${escaped}"`) as string
  } catch {
    // \'처럼 JSON에 없는 표시는 뒤의 글자만 쓴다
    return escaped.slice(1)
  }
}

/** from에 있는 괄호부터 짝이 맞는 괄호까지 읽는다. end는 마지막 괄호의 자리다. 읽을 수 없으면 오류를 던진다 */
export const looseJson = (s: string, from: number): { value: unknown; end: number } => {
  let i = from
  const found = (re: RegExp, spot = i): string | undefined => {
    re.lastIndex = spot
    return re.exec(s)?.[0]
  }
  const take = (re: RegExp): string => {
    const text = found(re)
    if (text === undefined) throw new SyntaxError('JSON이 아니다')
    i += text.length
    return text
  }

  const words = (end: RegExp): string => {
    let out = ''
    for (i++; i < s.length; ) {
      if (s[i] === '\\') out += lettersOf(take(ESCAPED))
      else if (s[i] === '"' && found(end, i + 1) !== undefined) {
        i++
        return out
      } else out += s[i++]
    }
    throw new SyntaxError('글이 끝나지 않았다')
  }

  const value = (end: RegExp): unknown => {
    take(SPACE)
    const c = s[i]
    if (c === '"') return words(end)
    if (c === '{')
      return Object.fromEntries(
        items('}', () => {
          const name = words(KEY_END)
          take(KEY_END)
          return [name, value(IN_OBJECT)]
        }),
      )
    if (c === '[') return items(']', () => value(IN_LIST))
    return JSON.parse(take(PLAIN))
  }

  const items = <T>(close: string, read: () => T): T[] => {
    const out: T[] = []
    i++
    for (;;) {
      take(SPACE)
      if (s[i] === close) {
        i++
        return out
      }
      // 이름 칸은 큰따옴표로 시작해야 한다
      if (close === '}' && s[i] !== '"') throw new SyntaxError('JSON이 아니다')
      out.push(read())
      take(SPACE)
      if (s[i] === ',') i++
      else if (s[i] !== close) throw new SyntaxError('JSON이 아니다')
    }
  }

  return { value: value(IN_LIST), end: i - 1 }
}
