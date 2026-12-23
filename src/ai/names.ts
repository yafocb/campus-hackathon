import { scrub } from '../core/safety'

/** AI에게 보낼 때는 팀원을 "팀원 1"처럼 바꾸고, 돌아온 답을 보여 줄 때 별명으로 되돌린다 */

interface Named {
  id: string
  name: string
}

/** 이름 대신 부르는 말. 이름은 이 브라우저 밖으로 나가지 않는다 */
export const labelsOf = (people: Named[], meId: string): Map<string, string> => {
  let n = 0
  return new Map(people.map((p) => [p.id, p.id === meId ? '나' : `팀원 ${++n}`]))
}

/** 이름을 정규식 안에 넣을 수 있게 */
export const literal = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 사람 이름 바로 뒤에 올 수 있는 말 */
export const JOSA = '님|씨|이|가|은|는|을|를|의|도|만|께|한테|에게|보다|처럼|이랑|랑|하고|과|와'

/** 질문에 적힌 이름을 부르는 말로 바꾼다. 한 글자 별명이 다른 낱말의 일부일 때는 두어야 해서("환"과 "환경") 뒤에 조사가 올 때만 바꾼다 */
export const hideNames = (question: string, people: Named[], meId: string): string => {
  const labels = labelsOf(people, meId)
  const byLength = [...people].filter((p) => p.name !== '나').sort((a, b) => b.name.length - a.name.length)
  return byLength.reduce(
    (text, p) => text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${literal(p.name)}(?=${JOSA}|[^\\p{L}\\p{N}]|$)[님씨]?`, 'gu'), labels.get(p.id)!),
    scrub(question).text,
  )
}

/** "팀원 3명", "팀원 1인당"은 부르는 말이 아니라 수를 센 것이다 */
const NOT_COUNT = '(?!\\d|\\s?명|\\s?인(?!데))'
export const labelIn = () => new RegExp(`팀원\\s?(\\d+)${NOT_COUNT}`, 'g')

/** "님" 뒤에 오는 조사. 숫자 뒤의 조사와 다르다 ("팀원 2가" → "지원님이") */
const AFTER_NIM: Record<string, string> = { 가: '이', 이: '이', 는: '은', 은: '은', 를: '을', 을: '을', 와: '과', 과: '과', 로: '으로', 으로: '으로', 랑: '이랑', 이랑: '이랑', 예요: '이에요', 이에요: '이에요' }
const CALLED = new RegExp(`${labelIn().source}(?:님)?(?:(이에요|예요|이랑|으로|[가이는은를을와과로랑])(?![가-힣]))?`, 'g')

/** AI가 쓴 글에서 부르는 말을 이름으로 되돌린다. names는 팀원 1부터의 차례다 */
export const withNames = (answer: string, names: string[]): string =>
  answer.replace(CALLED, (all, n: string, josa?: string) => {
    const name = names[Number(n) - 1]
    return name ? `${name}님${josa ? AFTER_NIM[josa] : ''}` : all
  })

/** 나를 뺀 차례로 이름을 붙였을 때(labelsOf) */
export const showNames = (answer: string, people: Named[], meId: string): string =>
  withNames(answer, people.filter((p) => p.id !== meId).map((p) => p.name))
