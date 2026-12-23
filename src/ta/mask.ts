import { JOSA, literal } from '../ai/names'
import { SURNAME } from '../core/safety'

/**
 * 팀원 이름 가리기와 되돌리기. AI에게 보내기 전에 이름을 "팀원1"처럼 바꾸고, 받은 답에서 되돌린다.
 * 흔한 낱말과 겹치는 짧은 별명("환", "지원")은 사람을 부르는 말이 뒤에 올 때만 가린다(ai/chat.ts linesOf와 같은 방식).
 * 성씨가 붙은 꼴(이지원, 김환)과 "4조 …" 이름 줄, 괄호 안 이름도 함께 가린다. 금액·개수(5,000원, 15장)는 건드리지 않는다.
 */

export interface NameMap {
  mask: (s: string) => string
  unmask: (s: string) => string
}

const esc = literal
const isKo = (s: string) => /[가-힣]/.test(s)

/** 흔한 낱말과 겹칠 수 있는 1~2글자 별명 뒤에 와야 사람으로 보는 말 */
const SHORT_AFTER = `\\s?(?:님|씨)|에게|한테|[아야],|이(?:가|는|도|랑|한테|에게)`
/** 3글자 이상 별명·성씨 붙은 꼴 뒤에 오는 말 (웬만한 경계에서 가린다) */
const LONG_AFTER = `\\s?(?:님|씨)|${JOSA}|[^가-힣\\w]|$`
/** 한 글자 별명에 성씨가 붙은 꼴(김환)을 가리는 제한된 자리: 님·씨·이가·이는·에게·한테·쌍점 */
const SUR1_AFTER = `\\s?(?:님|씨)|이(?:가|는)|에게|한테|\\s*[:：]`

const SUR = `[${SURNAME}]`
/** 사람 이름 꼴: 성씨로 시작하는 2~4글자 */
const nameShaped = new RegExp(`^${SUR}[가-힣]{1,3}$`)

interface Form {
  base: string
  token: string
}

/** 별명에서 가릴 뿌리(base). 성씨로 시작하고 떼면 두 글자 이상 남을 때만 성씨를 뗀다(김지원→지원) */
const baseOf = (name: string): string =>
  isKo(name) && name.length >= 3 && SURNAME.includes(name[0]) ? name.slice(1) : name

export const nameMap = (members: { id: string; name: string }[]): NameMap => {
  const toks = members.filter((m) => m.name).map((m, i) => ({ token: `팀원${i + 1}`, name: m.name }))
  const names = new Set(toks.map((t) => t.name))
  // base가 다른 팀원의 전체 이름과 같아지면 떼지 않는다
  const forms: Form[] = toks.map((t) => {
    const base = baseOf(t.name)
    return { base: base !== t.name && names.has(base) ? t.name : base, token: t.token }
  })
  // 긴 base부터 바꾼다 (알라노 → 각이 → 지원 → 환)
  const byLen = [...forms].sort((a, z) => z.base.length - a.base.length)

  /** 이름 줄의 한 토큰이 어느 팀원인지 (성씨를 뗀 base로 맞춘다). 아니면 undefined */
  const tokenFor = (word: string): string | undefined =>
    byLen.find((f) => isKo(f.base) && new RegExp(`^(?:${SUR})?${esc(f.base)}$`).test(word))?.token

  /** "4조 …" 이름 줄: 이름 꼴이 둘 이상 이어지고 하나는 세 글자면 팀원은 팀원N, 모르는 이름은 [이름] */
  const maskRoster = (line: string): string => {
    const m = /^(\s*\d+\s*(?:조|팀)\s+)(.*)$/.exec(line)
    if (!m) return line
    const parts: { word: string; sep: string }[] = []
    let rest = m[2]
    for (;;) {
      const t = /^([가-힣]{2,4})([ ,]+|$)/.exec(rest)
      if (!t || !nameShaped.test(t[1])) break
      parts.push({ word: t[1], sep: t[2] })
      rest = rest.slice(t[0].length)
      if (!t[2]) break
    }
    if (parts.length < 2 || !parts.some((p) => p.word.length >= 3)) return line
    return m[1] + parts.map((p) => (tokenFor(p.word) ?? '[이름]') + p.sep).join('') + rest
  }

  const mask = (raw: string): string => {
    let s = raw.split('\n').map(maskRoster).join('\n')
    for (const { base, token } of byLen) {
      if (!isKo(base)) {
        // 영문 이름: 앞뒤가 영문·숫자가 아닐 때만 ("Alan"이 "Plan" 속에서 잡히지 않게)
        s = s.replace(new RegExp(`(?<![A-Za-z0-9])${esc(base)}(?![A-Za-z0-9])`, 'g'), token)
        continue
      }
      // 성씨 붙은 꼴 먼저 (이지원 → 지원보다, 모각이 → 각이보다 먼저 집는다)
      const surAfter = base.length >= 2 ? LONG_AFTER : SUR1_AFTER
      s = s.replace(new RegExp(`(?<![가-힣])${SUR}${esc(base)}(?=${surAfter})`, 'g'), token)
      // 괄호 안에 이름만 (사회자(김환))
      s = s.replace(new RegExp(`\\(\\s*(?:${SUR})?${esc(base)}\\s*\\)`, 'g'), `(${token})`)
      // 별명 그대로. 한 글자는 숫자·만·천·백·억 뒤에서는 안 바꾼다(30명이·15장)
      const before = base.length === 1 ? `(?<![\\d가-힣])(?<!만|천|백|억)` : `(?<![가-힣])`
      const bareAfter = base.length >= 3 ? LONG_AFTER : SHORT_AFTER
      s = s.replace(new RegExp(`${before}${esc(base)}(?=${bareAfter})`, 'g'), token)
    }
    return s
  }

  // 되돌릴 때는 큰 번호부터 (팀원1이 팀원1x 앞을 먼저 집지 않게)
  const back = [...toks].sort((a, z) => z.token.length - a.token.length)
  const unmask = (s: string) =>
    back.reduce((t, { token, name }) => t.replace(new RegExp(`${esc(token)}(?!\\d)(님)?`, 'g'), (_, nim) => name + (nim ?? '')), s)
  return { mask, unmask }
}
