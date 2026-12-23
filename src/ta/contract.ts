import { z } from 'zod'

/**
 * 조교 요청·응답의 공통 계약(JSON v1)과 서버가 쓰는 검증·시스템 지시.
 * 브라우저(연습 답)와 /api/ta(모의·실호출)가 같은 타입과 verify를 공유한다.
 * 이 파일은 화면(DOM)과 서버(Node) 어느 쪽에도 기대지 않는 순수 모듈이다.
 */

/** 세 가지 기능. review 사전 검수, today 오늘 할 일, ask 프로젝트 질문 */
export type TaMode = 'review' | 'today' | 'ask'

/** review는 supported/gap/unknown, today·ask는 answer/unknown만 쓴다 */
export type Status = 'supported' | 'gap' | 'unknown' | 'answer'

/** 근거 한 조각. id는 facts의 id, quote는 그 자료에서 그대로 따온 짧은 글 */
export interface Ref {
  id: string
  quote: string
}

export interface Item {
  id: string
  status: Status
  message: string
  refs: Ref[]
}

/** 모델(또는 규칙 엔진)에 주는 입력. 모든 id는 이 요청 범위 안에서만 뜻이 있다 */
export interface Context {
  mode: TaMode
  /** review는 조건, today는 정렬된 작업, ask는 질문 한 건 */
  targets: { id: string; text: string }[]
  /** 서버에서 읽은 허용 자료 또는 가린 초안 */
  facts: { id: string; text: string }[]
}

/* ---------------- 브라우저 → 서버 요청 ---------------- */

export interface BaseReq {
  v: 1
  requestId: string
  projectId: string
  revision: string
}
export type ReviewTarget = { kind: 'task'; taskId: string } | { kind: 'final' }
export type ReviewSource = { kind: 'draft'; text: string } | { kind: 'round'; index: number }
export type ReviewReq = BaseReq & {
  mode: 'review'
  target: ReviewTarget
  source: ReviewSource
  /** 파일에서 미리 센 것("슬라이드 12장" 등). AI는 쪽·장·글자 수를 이 값으로만 판단한다 */
  fileFacts?: string[]
  /** 파일이 길어 앞부분만 보냈으면 true. 안 보이는 조건은 gap이 아니라 unknown으로 */
  clipped?: boolean
}
export type TodayReq = BaseReq & { mode: 'today'; date: string }
export type AskReq = BaseReq & { mode: 'ask'; question: string }
export type TaRequest = ReviewReq | TodayReq | AskReq

/** 서버가 요청 식별자와 위치를 붙여 내려주는 봉투 */
export interface Envelope {
  v: 1
  requestId: string
  projectId: string
  revision: string
  mode: TaMode
  items: Item[]
  /** facts id → 사람이 읽는 위치 ("초안 3행", 작업 제목 등) */
  locations: Record<string, string>
  /** 연습 답(규칙으로 만든 답)이면 true. AI가 답한 것처럼 보이지 않게 화면에 표시한다 */
  practice?: boolean
  /** 실패했을 때 */
  error?: { code: string; retryable: boolean }
}

/* ---------------- 검증 ---------------- */

const Ref = z.strictObject({ id: z.string(), quote: z.string() })
const Output = z.strictObject({
  items: z.array(
    z.strictObject({
      id: z.string(),
      status: z.enum(['supported', 'gap', 'unknown', 'answer']),
      message: z.string(),
      refs: z.array(Ref),
    }),
  ),
})

const { $schema: _drop, ...schema } = z.toJSONSchema(Output) as Record<string, unknown>
/** 구조화 출력에 넘길 JSON 스키마 ($schema 키는 뺀다) */
export const outputSchema = schema

/** 확인 불가로 내려야 할 때 쓰는 문구 */
export const UNKNOWN_MSG = '확인 불가 · 해당 근거 자료를 추가해 주세요.'

/** verify가 느슨하게 읽는 모양. status는 아무 문자열이나 받아 뒤에서 모드에 맞춘다 */
const Loose = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      status: z.string(),
      message: z.string(),
      refs: z.array(z.object({ id: z.string(), quote: z.string() })).optional(),
    }),
  ),
})

/**
 * 자료 한 줄(fact)에서 인용을 찾는다. 그대로 있으면 120자까지 그대로 쓰고,
 * 그대로 없으면 쉼표·가운뎃점(·)·줄임표(…)로 끊어 각 조각이 순서대로 다 들어 있을 때만
 * 첫 조각부터 끝 조각까지의 원문 한 부분(120자 이내)을 돌려준다. 못 맞추면 null.
 */
const spanOf = (quote: string, fact: string): string | null => {
  const q = quote.trim()
  if (!q) return null
  if (fact.includes(q)) return q.slice(0, 120)
  const pieces = q.split(/[,·…]+/).map((p) => p.trim()).filter(Boolean)
  if (pieces.length < 2) return null
  let from = -1
  let to = -1
  let at = 0
  for (const p of pieces) {
    const i = fact.indexOf(p, at)
    if (i < 0) return null
    if (from < 0) from = i
    to = i + p.length
    at = to
  }
  const span = fact.slice(from, to)
  return span.length <= 120 ? span : null
}

/**
 * 모델이 만든 items를 요청 맥락과 맞춰 본다. 개수·id·순서가 어긋나면 전체를 던지고,
 * 한 항목이 모양·상태·근거가 틀리면 그 항목만 확인 불가로 낮춘다(나머지는 살린다).
 * 상태는 모드에 맞춰 느슨히 읽고(ask·today는 unknown이 아니면 answer), 인용은 자료에서 찾아 맞춘다.
 * onDown으로 낮춘 까닭의 짧은 코드를 알려 서버가 횟수만 기록할 수 있게 한다.
 */
export function verify(ctx: Context, raw: unknown, onDown?: (code: string) => void): Item[] {
  const { items } = Loose.parse(raw)
  const facts = new Map(ctx.facts.map((f) => [f.id, f.text]))
  if (items.length !== ctx.targets.length) throw new Error('COUNT')
  return items.map((x, i): Item => {
    const id = ctx.targets[i].id
    if (x.id !== id) throw new Error('ID')
    const down = (code: string): Item => {
      onDown?.(code)
      return { id, status: 'unknown', message: UNKNOWN_MSG, refs: [] }
    }
    const message = x.message.trim()
    if (!message || message.length > 240) return down('MSG')
    const refs = (x.refs ?? []).slice(0, 3)
    if (refs.some((r) => r.quote.length > 120)) return down('MSG')

    // 상태 맞추기: review는 세 가지만, ask·today는 unknown이 아니면 answer로 본다
    let status: Status
    if (ctx.mode === 'review') {
      if (x.status !== 'supported' && x.status !== 'gap' && x.status !== 'unknown') return down('STATUS')
      status = x.status
    } else {
      status = x.status === 'unknown' ? 'unknown' : 'answer'
    }

    // unknown은 근거를 버리고 안내 글만 남긴다
    if (status === 'unknown') return { id, status, message, refs: [] }

    // answer·supported·gap: 근거 인용을 자료에서 찾아 맞춘다. 못 맞춘 인용은 버린다
    const good: Ref[] = []
    for (const r of refs) {
      const fact = facts.get(r.id)
      if (fact === undefined) { onDown?.('REF'); continue }
      const span = spanOf(r.quote, fact)
      if (span === null) { onDown?.('QUOTE'); continue }
      good.push({ id: r.id, quote: span })
    }
    // 남은 근거가 하나도 없을 때만 확인 불가로 낮춘다
    if (!good.length) return down('NOREF')
    return { id, status, message, refs: good }
  })
}
