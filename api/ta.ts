import { z } from 'zod'
import { askAi, clean, fromElsewhere, json, Refusal, sourcesOf } from './ai.js'
import { system as BASE_SYSTEM, verify, type Context, type Item } from '../src/ta/contract.js'

/**
 * 조교 /api/ta. AI에게 사전 검수(review)와 질문(ask)을 묻는다.
 *   GET  → { ready }          BAZE든 Vercel AI Gateway든 열쇠가 있으면 true
 *   POST → 봉투(locations 제외) 또는 { ok:false, reason }
 * AI를 부르는 길(열쇠·주소·모델·오류 나누기)은 api/ai.js의 sourceOf·askAi를 그대로 쓴다.
 * 프로젝트 자료는 브라우저에만 있어 서버가 다시 만들 수 없다. 그래서 요청이 targets·facts를 직접 들고 온다.
 * 로그인이 없는 사이트라 서버 메모리로 횟수를 센다(서버가 새로 뜨면 0으로 돌아간다).
 */
export const config = { maxDuration: 60 }

/** AI에게 보낼 최대 길이. 게이트웨이가 이 값만큼 크레딧을 먼저 잡아 두니 크게 두지 않는다 */
const MAX_TOKENS = { review: 3_000, ask: 1_000 }
const MAX_BODY = 64 * 1024
/** 한 곳(IP)에서 1분에 20번(발표장에서 여럿이 주소 하나를 쓴다), 전체 하루 300번 */
const PER_IP = 20
const IP_WINDOW = 60_000
const PER_DAY = 300
const DAY = 86_400_000

const id80 = z.string().min(1).max(80)
const Entry = (max: number) => z.strictObject({ id: id80, text: z.string().min(1).max(max) })

/** 자료를 서버가 다시 만들 수 없어서, 요청이 targets·facts를 직접 담는다 */
const RequestSchema = z.strictObject({
  v: z.literal(1),
  requestId: z.string().uuid(),
  projectId: id80,
  revision: id80,
  mode: z.enum(['review', 'ask']),
  targets: z.array(Entry(300)).min(1).max(8),
  facts: z.array(Entry(500)).max(600),
  clipped: z.boolean().optional(),
})

/* ---------------- 지시문(system). 기본 지시에 출력 모양과 말투를 더한다 ---------------- */
const TA_SYSTEM = [
  BASE_SYSTEM,
  '출력은 {"items":[{"id","status","message","refs":[{"id","quote"}]}]} 꼴의 JSON 하나만 적는다. 다른 말은 쓰지 않는다.',
  '말투는 앱처럼 짧은 해요체다. message는 160자 안으로. quote는 facts의 글자를 고치지 않고 그대로 옮긴다.',
  'review: 조건의 모든 부분이 자료로 뒷받침될 때만 supported. 분명히 모자라거나 어긋나면 gap이고 무엇을 어떻게 고칠지 한 가지만. 나머지는 unknown이고 무엇을 더하면 확인할 수 있는지 적는다.',
  'review에서 조건이 여러 가지를 요구할 때, 모자란 것이 자료에 보이면 gap, 자료에 그 이야기가 없어 확인만 못 하면 unknown이다.',
  'ask: 정해진 것과 투표 중인 제안을 나눠 말한다. 자료에 없으면 unknown. 사람을 평가하지 않는다.',
  '투표 중인 제안은 질문이 그 항목을 물을 때만 말한다.',
  '묻지 않은 것은 덧붙이지 않는다. 질문에 답하는 데 필요한 말만 적는다.',
  '묻는 사람을 부르며 시작하지 않는다.',
  'refs에는 답에 쓴 근거만 남긴다. 답과 상관없는 인용은 넣지 않는다.',
  '쪽·장·글자 수는 "파일에서 센 것"으로 준 숫자가 있으면 그 숫자로만 판단한다. 직접 세지 않는다.',
  '사람은 자료에 적힌 대로 "팀원1님"처럼 늘 님을 붙여 부른다.',
].join('\n')

/** 자료가 잘려 왔을 때만 덧붙인다. 안 보이는 조건을 gap으로 단정하지 않게 한다 */
const CLIPPED_NOTE = '이번 자료는 길어서 앞부분만 왔다. 조건 내용이 자료에 안 보여도 잘린 뒷부분에 있을 수 있으니 gap으로 단정하지 말고 unknown으로 한다.'

/* ---------------- 횟수 세기 (서버 메모리; 서버가 새로 뜨면 0으로 돌아간다) ---------------- */
const ipHits = new Map<string, number[]>()
let dayCount = 0
let dayStart = Date.now()

const countTa = (request: Request, now = Date.now()): void => {
  if (now - dayStart >= DAY) {
    dayStart = now
    dayCount = 0
  }
  if (dayCount >= PER_DAY) throw new Refusal(429, 'too-many')
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim()
  const recent = (ipHits.get(ip) ?? []).filter((at) => now - at < IP_WINDOW)
  if (recent.length >= PER_IP) throw new Refusal(429, 'too-many')
  ipHits.set(ip, [...recent, now])
  dayCount++
  if (ipHits.size > 2000) for (const [k, times] of ipHits) if (now - times.at(-1)! >= IP_WINDOW) ipHits.delete(k)
}

/* ---------------- 요청 읽기 ---------------- */
const readRequest = async (request: Request): Promise<z.infer<typeof RequestSchema>> => {
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw new Refusal(413, 'too-long')
  const text = await request.text()
  if (text.length > MAX_BODY) throw new Refusal(413, 'too-long')
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw new Refusal(400, 'bad-input')
  }
  const parsed = RequestSchema.safeParse(body)
  if (!parsed.success) throw new Refusal(400, 'bad-input')
  return parsed.data
}

/** 240자가 넘는 message는 마지막 문장 끝에서 자른다. 없으면 240자로 자른다 */
const cutMsg = (m: string): string => {
  if (m.length <= 240) return m
  const head = m.slice(0, 240)
  const end = Math.max(...['.', '!', '?', '。', '…'].map((p) => head.lastIndexOf(p)))
  return end >= 40 ? head.slice(0, end + 1) : head
}

/**
 * verify에 넣기 전에 모양을 맞춘다: 근거는 앞의 3개, 인용은 앞의 120자(앞에서 자르면 원문 그대로), message는 문장 끝에서.
 * 한 항목이 조금 길거나 근거가 많다고 답 전체를 버리지 않기 위해서다.
 */
const clamp = (raw: unknown): unknown => {
  const items = (raw as { items?: unknown })?.items
  if (!Array.isArray(items)) return raw
  return {
    items: items.map((it) => {
      const x = it as { message?: unknown; refs?: unknown }
      const refs = Array.isArray(x.refs) ? x.refs.slice(0, 3).map((r) => ({ ...(r as object), quote: String((r as { quote?: unknown }).quote ?? '').slice(0, 120) })) : x.refs
      return { ...(x as object), message: typeof x.message === 'string' ? cutMsg(x.message) : x.message, refs }
    }),
  }
}

/* ---------------- 답 읽기: 첫 { 부터 마지막 } 까지를 JSON으로 보고, 모양을 맞춘 뒤 verify로 검사 ---------------- */
const itemsFrom = (answer: string, ctx: Context): Item[] => {
  const a = answer.indexOf('{')
  const b = answer.lastIndexOf('}')
  if (a < 0 || b <= a) throw new Refusal(502, 'failed')
  let raw: unknown
  try {
    raw = JSON.parse(answer.slice(a, b + 1))
  } catch {
    throw new Refusal(502, 'failed')
  }
  try {
    return verify(ctx, clamp(raw))
  } catch {
    throw new Refusal(502, 'failed')
  }
}

export default {
  async fetch(request: Request): Promise<Response> {
    // 여러 AI를 차례대로 쓴다(앞의 것이 막히면 다음 것). 열쇠가 하나도 없으면 빈 목록이다
    const sources = sourcesOf(request)
    if (request.method === 'GET') return json(200, { ready: sources.length > 0 })
    const started = Date.now()
    let code = 'ok'
    let reqId = '-'
    let kind = '-'
    try {
      if (request.method !== 'POST') throw new Refusal(405, 'bad-input')
      if (fromElsewhere(request)) throw new Refusal(403, 'other-site')
      if (!sources.length) throw new Refusal(503, 'not-ready')
      const { v, requestId, projectId, revision, mode, targets, facts, clipped } = await readRequest(request)
      reqId = requestId
      kind = mode
      countTa(request)
      // 브라우저에서 이미 가렸지만, 다른 길로 들어온 연락처도 있을 수 있어 여기서 한 번 더 가린다. 근거 확인도 가린 글로 한다
      const ctx: Context = {
        mode,
        targets: targets.map((t) => ({ id: t.id, text: clean(t.text) })),
        facts: facts.map((f) => ({ id: f.id, text: clean(f.text) })),
      }
      const job = {
        max_tokens: MAX_TOKENS[mode],
        messages: [
          { role: 'system', content: clipped ? `${TA_SYSTEM}\n${CLIPPED_NOTE}` : TA_SYSTEM },
          { role: 'user', content: JSON.stringify({ mode, targets: ctx.targets, facts: ctx.facts }) },
        ],
      }
      const items = itemsFrom(await askAi(sources, job), ctx)
      return json(200, { v, requestId, projectId, revision, mode, items })
    } catch (e) {
      if (!(e instanceof Refusal)) throw e
      code = e.message
      return json(e.status, { ok: false, reason: e.message })
    } finally {
      // 요청 번호·종류·걸린 시간·어디로·모델·오류 코드만 남긴다. 보낸 글·답·열쇠는 남기지 않는다
      console.log(`ta ${request.method} ${reqId} ${kind} ${Date.now() - started}ms ${sources[0]?.by ?? '-'} ${sources[0]?.model ?? '-'} ${code}`)
    }
  },
}
