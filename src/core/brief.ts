import { ROLES } from '../state/roles'
import type { RoleKey } from '../state/types'
import { findDates, LAST_TIME, todayText, type DateKind, type Deadline } from './dates'
import { looseJson } from './looseJson'
import prompt from './prompt.json'
import { isOrder, scrub, scrubShort } from './safety'
import { hoursFor, isKind, STANDARD, type Kind, type Standard } from './standard'
import { findTerms, type Term } from './terms'
import type { PlanTask } from './types'

export interface Analysis {
  tasks: PlanTask[]
  /** 안내문에서 찾은 날짜. 제출일을 하나로 정하지 못하면 지어내지 않고 사용자에게 묻는다 */
  dates: Deadline[]
  /** 분량, 파일 이름처럼 안내문에 적힌 제출 조건 */
  terms: Term[]
  /** 화면에 그대로 보여 줄 알림 */
  notes: string[]
  /** 개인정보를 가린 안내문. 저장하거나 AI에 보낼 때는 이것만 쓴다 */
  safeText: string
}

/* ---------------- 할 일 뽑기 (규칙) ---------------- */

const linesOf = (text: string): string[] =>
  text
    .split(/\n+|(?<=[다요함음임]\.)\s+/)
    .map((l) => l.replace(/^\s*(?:[·•\-–*※▪○●◦□■]+|\d{1,2}[.)])\s*/, '').trim())
    .filter(Boolean)

/** AI에게 내리는 듯한 지시문만 뺀 안내문. AI에게 보낼 때와 AI 답변의 근거를 찾을 때 쓴다 */
export const withoutOrders = (safeText: string): string =>
  linesOf(safeText).filter(isOrder).reduce((text, order) => text.replace(order, ''), safeText)

interface Rule {
  find: RegExp
  kinds: Kind[]
  amount?: RegExp
}

const RULES: Rule[] = [
  { find: /(사례|자료|문헌|선행\s?연구|현황|시장|트렌드).{0,14}(조사|수집|찾아|정리)|조사(하|한|를|해)|리서치/, kinds: ['research_a', 'research_b', 'research_sum'], amount: /(\d+)\s*(?:개|건|편|곳)/ },
  { find: /설문/, kinds: ['survey_make', 'survey_run', 'survey_read'], amount: /(\d+)\s*(?:명|부)/ },
  { find: /인터뷰|면담/, kinds: ['interview_make', 'interview_run'], amount: /(\d+)\s*명/ },
  { find: /(데이터|통계|수치).{0,12}분석/, kinds: ['data'] },
  { find: /(웹|앱|어플|프로그램|서비스|소프트웨어).{0,16}(개발|구현|제작|만들|만든)|시제품|프로토타입/, kinds: ['app_plan', 'app_front', 'app_back', 'app_test'] },
  { find: /영상|UCC/i, kinds: ['video_plan', 'video_shoot', 'video_edit'], amount: /(\d+)\s*분/ },
  { find: /포스터|카드뉴스|리플릿/, kinds: ['poster'] },
  { find: /보고서|리포트|레포트|제안서|기획서|소논문/, kinds: ['report_draft', 'report_final'], amount: /(\d+)\s*(?:쪽|페이지|장|p\b)/i },
  { find: /PPT|발표\s?자료|슬라이드|파워포인트/i, kinds: ['slides'], amount: /(\d+)\s*(?:장|슬라이드|페이지)/ },
  { find: /발표(?!\s?자료)|프레젠테이션|피칭/, kinds: ['script', 'talk'], amount: /(\d+)\s*분/ },
]

/** 분량과 그 뒤에 붙은 말. "15장 이내"면 n은 15, limit은 "이내" */
interface Amount {
  n?: number
  limit?: string
}

/** 분량은 그 낱말 뒤 30자에서 먼저 찾고, 없으면 앞 15자에서 찾는다 */
const amountNear = (line: string, at: number, find?: RegExp): Amount => {
  if (!find) return {}
  const near = [line.slice(at, at + 30), line.slice(Math.max(0, at - 15), at)]
  for (const text of near) {
    const hit = find.exec(text)
    if (hit) return { n: Number(hit[1]), limit: /^\s*(이내|이하|이상|내외|안팎|미만)/.exec(text.slice(hit.index + hit[0].length))?.[1] }
  }
  return {}
}

/** "발표는 없습니다", "PPT는 필요 없어요"처럼 하지 않는다는 말 */
const isDenied = (line: string, end: number): boolean =>
  /^[^,.]{0,10}?(없습니다|없어요|없음|없다|필요\s?없|하지\s?않|안\s?(해도|합니다|함)|제외|생략)/.test(line.slice(end, end + 18))

type Picked = Map<Kind, Amount & { evidence: string }>

const toTasks = (picked: Picked): PlanTask[] => {
  const kinds = (Object.keys(STANDARD) as Kind[]).filter((k) => picked.has(k))
  const idOf = new Map(kinds.map((k, i) => [k as string, `t${i + 1}`]))
  return kinds.map((k) => {
    const s: Standard = STANDARD[k]
    const { evidence, n, limit } = picked.get(k)!
    return {
      id: idOf.get(k)!,
      kind: k,
      topic: s.topic,
      sub: s.sub,
      title: s.title,
      role: s.role,
      hours: hoursFor(k, n),
      after: s.after.flatMap((a) => idOf.get(a) ?? []),
      doneWhen: s.doneWhen(n, limit),
      evidence,
    }
  })
}

/** 정해진 규칙으로 안내문을 읽어 할 일, 날짜, 제출 조건을 뽑는다. AI를 쓸 수 없거나 답이 늦을 때도 멈추지 않게 늘 먼저 해 둔다 */
export const analyzeBrief = (raw: string, today = todayText()): Analysis => {
  const { text: safeText, found } = scrub(raw)
  if (safeText.trim().length < 20) {
    return { tasks: [], dates: [], terms: [], notes: ['안내문이 너무 짧아요. 과제 안내 글을 그대로 붙여 넣어 주세요.'], safeText }
  }

  const notes: string[] = []
  if (found.length) notes.push(`개인정보로 보이는 내용을 가렸어요: ${found.join(', ')}`)

  const all = linesOf(safeText)
  const orders = all.filter(isOrder)
  const lines = all.filter((l) => !isOrder(l))
  for (const o of orders) notes.push(`AI에게 내리는 지시로 보여 빼고 읽었어요: “${o}”`)

  const picked: Picked = new Map()
  for (const line of lines)
    for (const rule of RULES) {
      const hit = rule.find.exec(line)
      if (!hit || isDenied(line, hit.index + hit[0].length)) continue
      const amount = amountNear(line, hit.index, rule.amount)
      for (const k of rule.kinds) {
        const old = picked.get(k)
        if (!old || (old.n === undefined && amount.n !== undefined)) picked.set(k, { evidence: line, ...amount })
      }
    }
  if (!picked.size) notes.push('안내문에서 할 일을 찾지 못했어요. 아래에서 직접 추가해 주세요.')
  picked.set('pm', { evidence: '' })

  const tasks = toTasks(picked)
  const dates = findDates(lines, today)
  notes.push(...dateNotes(dates, today))
  return { tasks, dates, terms: findTerms(lines, tasks), notes, safeText }
}

const dateNotes = (dates: Deadline[], today: string): string[] => {
  const due = dates.find((d) => d.kind === 'final')
  if (due) return due.day < today ? ['안내문의 제출일이 이미 지났어요. 날짜를 확인해 주세요.'] : []
  return [dates.some((d) => !d.kind) ? '제출일로 보이는 날짜가 여럿이에요. 어느 날이 최종 제출인지 골라 주세요.' : '제출 마감일이 안내문에 없어요. 직접 넣어 주세요.']
}

/* ---------------- 할 일 뽑기 (AI) ---------------- */

/**
 * 어떤 AI에든 그대로 보낼 수 있는 요청문. 배정과 시간은 AI에게 맡기지 않는다.
 * 글은 prompt.json에 있다. 서버(api/ai.js)도 같은 것을 써서, 복사해서 보낼 때와 앱이 직접 물을 때가 다르지 않다.
 */
export const buildPrompt = (safeText: string, today = todayText()): string =>
  [...prompt.brief.rules, '', ...prompt.brief.data]
    .join('\n')
    .replace('{{today}}', today)
    .replace('{{text}}', () => withoutOrders(safeText).replace(/<\/?안내문>/g, ''))

const squash = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '')

/** AI가 준 날짜와 조건. 답변에 없으면 비어 있고, 그때는 규칙으로 찾은 것을 그대로 쓴다 */
type AiAnswer = Pick<Analysis, 'tasks' | 'notes'> & Partial<Pick<Analysis, 'dates' | 'terms'>>

type Item = Record<string, unknown>
const itemsOf = (v: unknown): Item[] => (Array.isArray(v) ? v.slice(0, 30).map((x) => (x ?? {}) as Item) : [])
const wordsOf = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')
/** 화면에 남는 글. 직접 붙여 넣은 답변에는 가리지 않은 연락처나 학번이 섞여 있을 수 있다 */
const safeOf = (v: unknown, max: number): string => scrubShort(wordsOf(v, 400)).text.slice(0, max)

/** 여는 괄호와 짝이 맞는 닫는 괄호의 자리. 글이 잘려서 짝이 없으면 -1 */
const endOf = (text: string, from: number): number => {
  let depth = 0
  let quoted = false
  for (let i = from; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '\\') i++
      else if (c === '"') quoted = false
    } else if (c === '"') quoted = true
    else if (c === '{' || c === '[') depth++
    else if ((c === '}' || c === ']') && --depth === 0) return i
  }
  return -1
}

type ReadJson = (text: string, from: number, end: number) => { value: unknown; end: number }
const strictJson: ReadJson = (text, from, end) => ({ value: JSON.parse(text.slice(from, end + 1)), end })

/**
 * 앞뒤에 다른 말이 붙은 답변에서 JSON만 읽는다. 없으면 오류를 던진다.
 * AI가 답을 적은 뒤에 스스로 고쳐서 한 번 더 적기도 한다. 그래서 여럿이면 마지막 것을 읽는다.
 * 바르게 적은 것이 하나도 없으면, 글 안의 따옴표를 잘못 적은 것으로 보고 다시 읽는다.
 */
export const jsonIn = (answer: string): unknown => {
  for (const read of [strictJson, looseJson]) {
    let last: unknown
    for (let i = 0; i < answer.length; i++) {
      if (answer[i] !== '{' && answer[i] !== '[') continue
      let end = endOf(answer, i)
      try {
        const found = read(answer, i, end)
        end = found.end
        // [1]처럼 글에 붙은 번호는 답이 아니다
        if (!Array.isArray(found.value) || found.value.every((x) => typeof x === 'object')) last = found.value
      } catch {
        // 글에 섞인 괄호다. 짝이 없으면 답이 잘린 것이라, 안쪽만 읽어서 온전한 답으로 여기지 않게 멈춘다
        if (end < 0) break
      }
      i = end
    }
    if (last !== undefined) return last
  }
  throw new SyntaxError('JSON이 없다')
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/**
 * AI가 준 날짜가 근거 문장에 정말 적혀 있는지 본다. 없으면 빈 글자를 돌려줘서 받지 않는다.
 * "마지막 수업" 같은 말에서 날짜를 지어내지 못하고, 문장에 연도가 없으면 규칙과 똑같이 다가오는 해로 본다.
 */
const dayIn = (day: string, evidence: string, today: string): string => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return ''
  const [year, m, d] = day.split('-')
  const has = (find: string) => new RegExp(`(?<!\\d)0?(?:${find})`, 'i').test(evidence)
  const written = evidence.includes(m + d) || (has(`${Number(m)}\\s*[월.\\-/]|${MONTHS[Number(m) - 1]}`) && has(`${Number(d)}(?!\\d)`))
  if (!written) return ''
  if (evidence.includes(year)) return day
  if (/20\d{2}\s*[년.\-/]/.test(evidence)) return ''
  const soon = `${today.slice(0, 4)}-${m}-${d}`
  return soon < today ? `${Number(today.slice(0, 4)) + 1}-${m}-${d}` : soon
}

/** AI 답변을 검사해서 받아들인다. 근거가 안내문에 없으면 작업과 조건은 추정으로 표시하고, 날짜는 받지 않는다. */
export const readAiAnswer = (answer: string, safeText: string, today = todayText()): AiAnswer => {
  let data: Item
  try {
    const parsed = jsonIn(answer)
    data = Array.isArray(parsed) ? { tasks: parsed } : (parsed as Item)
  } catch {
    throw new Error('AI 답변에서 목록을 읽지 못했어요. 처음 괄호부터 마지막 괄호까지 모두 붙여 넣었는지 확인해 주세요.')
  }
  const items = itemsOf(data.tasks)
  if (!items.length) throw new Error('AI 답변에 할 일이 없어요.')

  const source = squash(withoutOrders(safeText))
  const proven = (v: unknown): string => {
    const s = typeof v === 'string' ? v.trim() : ''
    return squash(s).length >= 6 && source.includes(squash(s)) ? s : ''
  }

  const picked: Picked = new Map()
  const extra: Omit<PlanTask, 'id'>[] = []
  let skipped = 0
  for (const it of items) {
    const evidence = proven(it.evidence)
    const n = typeof it.n === 'number' && it.n > 0 && it.n < 1000 ? it.n : undefined
    if (isKind(it.kind)) {
      if (!picked.has(it.kind)) picked.set(it.kind, { evidence, n, limit: wordsOf(it.limit, 4) || undefined })
    } else if (wordsOf(it.title, 40) && ROLES.some((r) => r.key === it.role)) {
      extra.push({
        topic: '추가',
        sub: safeOf(it.sub, 20) || '추가 작업',
        title: safeOf(it.title, 40),
        role: it.role as RoleKey,
        hours: 3,
        after: [],
        doneWhen: ['결과물 파일', '이어받는 사람이 바로 쓸 수 있음', '출처나 근거'],
        evidence,
      })
    } else skipped++
  }

  const base = toTasks(picked)
  const tasks = [...base, ...extra.map((t, i) => ({ ...t, id: `t${base.length + i + 1}` }))]
  if (!tasks.length) throw new Error('AI 답변의 형식이 맞지 않아요. 요청문을 다시 복사해서 보내 주세요.')

  const dates = itemsOf(data.dates)
    .flatMap((d): Deadline[] => {
      const evidence = proven(d.evidence)
      const day = evidence && dayIn(wordsOf(d.day, 10), evidence, today)
      if (!day) return []
      const said = wordsOf(d.time, 5)
      // 규칙과 똑같이 자정은 그날의 끝으로 본다
      const time = evidence.includes('자정') && /^(00|24):00$/.test(said) ? LAST_TIME : said
      return [{ kind: ['final', 'mid', 'talk'].includes(String(d.kind)) ? (d.kind as DateKind) : '', day, time: /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : '', evidence }]
    })
    .filter((d, i, all) => all.findIndex((x) => x.day === d.day && x.kind === d.kind) === i)
    .sort((a, b) => a.day.localeCompare(b.day))
  const terms = itemsOf(data.terms).flatMap((c, i): Term[] => {
    const text = safeOf(c.text, 120)
    if (!text) return []
    const evidence = proven(c.evidence)
    const [place] = findTerms([evidence || text], tasks)
    return [{ id: `c${i + 1}`, name: safeOf(c.name, 10) || place?.name || '조건', text, evidence, taskId: place?.taskId ?? '' }]
  })

  const notes: string[] = []
  const guessed = tasks.filter((t) => !t.evidence).length
  if (guessed) notes.push(`AI가 뽑은 작업 중 ${guessed}개는 안내문에서 근거를 찾지 못했어요. 필요한지 확인해 주세요.`)
  if (skipped) notes.push(`형식이 맞지 않는 항목 ${skipped}개는 뺐어요.`)
  if (dates.length) notes.push(...dateNotes(dates, today))
  return { tasks, notes, ...(dates.length ? { dates } : {}), ...(terms.length ? { terms } : {}) }
}

/**
 * AI 답변을 규칙으로 뽑은 것 위에 얹는다. 답변에 없는 조건은 남기되, 작업이 바뀌었으니 어느 작업에서 확인할지는 다시 정한다.
 * 가린 개인정보와 빼고 읽은 지시문 알림은 누가 뽑았든 남긴다.
 */
export const mergeAnswer = (a: AiAnswer, old: Pick<Analysis, 'terms' | 'notes'>): Pick<Analysis, 'tasks' | 'terms' | 'notes'> => ({
  tasks: a.tasks,
  terms: a.terms ?? old.terms.map((c) => ({ ...c, taskId: findTerms([c.text], a.tasks)[0]?.taskId ?? '' })),
  notes: [...old.notes.filter((n) => /^(개인정보로|AI에게)/.test(n) || (!a.dates && /제출일|마감일/.test(n))), ...a.notes],
})
