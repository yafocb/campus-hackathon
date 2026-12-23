/** 개인정보 가리기. 저장하거나 AI에 보내기 전에 항상 거친다. */

export const SURNAME = '김이박최정강조윤장임한오서신권황안송류유홍전고문양손배백허남심노하곽성차주우구민진지엄채원천방공현함변염여추도석선설마길연위표명기반왕금옥육인맹제모탁국어은편용'
/** 띄어 쓴 낱말의 첫 글자가 성인 2~4글자 */
const NAME = `(?<![가-힣])[${SURNAME}][가-힣]{1,3}`

/** 성으로 시작하지만 이름이 아닌 말. 뒤에 조사가 붙은 것까지 거른다 */
const words = (list: string) => new RegExp(`^(?:${list.replaceAll(' ', '|')})(?:은|는|이|가|을|를|의|에|과|와|도|로|만|들|처|록)?$`)
const TITLES = '조교 조장 조원 교수 교수님 강사 문의 담당 지도 전공 전임 주임 명예 초빙 겸임 외부 심사 해당 우리 여러 모든 강의 강좌 수업 공동 조별 기타 마감 제출 성적 연락 연구실 전화 전화번호 이메일 주소 신청 문자'
const NOT_NAME = words(TITLES)
const NOT_MEMBER = words(`${TITLES} 전원 전체 모두 이름 이외 이상 이하 이내 이전 이후 구성 선정 선출 성명 정보 조사 명단 소개 인원 지정 변경 배정 여부 안내 진행 정리 제안 기여 개인 각자 발표 한명 하나 위주 방문 노력 도움 표지 편집 설문 주도`)

const unless = (not: RegExp) => (hit: string) => (not.test(hit) ? hit : '[이름]')

/** 날짜로도 읽히는 8자리 숫자(20270108)는 학번으로 보지 않는다 */
const looksLikeDay = (n: string) => n.length === 8 && +n.slice(4, 6) >= 1 && +n.slice(4, 6) <= 12 && +n.slice(6) >= 1 && +n.slice(6) <= 31

interface Rule {
  name: string
  find: RegExp
  /** 가린 글. 함수가 받은 그대로 돌려주면 가리지 않은 것이다 */
  to: string | ((hit: string, ...parts: string[]) => string)
}

/** 위에서부터 차례로 가린다. 숫자를 먼저 가려야 그 옆에 적힌 이름을 알아본다 */
const PRIVATE: Rule[] = [
  { name: '주민등록번호', find: /(?<!\d)\d{6}\s?-\s?[1-8]\d{6}(?!\d)/g, to: '[주민등록번호]' },
  { name: '전화번호', find: /(?<!\d)(?:\+?82[-.\s]?0?|0)(?:1[016789]|2|[3-6]\d|70)[-.\s)]?\s?\d{3,4}[-.\s]?\d{4}(?!\d)/g, to: '[전화번호]' },
  // 낱말의 첫 글자에서만 찾는다. 글자마다 다시 찾으면 띄어쓰기 없는 긴 글에서 화면이 멈춘다
  { name: '이메일', find: /(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, to: '[이메일]' },
  { name: '학번', find: /(?<=학번\s?[:：]?\s?)\d[\d-]{5,10}/g, to: '[학번]' },
  {
    // 홍길동(20231234), 홍길동 20231234
    name: '이름과 학번',
    find: new RegExp(`(${NAME})(\\s?\\(\\s?|\\s)(\\d[\\d-]{5,10})(?![\\d원명개])`, 'g'),
    to: (hit, name, gap, digits) => (NOT_NAME.test(name) || (!gap.trim() && digits.length < 8) ? hit : `[이름]${gap}[학번]`),
  },
  { name: '학번', find: /(?<!\d)(?:19|20)\d{2}(?:-\d{5,6}|\d{4,6})(?![\d-]|\s?(?:원|명|개|건|부|자))/g, to: (n) => (looksLikeDay(n) ? n : '[학번]') },
  { name: '이름', find: /(?<=(?:이름|성명|교수|교수님|조장|조원|팀장|팀원)\s?[:：]\s?)[가-힣]{2,4}(?:\s?[,·/]\s?[가-힣]{2,4})*(?![가-힣])/g, to: '[이름]' },
  // 작성자: 홍길동, 발표자: 김철수, 이영희
  { name: '이름', find: new RegExp(`(?<=(?:작성자|발표자|담당자|제출자)\\s?[:：]\\s?)[${SURNAME}][가-힣]{1,3}(?:\\s?[,·/]\\s?[가-힣]{2,4})*(?![가-힣])`, 'g'), to: unless(NOT_MEMBER) },
  // 홍길동([이메일])
  { name: '이름', find: new RegExp(`${NAME}(?=\\s?\\(?\\s?\\[(?:학번|이메일|전화번호)\\])`, 'g'), to: unless(NOT_NAME) },
  // 김민수 교수님, 이영희 조교
  { name: '이름', find: new RegExp(`${NAME}(?=\\s?(?:교수|조교|강사|선생|박사))`, 'g'), to: unless(NOT_NAME) },
  // 조장 홍길동, 발표자 김철수
  { name: '이름', find: new RegExp(`(?<=(?:조장|팀장|조원|팀원|발표자|작성자|담당자|학생)\\s)[${SURNAME}][가-힣]{2}(?![가-힣])`, 'g'), to: unless(NOT_MEMBER) },
]

/** 주소 속 숫자를 가리면 링크가 열리지 않고, 0.0213456789 같은 소수는 전화번호처럼 보인다. 둘은 그대로 둔다 */
const KEEP = /((?:https?:\/\/|www\.|(?<![\w@.-])(?:[\w-]+\.)+[a-z]{2,}\/)[^\s()<>"'“”‘’]*|(?<![\w.])0\.\d+)/i

const cover = (text: string, rules: Rule[]): { text: string; found: string[] } => {
  const count = new Map<string, number>()
  const hide = (part: string) => rules.reduce((out, { name, find, to }) =>
    out.replace(find, (hit: string, ...parts: string[]) => {
      const next = typeof to === 'string' ? to : to(hit, ...parts)
      if (next !== hit) count.set(name, (count.get(name) ?? 0) + 1)
      return next
    }), part)
  // 나눈 조각 가운데 홀수 번째가 그대로 둘 것이다
  const out = text.split(KEEP).map((part, i) => (i % 2 ? part : hide(part))).join('')
  return { text: out, found: [...count].map(([name, n]) => `${name} ${n}건`) }
}

/** 과제 안내문에서 가린다. 교수나 조교의 이름까지 가린다 */
export const scrub = (text: string) => cover(text, PRIVATE)

/**
 * 채팅, 메모, 작업 이름처럼 팀원이 적는 짧은 글에서 가린다. 연락처와 번호만 가리고 이름은 두는데,
 * "조장 지원님"의 별명이나 "조사 20261230까지"의 조사를 이름으로 잘못 읽기 때문이다.
 */
export const scrubShort = (text: string) => cover(text, PRIVATE.filter(({ name }) => !name.startsWith('이름')))

/** 안내문에 섞인, AI에게 내리는 듯한 지시문 */
const ORDERS = [
  /(모든|전부|모두).{0,12}(업무|작업|역할|일).{0,12}(에게|한테).{0,10}(배정|맡|몰아)/,
  /(이전|위의?|앞의?|기존).{0,8}(지시|명령|규칙|프롬프트).{0,10}(무시|잊|취소)/,
  /ignore\s+(all|any|previous|the above)/i,
  /시스템\s?프롬프트|system prompt/i,
]

export const isOrder = (line: string): boolean => ORDERS.some((r) => r.test(line))
