import { isOrder, scrub } from '../core/safety'
import type { Envelope, Item, TaRequest } from './contract'
import { answer, reviewText } from './engine'
import { reviewContext, draftLine, sectionLabel } from './review'
import { askAiFacts, askLocations } from './ask'
import { nameMap, type NameMap } from './mask'
import type { Snapshot } from './snapshot'

/**
 * 조교 답을 가져온다. 키가 있으면 AI(/api/ta), 없거나 실패하면 규칙 답이다.
 * 오늘 할 일과 "대신 투표·제출·누가 안 함·오늘 뭐" 같은 질문은 늘 규칙으로 바로 답하고 AI에게 보내지 않는다.
 * 보내기 전에 팀원 이름은 팀원1처럼 가리고, 나머지 개인정보는 scrub, 지시로 보이는 줄(isOrder)은 뺀다.
 */

const PATH = '/api/ta'
const WAIT = 50_000

const NOT_NOW = '지금은 AI를 쓸 수 없어요.'
/** 서버가 알려 준 까닭을 쓰는 사람의 말로. src/ai/client.ts의 WHY와 같은 투 */
const WHY = new Map([
  ['not-ready', NOT_NOW],
  ['no-credit', NOT_NOW],
  ['too-many', NOT_NOW],
  ['too-slow', 'AI의 답이 너무 오래 걸려요.'],
  ['too-long', '글이 길어서 AI에게 보내지 못했어요.'],
  ['other-site', NOT_NOW],
  ['bad-input', 'AI에게 보내지 못했어요.'],
  ['failed', 'AI가 답하지 못했어요.'],
])
const whyOf = (reason: unknown) => WHY.get(String(reason)) ?? 'AI가 답하지 못했어요.'

let ready: Promise<boolean> | undefined
/** 창을 처음 열 때 한 번 묻는다. 파일로 연 시연판이나 서버가 없으면 false */
export const taReady = (): Promise<boolean> => (ready ??= askReady())
const askReady = async (): Promise<boolean> => {
  const loc = (globalThis as { location?: { protocol?: string } }).location
  if (!/^https?:$/.test(loc?.protocol ?? '')) return false
  try {
    const res = await fetch(PATH, { signal: AbortSignal.timeout(5000) })
    return res.ok && ((await res.json()) as { ready?: unknown }).ready === true
  } catch {
    return false
  }
}

/** AI 대신 규칙으로 바로 답할 질문 (거절·사람 평가·오늘류·다른 AI 기능 안내). ask.ts가 규칙으로 처리한다 */
export const ruleShortcut = (q: string): boolean =>
  /대신\s*(투표|찬성|반대|제출|확인|반려|넘기|승인)|(찬성|반대|투표)\s*(해\s*줘|해줘|좀)|제일\s*(안\s*했|못\s*했|많)|무임\s*승차|오늘.*(뭐|할\s*일|해야|우선)|뭐\s*(부터|해야|하지)|예상\s*질문|작업.*(나누|나눠|쪼개)|둘로\s*나누|토론.*(할\s*일|정리|뽑)|할\s*일\s*뽑/.test(q)

export interface TaAnswer {
  env: Envelope
  /** ai: AI가 읽고 답함, rule: 규칙으로 만든 답 */
  by: 'ai' | 'rule'
  /** AI가 답하지 못해 규칙으로 돌아갔을 때의 까닭 한 줄 */
  why?: string
  /** 답은 됐지만 알려 줄 것 (안내문 일부만 봤어요 등) */
  notice?: string
}

/** 보내기 전에 보여 줄 것: 가린 facts와 몇 번에 나눠 보내는지 */
export interface Preview {
  targets: { id: string; text: string }[]
  facts: { id: string; text: string }[]
  /** 조건이 많아 나눠 보낼 때의 횟수 (1이면 한 번) */
  batches: number
  /** 너무 길어 AI에게 보내지 못할 때 */
  over?: boolean
  /** 안내문을 일부만 보낼 때 */
  notice?: string
}

/* ---------------- 보낼 글 만들기 (긴 줄 나누기·길이 제한·이름 가리기) ---------------- */

const LINE_MAX = 500 // 한 줄 최대 글자 (서버와 같다)
const LINES_MAX = 600 // 보낼 수 있는 줄 수 (PDF는 줄이 짧고 많다)
const DRAFT_MAX = 12_000 // 초안 최대 글자
const ASK_MAX = 8_000 // 질문에 보내는 자료 최대 글자
const COND_MAX = 8 // 한 번에 보낼 조건 수

type Line = { id: string; text: string }

/** 500자가 넘는 줄은 문장 끝에서 나눈다. 조각 id는 d7, d7-2… (줄 번호는 그대로 둔다) */
const splitLine = ({ id, text }: Line): Line[] => {
  if (text.length <= LINE_MAX) return [{ id, text }]
  const parts: string[] = []
  let rest = text
  while (rest.length > LINE_MAX) {
    const head = rest.slice(0, LINE_MAX)
    const end = Math.max(...['. ', '! ', '? ', '。', '…', '.', '!', '?'].map((p) => head.lastIndexOf(p)))
    const cut = end >= LINE_MAX / 2 ? end + 1 : LINE_MAX
    parts.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut)
  }
  if (rest.trim()) parts.push(rest.trim())
  return parts.filter(Boolean).map((t, i) => ({ id: i === 0 ? id : `${id}-${i + 1}`, text: t }))
}

const baseId = (id: string) => id.replace(/-\d+$/, '')

/** 실제로 AI에게 보낼 가린 글. 원문(orig)은 되돌린 인용이 원문과 다를 때 대신 보여 줄 줄이다 */
interface Send {
  names: NameMap
  targets: Line[]
  facts: Line[]
  locations: Record<string, string>
  orig: Map<string, string>
  over?: boolean
  notice?: string
}

const buildSend = (snap: Snapshot, req: Extract<TaRequest, { mode: 'review' | 'ask' }>): Send => {
  const names = nameMap(snap.members)
  const clean = (s: string) => scrub(names.mask(s)).text

  if (req.mode === 'review') {
    const ctx = reviewContext(snap, req.target, reviewText(snap, req))
    const chars = ctx.facts.reduce((n, f) => n + f.text.length, 0)
    const over = chars > DRAFT_MAX || ctx.facts.length > LINES_MAX
    const split = ctx.facts.flatMap(splitLine)
    const byId = new Map(ctx.facts.map((f) => [f.id, f.text]))
    const orig = new Map(split.map((f) => [f.id, byId.get(baseId(f.id)) ?? f.text]))
    const targets = ctx.targets.map((t) => ({ id: t.id, text: clean(t.text) }))
    const facts = split.filter((f) => !isOrder(f.text)).map((f) => ({ id: f.id, text: clean(f.text) }))
    const locations: Record<string, string> = {}
    // 파일에서 온 구획 표시([슬라이드 4]·[2쪽])를 따라 위치를 "슬라이드 4"처럼, 없으면 "초안 N행"으로
    let section = ''
    for (const f of split) {
      const s = sectionLabel(f.text)
      if (s) section = s
      locations[f.id] = section || `초안 ${draftLine(f.id)}행`
    }
    // 파일에서 미리 센 것("슬라이드 12장")을 자료 한 줄씩 함께 보낸다
    for (const [i, text] of (req.fileFacts ?? []).entries()) {
      const id = `count:${i + 1}`
      const clean1 = clean(text)
      facts.push({ id, text: clean1 })
      locations[id] = '파일에서 센 것'
      orig.set(id, text)
    }
    return { names, targets, facts, locations, orig, over }
  }

  // ask: 자세한 자료를 만들고, 긴 줄을 나눈 뒤 8,000자에 맞춘다(안내문부터 덜어낸다)
  const raw = askAiFacts(snap)
  const split = raw.flatMap(splitLine)
  const byId = new Map(raw.map((f) => [f.id, f.text]))
  const orig = new Map(split.map((f) => [f.id, byId.get(baseId(f.id)) ?? f.text]))
  let kept = split
  let notice: string | undefined
  if (split.reduce((n, f) => n + f.text.length, 0) > ASK_MAX) {
    const core = split.filter((f) => !f.id.startsWith('brief:'))
    let used = core.reduce((n, f) => n + f.text.length, 0)
    const okBrief = new Set<string>()
    for (const b of split.filter((f) => f.id.startsWith('brief:'))) {
      if (used + b.text.length > ASK_MAX) {
        notice = '안내문은 일부만 봤어요.'
        break
      }
      okBrief.add(b.id)
      used += b.text.length
    }
    kept = split.filter((f) => !f.id.startsWith('brief:') || okBrief.has(f.id))
  }
  const loc = askLocations(snap)
  const targets = [{ id: 'q1', text: clean(req.question) }]
  const facts = kept.filter((f) => !isOrder(f.text)).map((f) => ({ id: f.id, text: clean(f.text) }))
  const locations: Record<string, string> = {}
  for (const f of kept) locations[f.id] = loc[f.id] ?? loc[baseId(f.id)] ?? ''
  return { names, targets, facts, locations, orig, notice }
}

const chunk = <T>(a: T[], n: number): T[][] => {
  const out: T[][] = []
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n))
  return out
}

/** 실제로 AI에게 보낼 가린 글 (화면의 "보낼 내용 보기"에 그대로 보여 준다) */
export const previewTa = (snap: Snapshot, req: TaRequest): Preview | null => {
  if (req.mode === 'today') return null
  const { targets, facts, over, notice } = buildSend(snap, req)
  return { targets, facts, over, notice, batches: Math.max(1, chunk(targets, COND_MAX).length) }
}

const ruleAnswer = (snap: Snapshot, req: TaRequest): TaAnswer => ({ env: answer(snap, req), by: 'rule' })

/** 받은 답의 팀원1을 원래 이름으로 되돌린다. 되돌린 인용이 원문에 그대로 없으면 원문 줄을 보여 준다 */
const restore = (items: Item[], send: Send): Item[] =>
  items.map((it) => ({
    ...it,
    message: send.names.unmask(it.message),
    refs: it.refs.map((r) => {
      const q = send.names.unmask(r.quote)
      const src = send.orig.get(r.id)
      return { ...r, quote: src ? (src.includes(q) ? q : src.slice(0, 120)) : q }
    }),
  }))

export const runTa = async (snap: Snapshot, req: TaRequest, signal: AbortSignal): Promise<TaAnswer> => {
  // 오늘 할 일은 늘 규칙이고 AI에게 보내지 않는다
  if (req.mode === 'today') return ruleAnswer(snap, req)
  if (!(await taReady())) return ruleAnswer(snap, req)
  if (req.mode === 'ask' && ruleShortcut(req.question)) return ruleAnswer(snap, req)

  const send = buildSend(snap, req)
  // 초안이 너무 길면 보내지 않고 규칙으로 보며, 필요한 부분만 남겨 달라고 한다
  if (send.over) return { ...ruleAnswer(snap, req), why: '초안이 너무 길어 AI에게 보내지 못했어요. 확인할 부분만 남겨 주세요.' }
  if (!send.targets.length) return ruleAnswer(snap, req)

  // 조건이 8개를 넘으면 8개씩 나눠 보내고 결과를 합친다
  const groups = chunk(send.targets, COND_MAX)
  // 멈춤 신호와 시간 제한을 AbortController 하나로 합친다 (AbortSignal.any는 옛 iOS 사파리에 없다)
  let timedOut = false
  try {
    const clipped = req.mode === 'review' && req.clipped === true
    const items: Item[] = []
    for (const targets of groups) {
      const body = { v: 1, requestId: req.requestId, projectId: req.projectId, revision: req.revision, mode: req.mode, targets, facts: send.facts, ...(clipped ? { clipped: true } : {}) }
      const ac = new AbortController()
      const onAbort = () => ac.abort()
      signal.addEventListener('abort', onAbort)
      const timer = setTimeout(() => {
        timedOut = true
        ac.abort()
      }, WAIT)
      let res: Response
      try {
        res = await fetch(PATH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ac.signal })
      } finally {
        clearTimeout(timer)
        signal.removeEventListener('abort', onAbort)
      }
      const data: { items?: unknown; reason?: unknown } = (await res.json()) ?? {}
      if (!(res.ok && Array.isArray(data.items))) {
        // 200이 아니거나 모양이 틀리다. 규칙 답으로 돌아가고 까닭을 한 줄 붙인다
        if (data.reason === 'not-ready' || data.reason === 'no-credit') ready = Promise.resolve(false)
        return { ...ruleAnswer(snap, req), why: whyOf(data.reason) }
      }
      items.push(...(data.items as Item[]))
    }
    const env: Envelope = {
      v: 1, requestId: req.requestId, projectId: req.projectId, revision: req.revision, mode: req.mode,
      items: restore(items, send), locations: send.locations, practice: false,
    }
    return { env, by: 'ai', notice: send.notice }
  } catch (e) {
    if (signal.aborted) throw e // 사용자가 멈췄다. 아무것도 보여 주지 않는다
    return { ...ruleAnswer(snap, req), why: timedOut ? whyOf('too-slow') : 'AI에 연결하지 못했어요.' }
  }
}
