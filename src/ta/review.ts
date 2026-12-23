import type { Context, Item } from './contract'
import type { Snapshot } from './snapshot'
import { iyeyo, obj } from './josa'

/**
 * 사전 검수의 "연습 답"을 규칙으로 만든다.
 * 조건에서 숫자·단위·비교말을 모두 읽고, 초안에서 같은 단위에 같은 대상(숫자 앞의 말)이 있는 줄만 근거로 쓴다.
 * 대상이 안 보이면 확인 불가다. 숫자가 여럿이면 모두 보고, 모두 맞을 때만 충족, 하나라도 어긋나면 보완,
 * 나머지는 확인 불가로 무엇을 찾고 무엇이 없는지 말한다. 애매한 것을 맞다고 하지 않는다.
 */

const UNIT = '개|명|건|부|쪽|페이지|장|자|단어|분|시간|곳|회|가지|종|줄|컷|점'
/** 명 단위는 사람·응답·응답자·참여자를 같은 대상으로 본다 */
const PERSON = /사람|응답자|응답|참여자|참가자/

type Cmp = 'min' | 'max' | 'approx' | 'none'

export interface Num {
  num: number
  unit: string
  cmp: Cmp
  /** 화면에 쓰는 비교말 (이상·이내 등). cmp가 none이면 '' */
  word: string
  /** 숫자 앞의 대상 (화면용) */
  subject: string
  /** 같은 줄에서 찾을 대상 후보들 */
  nouns: string[]
}

const cmpOf = (w: string): Cmp => (/이상|최소/.test(w) ? 'min' : /안팎|내외/.test(w) ? 'approx' : 'max')

/** 조사·동사 꼬리를 떼어 낱말 뿌리를 남긴다 (발표합니다→발표, 수업에서→수업, 10분간→분) */
const stem = (w: string): string =>
  w
    .replace(/(합니다|합니까|했어요|했습니다|한다|해요|됩니다|됩니까|하기|하고|하며)$/, '')
    .replace(/(으로|에서|에게|부터|까지|이나|은|는|이|가|을|를|의|로|에|과|와|도|만|들|나|간)$/, '')

const LOC = /(에서|에게|에|께)$/

interface Noun {
  word: string
  at: number
  loc: boolean
}

const STOP = /^(국내외|비슷|마지막|방문|경험|있는|대상|경우|바탕|이상|이하|이내|미만|최소|최대|안팎|내외)$/

const nounsOf = (clause: string): Noun[] =>
  [...clause.matchAll(/[가-힣]{2,}/g)]
    .map((m) => ({ word: stem(m[0]), at: m.index ?? 0, loc: LOC.test(m[0]) }))
    .filter((n) => n.word.length >= 2 && !STOP.test(n.word))

/** 조건을 절(마디)로 나눈다. 쉼표와 "하고/하며/만들고" 같은 연결에서 끊는다 */
const clausesOf = (text: string): string[] =>
  text
    .split(/[,，、]\s*|(?<=[가-힣])하고\s*|(?<=[가-힣])하며\s*|(?<=[가-힣])들고\s*|(?<=[가-힣])만들고\s*/)
    .map((c) => c.trim())
    .filter(Boolean)

/** 조건에서 숫자 토큰을 모두 읽는다. 절마다 그 절의 대상 낱말을 함께 든다 */
export const parseNums = (text: string): Num[] => {
  const out: Num[] = []
  for (const clause of clausesOf(text)) {
    const nouns = nounsOf(clause)
    const re = new RegExp(`(최소|최대)?\\s*(\\d+)\\s*(${UNIT})\\s*(이상|이하|이내|미만|최소|최대|안팎|내외)?`, 'g')
    for (const m of clause.matchAll(re)) {
      const at = m.index ?? 0
      const cmpWord = m[4] || m[1] || ''
      // 숫자 앞의 대상을 먼저 찾고, 없으면 뒤의 대상(…간 발표합니다)을 쓴다. 장소말(…에서)은 건너뛴다
      const before = nouns.filter((n) => n.at < at && !n.loc).at(-1)
      const after = nouns.find((n) => n.at > at && !n.loc)
      const subject = (before ?? after ?? nouns[0])?.word ?? ''
      out.push({ num: +m[2], unit: m[3], cmp: cmpWord ? cmpOf(cmpWord) : 'none', word: cmpWord, subject, nouns: nouns.map((n) => n.word) })
    }
  }
  return out
}

/** 호환용: 첫 숫자 토큰 */
export const parseCondition = (text: string): Num | null => parseNums(text)[0] ?? null

/** 한 줄에서 주어진 단위의 수를 읽는다 (호환용) */
export const clearTotal = (text: string, unit: string): { total: number; quote: string } | null => {
  const m = new RegExp(`(\\d+)\\s*${unit}`).exec(text)
  return m ? { total: +m[1], quote: text.trim().slice(0, 120) } : null
}

/** 초안 글을 줄 단위 facts로. 빈 줄은 빼되, id는 글 칸의 실제 줄 번호(d7 = 7행)로 둔다 */
export const draftFacts = (draft: string): { id: string; text: string }[] =>
  draft
    .split(/\r?\n/)
    .map((raw, i) => ({ text: raw.trim(), line: i + 1 }))
    .filter((x) => x.text)
    .map((x) => ({ id: `d${x.line}`, text: x.text }))

/** 초안 fact id(d7, d7-2…)에서 실제 줄 번호를 읽는다 */
export const draftLine = (id: string): number => Number(/^d(\d+)/.exec(id)?.[1] ?? 0)

/**
 * 파일에서 온 구획 표시 줄([슬라이드 4]·[2쪽]·[시트 요약])을 사람이 읽는 자리 이름으로 바꾼다.
 * 그런 표시가 아니면 빈 글자. 근거 위치를 "초안 14행" 대신 "슬라이드 4"처럼 보여 주는 데 쓴다.
 */
export const sectionLabel = (line: string): string => {
  const t = line.trim()
  const slide = /^\[\s*슬라이드\s*(\d+)\s*\]$/.exec(t)
  if (slide) return `슬라이드 ${slide[1]}`
  const page = /^\[\s*(\d+)\s*쪽\s*\]$/.exec(t)
  if (page) return `${page[1]}쪽`
  const sheet = /^\[\s*시트\s*(.+?)\s*\]$/.exec(t)
  if (sheet) return `시트 ${sheet[1]}`
  return ''
}

/** 조건을 베껴 적었거나(비교말) 아직 할 일을 적은 줄(더 찾자 등)은 총수로 보지 않는다 */
const looksLikeCondition = (line: string) => /(이상|이하|이내|미만|최소|최대|더\s|추가로|예정|하자|찾자|넣자|만들자|해야|필요해|목표로)/.test(line)

/** 초안 한 줄의 대상 낱말들 */
const lineNouns = (line: string): string[] => (line.match(/[가-힣]{2,}/g) ?? []).map(stem).filter((w) => w.length >= 2)

/** 한 숫자 토큰의 근거 줄을 찾는다: 같은 단위 + 같은 대상(명이면 사람 계열)이 든 줄 */
const evidenceFor = (n: Num, facts: { id: string; text: string }[]): { id: string; total: number; line: string } | null => {
  for (const f of facts) {
    if (looksLikeCondition(f.text)) continue
    const m = new RegExp(`(\\d+)\\s*${n.unit}`).exec(f.text)
    if (!m) continue
    const dn = lineNouns(f.text)
    // 조건에 대상 낱말이 없으면(예: "10쪽 안팎") 단위만으로 맞춘다. 있으면 그 대상이 줄에도 있어야 한다
    const hasSubject = n.nouns.some(Boolean)
    const sameSubject = !hasSubject || n.nouns.some((w) => w && dn.some((d) => d.includes(w) || w.includes(d))) || (n.unit === '명' && PERSON.test(f.text))
    if (!sameSubject) continue
    return { id: f.id, total: +m[1], line: f.text.trim().slice(0, 120) }
  }
  return null
}

const clip = (s: string, k = 240) => (s.length > k ? s.slice(0, k - 1) + '…' : s)

/** 조건에 숫자 말고 다른 내용(출처·분석 등)이 더 있으면 알린다 */
const hasExtra = (text: string, nums: Num[]): boolean =>
  clausesOf(text).some((c) => !new RegExp(`\\d+\\s*(${UNIT})`).test(c) && nounsOf(c).length > 0) && nums.length > 0

type Judged = { kind: 'ok' | 'violated' | 'notfound'; n: Num; ev?: { id: string; total: number; line: string }; detail: string }

const judge = (n: Num, facts: { id: string; text: string }[]): Judged => {
  const ev = evidenceFor(n, facts)
  if (!ev) return { kind: 'notfound', n, detail: n.subject || n.unit }
  const { total } = ev
  const detail = iyeyo(total + n.unit)
  if (n.cmp === 'min') return { kind: total >= n.num ? 'ok' : 'violated', n, ev, detail }
  if (n.cmp === 'max') return { kind: (/미만/.test(n.word) ? total < n.num : total <= n.num) ? 'ok' : 'violated', n, ev, detail }
  // approx·none: 10%까지만 가깝다고 본다
  return { kind: Math.abs(total - n.num) <= Math.max(1, n.num * 0.1) ? 'ok' : 'violated', n, ev, detail }
}

export const reviewTargets = (snapshot: Snapshot, target: { kind: 'task'; taskId: string } | { kind: 'final' }): string[] => {
  if (target.kind === 'final') return snapshot.finalChecks
  return snapshot.tasks.find((t) => t.id === target.taskId)?.checks ?? []
}

export const reviewContext = (snapshot: Snapshot, target: { kind: 'task'; taskId: string } | { kind: 'final' }, draft: string): Context => ({
  mode: 'review',
  targets: reviewTargets(snapshot, target).map((text, i) => ({ id: `c${i + 1}`, text })),
  facts: draftFacts(draft),
})

const condWord = (n: Num) => (n.word ? `${n.num}${n.unit} ${n.word}` : `${n.num}${n.unit}`)

export const reviewItems = (ctx: Context): Item[] =>
  ctx.targets.map((t): Item => {
    const nums = parseNums(t.text)
    if (!nums.length)
      return { id: t.id, status: 'unknown', refs: [], message: clip(`숫자로 확인할 조건이 아니에요. 초안에서 ${obj(`'${t.text.slice(0, 40)}'`)} 직접 확인해 주세요.`) }

    const judged = nums.map((n) => judge(n, ctx.facts))
    const violated = judged.filter((j) => j.kind === 'violated')
    const found = judged.filter((j) => j.kind === 'ok')
    const missing = judged.filter((j) => j.kind === 'notfound')
    const refOf = (j: Judged) => ({ id: j.ev!.id, quote: j.ev!.line })

    // 하나라도 분명히 어긋나면 보완 필요
    if (violated.length) {
      const parts = violated.map((j) => {
        const n = j.n
        if (n.cmp === 'min') return `${j.detail} · ${condWord(n)} 조건에 ${n.num - j.ev!.total}${n.unit} 모자라요`
        if (n.cmp === 'max') return `${j.detail} · ${condWord(n)} 조건을 ${j.ev!.total - n.num}${n.unit} 넘어요`
        const lo = Math.round(n.num * 0.9), hi = Math.round(n.num * 1.1)
        return `${j.detail} · ${n.num}${n.unit} 안팎(${lo}~${hi}${n.unit})을 벗어났어요`
      })
      return { id: t.id, status: 'gap', refs: [...violated, ...found].slice(0, 3).map(refOf), message: clip(`초안은 ${parts.join(', ')}.`) }
    }

    // 다 찾았고 다 맞으면 충족 근거 있음
    if (!missing.length) {
      const extra = hasExtra(t.text, nums) ? ' 나머지 내용은 직접 확인해 주세요.' : ''
      return {
        id: t.id,
        status: 'supported',
        refs: found.slice(0, 3).map(refOf),
        message: clip(`초안은 ${found.map((j) => j.detail).join(', ')}. ${nums.map(condWord).join(', ')} 조건을 채웠어요.${extra}`),
      }
    }

    // 일부만 찾음: 확인 불가 (근거 없이, 무엇을 찾고 무엇이 없는지)
    const foundTxt = found.length ? `${found.map((j) => `${j.n.subject ? j.n.subject + ' ' : ''}${j.ev!.total}${j.n.unit}`).join(', ')}는 확인했어요. 다만 ` : ''
    const missTxt = missing.map((j) => `${j.n.subject ? `'${j.n.subject}' ` : ''}${condWord(j.n)}`).join(', ')
    return { id: t.id, status: 'unknown', refs: [], message: clip(`${foundTxt}${missTxt} 조건은 초안에서 전체 수를 못 찾았어요. 그 줄을 넣고 다시 검수해 주세요.`) }
  })

/** facts id → 사람이 읽는 위치. 파일 구획 표시가 있으면 "슬라이드 4"·"2쪽", 아니면 "초안 7행" */
export const reviewLocations = (ctx: Context): Record<string, string> => {
  const loc: Record<string, string> = {}
  let section = ''
  for (const f of ctx.facts) {
    const s = sectionLabel(f.text)
    if (s) section = s
    loc[f.id] = section || `초안 ${draftLine(f.id)}행`
  }
  return loc
}
