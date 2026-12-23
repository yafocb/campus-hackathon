import type { PlanTask } from './types'

/** 안내문에 적힌 제출 조건 한 줄. 문장을 고쳐 쓰지 않고 그대로 둔다 ("15장 이내"가 "15장 분량"이 되지 않게) */
export interface Term {
  id: string
  /** 분량, 파일 이름처럼 무엇에 대한 조건인지 */
  name: string
  text: string
  /** 안내문의 근거 문장. 비어 있으면 안내문에서 찾지 못한 조건이다 */
  evidence: string
  /** 이 조건을 확인할 작업. 비어 있으면 마지막에 제출할 때 확인한다 */
  taskId: string
}

/** 확인할 조건이 아니라 참고로 보여 주는 것 */
export const POINTS = '배점'

/** 위에서부터 먼저 맞는 이름을 쓴다 */
const RULES: [name: string, find: RegExp][] = [
  ['표절', /표절|유사도|카피킬러/],
  ['출처', /참고\s?문헌|출처|인용|APA|MLA/i],
  ['파일 이름', /파일\s?(?:이름|명)/],
  ['제출 방법', /(?:LMS|e-?class|이클래스|블랙보드|클래스룸|사이버캠퍼스|게시판|메일|\[이메일\]).{0,16}(?:제출|업로드|올리|올려|보내)/i],
  ['파일 형식', /(?:PDF|HWPX?|DOCX?|PPTX?|MP4|ZIP|한글|워드)\s*(?:파일|형식|문서|으?로\s*(?:제출|변환|저장|올|내))/i],
  ['글꼴과 여백', /글꼴|폰트|글자\s?크기|줄\s?간격|여백/],
  ['AI 사용', /(?:AI|인공지능|챗GPT|ChatGPT).{0,20}(?:사용|활용|금지|허용|표기|밝)/i],
  [POINTS, /배점|감점|평가\s*(?:기준|항목|[:：])|\d+\s*점(?!검)/],
  ['구성', /표지|목차|(?:반드시|꼭|필수|빠짐없이).{0,24}(?:포함|넣|담|작성|적)|포함(?:해야|되어야|시켜야|하세요|합니다)/],
  ['분량', /\d+\s*(?:쪽|페이지|장|분|자|단어|개|건|명|부)\s*(?:이내|이하|이상|내외|안팎|미만)/],
]

/** 마지막에 제출할 때 한 번에 확인하는 조건 */
const AT_LAST = ['파일 이름', '제출 방법', '파일 형식', 'AI 사용', POINTS]

/** 문장에 나온 낱말로 어느 작업의 조건인지 정한다 */
const PLACES: [find: RegExp, kinds: string[]][] = [
  [/PPT|발표\s?자료|슬라이드|파워포인트/i, ['slides']],
  [/보고서|리포트|레포트|제안서|기획서|소논문/, ['report_final']],
  [/영상|UCC/i, ['video_edit']],
  [/포스터|카드뉴스|리플릿/, ['poster']],
  [/설문|응답/, ['survey_run']],
  [/사례|자료|문헌\s?조사/, ['research_sum']],
  [/발표/, ['talk']],
  [/./, ['report_final', 'slides', 'video_edit', 'poster']],
]

export const findTerms = (lines: string[], tasks: PlanTask[]): Term[] => {
  const idOf = (kind: string) => tasks.find((t) => t.kind === kind)?.id
  return lines.flatMap((line, i): Term[] => {
    const name = RULES.find(([, find]) => find.test(line))?.[0]
    if (!name) return []
    const kinds = AT_LAST.includes(name) ? [] : PLACES.filter(([find]) => find.test(line)).flatMap(([, k]) => k)
    return [{ id: `c${i + 1}`, name, text: line, evidence: line, taskId: kinds.map(idOf).find((id) => !!id) ?? '' }]
  })
}

const amountOf = (text: string) => /(\d+)\s*\S{1,4}?\s*(이내|이하|이상|내외|안팎|미만)/.exec(text)?.slice(1).join()

/** 이 작업을 확인하는 사람이 하나씩 체크할 것: 작업의 완료 조건과 안내문의 제출 조건. 같은 분량을 두 번 묻지는 않는다 */
export const checksOf = (task: PlanTask, terms: Term[]): string[] => {
  const known = task.doneWhen.map(amountOf)
  const same = (c: Term) => c.name === '분량' && known.includes(amountOf(c.text))
  return [...task.doneWhen, ...terms.filter((c) => c.taskId === task.id && c.name !== POINTS && !same(c)).map((c) => c.text)]
}

/** 마지막에 제출할 때 체크할 것. 작업마다 확인한 조건도 최종본에서 한 번 더 본다 */
export const finalChecks = (terms: Term[]): string[] => terms.filter((c) => c.name !== POINTS).map((c) => c.text)
