import prompt from '../src/core/prompt.json' with { type: 'json' }

/**
 * AI에게 묻는 서버 함수 (Vercel). 열쇠를 브라우저에 두지 않으려고 서버를 거친다.
 *   GET   → { ready }        지금 AI를 쓸 수 있는지
 *   POST  → { ok, answer }   안내문에서 할 일 뽑기(brief), 결과물 먼저 살펴보기(check)
 * 아무나 AI를 공짜로 쓰는 통로가 되지 않게, 정해진 두 가지 일만 하고 요청문은 여기서 직접 만든다.
 */
export const config = { maxDuration: 60 }

/** 모델을 바꾸려면 여기를 고치거나 환경 변수 AI_MODEL을 넣는다 */
const DEFAULT_MODEL = 'anthropic/claude-haiku-5.5'
const GATEWAY = 'https://ai-gateway.vercel.sh/v1'

/** 이만큼 답이 없으면 멈춘다. maxDuration보다 짧아야 까닭을 알려 줄 수 있다 */
const WAIT = 45_000
/** 한 곳에서 10분에 물을 수 있는 횟수 */
const LIMIT = 20
const WINDOW = 10 * 60_000
/** 읽어 볼 것도 없이 큰 요청 */
const MAX_BODY = 100_000

const { limits } = prompt

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

/** 답하지 않는 까닭. 화면에 띄울 말은 src/ai/client.ts에서 정한다 */
class Refusal extends Error {
  constructor(status, reason) {
    super(reason)
    this.status = status
  }
}

/** 직접 넣은 열쇠, Vercel이 요청마다 붙여 주는 신분증(OIDC), 개발할 때 내려받은 신분증 순서로 찾는다. 기록하거나 돌려주지 않는다 */
const tokenOf = (request) =>
  process.env.AI_GATEWAY_API_KEY || request.headers.get('x-vercel-oidc-token') || process.env.VERCEL_OIDC_TOKEN || ''

/** 다른 사이트의 화면에서 보낸 요청인지 */
const fromElsewhere = (request) => {
  const origin = request.headers.get('origin')
  if (!origin) return false
  const here = [new URL(request.url).host, request.headers.get('host'), request.headers.get('x-forwarded-host')]
  return !URL.canParse(origin) || !here.includes(new URL(origin).host)
}

/* ---------------- 한 곳에서 너무 많이 묻지 못하게 ---------------- */

const calls = new Map()

const countCall = (request, now = Date.now()) => {
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim()
  const recent = (calls.get(ip) ?? []).filter((at) => now - at < WINDOW)
  if (recent.length >= LIMIT) throw new Refusal(429, 'too-many')
  calls.set(ip, [...recent, now])
  // 서버가 오래 켜져 있어도 기억이 불어나지 않게, 지난 것을 치운다
  if (calls.size > 1000) for (const [k, times] of calls) if (now - times.at(-1) >= WINDOW) calls.delete(k)
}

/* ---------------- 요청문 만들기 ---------------- */

/** 브라우저에서 가리고 보내지만, 다른 길로 들어온 글도 있을 수 있어서 여기서 한 번 더 가린다 */
const PRIVATE = [
  [/(?<!\d)\d{6}\s?-\s?[1-8]\d{6}(?!\d)/g, '[주민등록번호]'],
  [/(?<!\d)(?:\+?82[-.\s]?0?|0)(?:1[016789]|2|[3-6]\d|70)[-.\s)]?\s?\d{3,4}[-.\s]?\d{4}(?!\d)/g, '[전화번호]'],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[이메일]'],
]

/** 글을 가리고, 자료를 감싼 표시를 자료 안에서 닫지 못하게 한다 */
const clean = (text) =>
  PRIVATE.reduce((t, [find, to]) => t.replace(find, to), text).replace(/<\s*\/?\s*(?:안내문|작업|조건|결과물)\s*>/g, '')

/** 글이 아니면 400, 정한 길이를 넘으면 413 */
const textIn = (value, max) => {
  if (typeof value !== 'string') throw new Refusal(400, 'bad-input')
  if (value.length > max) throw new Refusal(413, 'too-long')
  return clean(value).trim()
}

/** 지시는 system에, 자료는 user에 따로 담는다. 자료에 섞인 지시를 따르지 않게 하려는 것이다 */
const messagesOf = ({ rules, data }, values) => {
  const fill = (lines) => lines.join('\n').replace(/\{\{(\w+)\}\}/g, (_, key) => values[key])
  return [{ role: 'system', content: fill(rules) }, { role: 'user', content: fill(data) }]
}

/** 서버의 시계는 한국 시간이 아니다 */
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date())

const JOBS = {
  brief: ({ text }) => {
    const brief = textIn(text, limits.brief)
    if (brief.length < 20) throw new Refusal(400, 'bad-input')
    return { max_tokens: 8_000, messages: messagesOf(prompt.brief, { today: today(), text: brief }) }
  },
  check: ({ title, conditions, memo = '', link = '', file }) => {
    if (!Array.isArray(conditions) || !conditions.length) throw new Refusal(400, 'bad-input')
    if (conditions.length > limits.conditions) throw new Refusal(413, 'too-long')
    const name = textIn(title, limits.line)
    const lines = conditions.map((c) => textIn(c, limits.line))
    const work = [
      ['메모: ', textIn(memo, limits.memo)],
      ['링크 주소: ', textIn(link, limits.line)],
      [`파일(${file ? textIn(file.name, limits.line) : ''}) 내용:\n`, file ? textIn(file.text, limits.file) : ''],
    ].filter(([, text]) => text)
    if (!name || lines.includes('') || !work.length) throw new Refusal(400, 'bad-input')
    return {
      max_tokens: 2_000,
      messages: messagesOf(prompt.check, {
        title: name,
        conditions: lines.map((c, i) => `${i + 1}. ${c}`).join('\n'),
        work: work.map(([label, text]) => label + text).join('\n'),
      }),
    }
  },
}

const readJob = async (request) => {
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw new Refusal(413, 'too-long')
  const text = await request.text()
  if (text.length > MAX_BODY) throw new Refusal(413, 'too-long')
  let body
  try {
    body = JSON.parse(text)
  } catch {
    throw new Refusal(400, 'bad-input')
  }
  if (!body || !Object.hasOwn(JOBS, body.kind)) throw new Refusal(400, 'bad-input')
  return JOBS[body.kind](body)
}

/* ---------------- AI에게 묻기 ---------------- */

/**
 * AI Gateway가 거절한 까닭. 쓰는 사람에게는 모두 "지금은 쓸 수 없어요"로 보이지만, 팀은 코드를 보고 무엇을 고칠지 안다.
 * not-ready 열쇠나 권한이 없음, no-credit 크레딧이 없거나 결제 수단을 등록하지 않음, too-many 한꺼번에 많이 물음
 */
const refusalOf = (status, type) => {
  if (status === 402 || type === 'customer_verification_required') return new Refusal(503, 'no-credit')
  if (status === 401 || status === 403) return new Refusal(503, 'not-ready')
  if (status === 429) return new Refusal(429, 'too-many')
  return new Refusal(502, 'failed')
}

const askAi = async (token, job) => {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), WAIT)
  let status = 0
  let data
  try {
    const res = await fetch(`${process.env.AI_BASE_URL || GATEWAY}/chat/completions`, {
      method: 'POST',
      signal: stop.signal,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: process.env.AI_MODEL || DEFAULT_MODEL, stream: false, ...job }),
    })
    status = res.status
    data = await res.json()
  } catch {
    if (stop.signal.aborted) throw new Refusal(504, 'too-slow')
    // 연결이 끊겼거나 답이 JSON이 아니다. 아래에서 상태만 보고 까닭을 가린다
  } finally {
    clearTimeout(timer)
  }
  const answer = data?.choices?.[0]?.message?.content
  if (status === 200 && typeof answer === 'string' && answer.trim()) return answer
  // 배포한 팀이 Vercel 기록에서 까닭을 찾을 수 있게 남긴다. 열쇠와 보낸 글은 적지 않는다
  const type = String(data?.error?.type ?? '').slice(0, 60)
  console.warn(`AI Gateway가 답하지 못했어요: ${status || '연결 실패'} ${type}`)
  throw refusalOf(status, type)
}

export default {
  async fetch(request) {
    const token = tokenOf(request)
    if (request.method === 'GET') return json(200, { ready: !!token })
    try {
      if (request.method !== 'POST') throw new Refusal(405, 'bad-input')
      if (fromElsewhere(request)) throw new Refusal(403, 'other-site')
      if (!token) throw new Refusal(503, 'not-ready')
      const job = await readJob(request)
      countCall(request)
      return json(200, { ok: true, answer: await askAi(token, job) })
    } catch (e) {
      if (!(e instanceof Refusal)) throw e
      return json(e.status, { ok: false, reason: e.message })
    }
  },
}
