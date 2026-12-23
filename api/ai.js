import prompt from '../src/core/prompt.json' with { type: 'json' }

/**
 * AI에게 묻는 서버 함수 (Vercel). 열쇠를 브라우저에 두지 않으려고 서버를 거친다.
 *   GET   → { ready, by }    지금 AI를 쓸 수 있는지, 누구에게 묻는지(baze 또는 gateway)
 *   POST  → { ok, answer }   안내문에서 할 일 뽑기(brief), 결과물 먼저 살펴보기(check)
 * 아무나 AI를 공짜로 쓰는 통로가 되지 않게, 정해진 두 가지 일만 하고 요청문은 여기서 직접 만든다.
 */
export const config = { maxDuration: 60 }

/**
 * AI에게 가는 길은 둘이고, 둘 다 OpenAI와 같은 모양으로 주고받는다.
 *   베이즈(BAZE)        환경 변수 BAZE_API_KEY가 있으면 쓴다. BAZE_HOST와 BAZE_MODEL로 주소와 모델을 정한다
 *   Vercel AI Gateway   없으면 쓴다. 모델은 AI_MODEL로 바꾼다
 */
const GATEWAY = 'https://ai-gateway.vercel.sh/v1'
const GATEWAY_MODEL = 'anthropic/claude-haiku-5.5'
/** 베이즈의 주소는 기관마다 다르다. aws와 ncp는 베이즈가 두 곳을 부르는 이름이다 */
const BAZE = { aws: 'https://factchat-cloud.mindlogic.ai', ncp: 'https://api.baze.co' }
const BAZE_MODEL = 'claude-haiku-5-5'
/** 생각하면서 답하는 모델은 생각한 만큼도 답의 길이로 센다. 너무 짧게 잡으면 빈 답이 온다 */
const BAZE_LEAST = 8_000

/** 이만큼 답이 없으면 멈춘다. maxDuration보다 짧아야 까닭을 알려 줄 수 있다 */
const WAIT = 45_000
/** 한 곳에서 10분에 물을 수 있는 횟수 */
const LIMIT = 20
const WINDOW = 10 * 60_000
/** 읽어 볼 것도 없이 큰 요청 */
const MAX_BODY = 100_000

const { limits } = prompt

export const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

/** 답하지 않는 까닭. 화면에 띄울 말은 src/ai/client.ts에서 정한다 */
export class Refusal extends Error {
  constructor(status, reason) {
    super(reason)
    this.status = status
  }
}

/**
 * 도메인만 적었든 /v1/gateway까지 적었든 같은 곳을 가리키게 한다.
 * 끝의 빗금을 빼면 다른 주소로 넘겨지면서 보낸 글이 사라질 수 있다.
 */
const bazeUrl = (host) => {
  const given = host?.trim() || 'aws'
  const base = BAZE[given.toLowerCase()] ?? (/^https?:\/\//.test(given) ? given : `https://${given}`)
  return `${base.replace(/\/v1(\/.*)?$/, '').replace(/\/+$/, '')}/v1/gateway/chat/completions/`
}

/**
 * 누구에게 어떤 열쇠로 물을지. 열쇠가 하나도 없으면 null. 열쇠는 기록하거나 돌려주지 않는다.
 * AI Gateway의 열쇠는 직접 넣은 것, Vercel이 요청마다 붙여 주는 신분증(OIDC), 개발할 때 내려받은 신분증 순서로 찾는다.
 */
export const sourceOf = (request) => {
  const { env } = process
  const baze = env.BAZE_API_KEY?.trim()
  if (baze) return { by: 'baze', url: bazeUrl(env.BAZE_HOST), token: baze, model: env.BAZE_MODEL?.trim() || BAZE_MODEL, least: BAZE_LEAST }
  const token = env.AI_GATEWAY_API_KEY || request.headers.get('x-vercel-oidc-token') || env.VERCEL_OIDC_TOKEN
  return token ? { by: 'gateway', url: `${env.AI_BASE_URL || GATEWAY}/chat/completions`, token, model: env.AI_MODEL || GATEWAY_MODEL, least: 0 } : null
}

/** 다른 사이트의 화면에서 보낸 요청인지 */
export const fromElsewhere = (request) => {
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
export const clean = (text) =>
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
 * AI가 거절한 까닭. 쓰는 사람에게는 모두 "지금은 쓸 수 없어요"로 보이지만, 팀은 코드를 보고 무엇을 고칠지 안다.
 * not-ready 열쇠나 권한이 없음, no-credit 크레딧이 없거나 결제 수단을 등록하지 않음, too-many 한꺼번에 많이 물음
 */
const refusalOf = (status, type) => {
  if (status === 402 || type === 'customer_verification_required') return new Refusal(503, 'no-credit')
  if (status === 401 || status === 403) return new Refusal(503, 'not-ready')
  if (status === 429) return new Refusal(429, 'too-many')
  return new Refusal(502, 'failed')
}

/** 거절하면서 보낸 말. AI Gateway는 error, 베이즈는 detail에 담는다. 베이즈가 IP를 막았으면 이 서버의 IP도 온다. 열쇠가 섞여 와도 남기지 않는다 */
const wordsOf = (data, token) => {
  const { error, detail } = data ?? {}
  const parts = [error?.type, detail?.code, typeof detail === 'string' ? detail : detail?.message, detail?.data?.ip]
  return parts.filter((x) => typeof x === 'string' || typeof x === 'number').join(' ').replaceAll(token, '[열쇠]').slice(0, 160)
}

/** 답이 글 하나가 아니라 조각으로 나뉘어 오기도 한다 */
const answerIn = (data) => {
  const content = data?.choices?.[0]?.message?.content
  return Array.isArray(content) ? content.map((x) => x?.text ?? '').join('') : content
}

export const askAi = async ({ by, url, token, model, least }, job) => {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), WAIT)
  let status = 0
  let data
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: stop.signal,
      // 이름을 밝히지 않으면 막는 곳이 있다
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'mogak-teamplay' },
      body: JSON.stringify({ model, stream: false, ...job, max_tokens: Math.max(job.max_tokens, least) }),
    })
    status = res.status
    data = await res.json()
  } catch {
    if (stop.signal.aborted) throw new Refusal(504, 'too-slow')
    // 연결이 끊겼거나 답이 JSON이 아니다. 아래에서 상태만 보고 까닭을 가린다
  } finally {
    clearTimeout(timer)
  }
  const answer = answerIn(data)
  if (status === 200 && typeof answer === 'string' && answer.trim()) return answer
  // 배포한 팀이 Vercel 기록에서 까닭을 찾을 수 있게 남긴다. 열쇠와 보낸 글은 적지 않는다
  const host = URL.canParse(url) ? new URL(url).host : '주소가 틀림'
  console.warn(`AI가 답하지 못했어요 (${by}, ${host}, ${model}): ${status || '연결 실패'} ${wordsOf(data, token)}`)
  throw refusalOf(status, data?.error?.type)
}

export default {
  async fetch(request) {
    const source = sourceOf(request)
    if (request.method === 'GET') return json(200, source ? { ready: true, by: source.by } : { ready: false })
    try {
      if (request.method !== 'POST') throw new Refusal(405, 'bad-input')
      if (fromElsewhere(request)) throw new Refusal(403, 'other-site')
      if (!source) throw new Refusal(503, 'not-ready')
      const job = await readJob(request)
      countCall(request)
      return json(200, { ok: true, answer: await askAi(source, job) })
    } catch (e) {
      if (!(e instanceof Refusal)) throw e
      return json(e.status, { ok: false, reason: e.message })
    }
  },
}
