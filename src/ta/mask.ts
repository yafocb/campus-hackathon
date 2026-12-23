/**
 * 팀원 이름 가리기와 되돌리기. AI에게 보내기 전에 이름을 "팀원1"처럼 바꾸고, 받은 답에서 되돌린다.
 * 낱말 속 글자는 바꾸지 않는다("환경"의 환은 그대로). 성을 뗀 이름("환이", "지원님")도 함께 가린다.
 */

export interface NameMap {
  mask: (s: string) => string
  unmask: (s: string) => string
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const isKo = (s: string) => /[가-힣]/.test(s)
/** 이름 뒤에 붙는 조사·높임말. 이것들이 뒤따르면 이름으로 보고 가린다("환이", "지원님") */
const JOSA = '은|는|이|가|을|를|과|와|의|도|만|에게|에서|에|께서|께|한테|보다|처럼|부터|까지|마다|라도|이라도|야|아|이랑|랑|하고|이나|나|님|씨|들'
/**
 * 한글 이름: 앞은 한글이 아니고, 뒤는 한글이 아니거나(낱말 끝) 조사가 온다. "환경"의 환은 뒤가 조사가 아니라 그대로 둔다.
 * 영문 이름: 앞뒤가 영문·숫자가 아닐 때만 바꾼다. "Alan"이 "Plan" 속에서 잡히지 않게 한다.
 */
const wordRe = (form: string) =>
  isKo(form)
    ? new RegExp(`(?<![가-힣])${esc(form)}(?=${JOSA}|[^가-힣]|$)`, 'g')
    : new RegExp(`(?<![A-Za-z0-9])${esc(form)}(?![A-Za-z0-9])`, 'g')

export const nameMap = (members: { id: string; name: string }[]): NameMap => {
  const toks = members.filter((m) => m.name).map((m, i) => ({ token: `팀원${i + 1}`, name: m.name }))
  const full = toks.map((t) => ({ form: t.name, token: t.token }))
  // 성을 뗀 이름(김환→환). 한글 2~4글자 이름에만 하고, 다른 팀원의 전체 이름과 같은 꼴은 두지 않는다
  const dropped = toks
    .filter((t) => isKo(t.name) && t.name.length >= 2 && t.name.length <= 4)
    .map((t) => ({ form: t.name.slice(1), token: t.token }))
    .filter((d) => d.form.length >= 1 && !full.some((f) => f.form === d.form))
  // 긴 이름부터 바꿔 "김환"이 "환"보다 먼저 잡히게 한다
  const rules = [...full, ...dropped].sort((a, z) => z.form.length - a.form.length)
  const mask = (s: string) => rules.reduce((t, { form, token }) => t.replace(wordRe(form), token), s)
  // 되돌릴 때는 큰 번호부터 (팀원1이 팀원1x 앞을 먼저 집지 않게)
  const back = [...toks].sort((a, z) => z.token.length - a.token.length)
  const unmask = (s: string) =>
    back.reduce((t, { token, name }) => t.replace(new RegExp(`${esc(token)}(?!\\d)(님)?`, 'g'), (_, nim) => name + (nim ?? '')), s)
  return { mask, unmask }
}
