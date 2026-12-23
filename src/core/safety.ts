/** 개인정보 가리기. 저장하거나 AI에 보내기 전에 항상 거친다. */
const PRIVATE: { name: string; find: RegExp; to: string }[] = [
  { name: '주민등록번호', find: /(?<!\d)\d{6}\s?-\s?[1-4]\d{6}(?!\d)/g, to: '[주민등록번호]' },
  { name: '전화번호', find: /(?<!\d)01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g, to: '[전화번호]' },
  { name: '이메일', find: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, to: '[이메일]' },
  { name: '학번', find: /학번\s*[:：]?\s*\d{6,10}/g, to: '학번 [가림]' },
  {
    name: '이름',
    find: /(이름|성명|담당\s?교수|교수님|조장|조원|팀장|팀원)\s*[:：]\s*[가-힣]{2,4}(?:\s*[,·/]\s*[가-힣]{2,4})*(?![가-힣])/g,
    to: '$1: [이름]',
  },
]

export const scrub = (text: string): { text: string; found: string[] } => {
  const found: string[] = []
  let out = text
  for (const p of PRIVATE) {
    const hits = out.match(p.find)?.length ?? 0
    if (!hits) continue
    out = out.replace(p.find, p.to)
    found.push(`${p.name} ${hits}건`)
  }
  return { text: out, found }
}

/** 안내문에 섞인, AI에게 내리는 듯한 지시문 */
const ORDERS = [
  /(모든|전부|모두).{0,12}(업무|작업|역할|일).{0,12}(에게|한테).{0,10}(배정|맡|몰아)/,
  /(이전|위의?|앞의?|기존).{0,8}(지시|명령|규칙|프롬프트).{0,10}(무시|잊|취소)/,
  /ignore\s+(all|any|previous|the above)/i,
  /시스템\s?프롬프트|system prompt/i,
]

export const isOrder = (line: string): boolean => ORDERS.some((r) => r.test(line))
