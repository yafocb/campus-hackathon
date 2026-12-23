import prompt from '../src/core/prompt.json' with { type: 'json' }

/**
 * AI에게 묻는 서버 함수 (Vercel). 열쇠를 브라우저에 두지 않으려고 서버를 거친다.
 *   GET   → { ready, by }    지금 AI를 쓸 수 있는지, 누구에게 먼저 묻는지(baze, claude, gemini, gateway)
 *   POST  → { ok, answer }   안내문에서 할 일 뽑기(brief), 결과물 먼저 살펴보기(check), 배정한 까닭 설명하기(why),
 *                            큰 작업 나누기(split), 발표 예상 질문(questions), 토론에서 할 일 뽑기(chat)
 * 아무나 AI를 공짜로 쓰는 통로가 되지 않게, 정해진 여섯 가지 일만 하고 요청문은 여기서 직접 만든다.
 */
export const config = { maxDuration: 60 }

/**
 * AI에게 가는 길은 넷이고, 모두 OpenAI와 같은 모양으로 주고받는다. 열쇠가 있는 길만 위에서부터 차례로 묻는다.
 * 앞의 AI가 거절하거나 연결되지 않으면 다음 AI에게 묻는다.
 *   베이즈(BAZE)        BAZE_API_KEY. BAZE_HOST와 BAZE_MODEL로 주소와 모델을 정한다
 *   Claude              ANTHROPIC_API_KEY 또는 AI_API_KEY
 *   Gemini              GEMINI_API_KEY
 *   Vercel AI Gateway   따로 넣을 열쇠가 없다. 모델은 AI_MODEL로 바꾼다
 */
const CLAUDE = 'https://api.anthropic.com/v1/chat/completions'
const CLAUDE_MODEL = 'claude-haiku-5-5'
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
const GEMINI_MODEL = 'gemini-3.5-flash-lite'
const GATEWAY = 'https://ai-gateway.vercel.sh/v1'
const GATEWAY_MODEL = 'anthropic/claude-haiku-5.5'
/** 베이즈의 주소는 기관마다 다르다. aws와 ncp는 베이즈가 두 곳을 부르는 이름이다 */
const BAZE = { aws: 'https://factchat-cloud.mindlogic.ai', ncp: 'https://api.baze.co' }
/** 생각하면서 답하는 모델은 생각한 만큼도 답의 길이로 센다. 너무 짧게 잡으면 빈 답이 온다 */
const LEAST = 8_000

/** 여러 AI에게 묻는 시간을 모두 더해 이만큼 답이 없으면 멈춘다. maxDuration보다 짧아야 까닭을 알려 줄 수 있다 */
const WAIT = 45_000
/** 한 곳에서 10분에 물을 수 있는 횟수. 강의실에서는 여럿이 같은 와이파이를 쓰므로 넉넉하게 둔다 */
const LIMIT = 60
const WINDOW = 10 * 60_000
/** 읽어 볼 것도 없이 큰 요청 */
const MAX_BODY = 200_000

const { limits } = prompt

export const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

/** 답하지 않는 까닭. 화면에 띄울 말은 src/ai/client.ts에서 정한다. last면 다음 AI에게도 묻지 않는다 */
export class Refusal extends Error {
  constructor(status, reason, last = false) {
    super(reason)
    this.status = status
    this.last = last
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
 * 누구에게 어떤 열쇠로 물을지, 물을 차례대로. 열쇠가 하나도 없으면 빈 목록이다. 열쇠는 기록하거나 돌려주지 않는다.
 * AI Gateway의 열쇠는 직접 넣은 것, Vercel이 요청마다 붙여 주는 신분증(OIDC), 개발할 때 내려받은 신분증 순서로 찾는다.
 */
export const sourcesOf = (request) => {
  const { env } = process
  const given = (...names) => names.map((name) => env[name]?.trim()).find(Boolean)
  return [
    { by: 'baze', token: given('BAZE_API_KEY'), url: bazeUrl(env.BAZE_HOST), model: given('BAZE_MODEL') ?? CLAUDE_MODEL, least: LEAST },
    { by: 'claude', token: given('ANTHROPIC_API_KEY', 'AI_API_KEY'), url: CLAUDE, model: given('ANTHROPIC_MODEL') ?? CLAUDE_MODEL, least: LEAST },
    { by: 'gemini', token: given('GEMINI_API_KEY'), url: GEMINI, model: given('GEMINI_MODEL') ?? GEMINI_MODEL, least: LEAST },
    {
      by: 'gateway',
      token: given('AI_GATEWAY_API_KEY') ?? (request.headers.get('x-vercel-oidc-token') || given('VERCEL_OIDC_TOKEN')),
      url: `${env.AI_BASE_URL || GATEWAY}/chat/completions`,
      model: given('AI_MODEL') ?? GATEWAY_MODEL,
      least: 0,
    },
  ].filter((source) => source.token)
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
  PRIVATE.reduce((t, [find, to]) => t.replace(find, to), text)
    .replace(/<\s*\/?\s*(?:안내문|작업|조건|결과물|계산결과|질문|과제|발표내용|이미있는일|토론)\s*>/g, '')

/** 글이 아니면 400, 정한 길이를 넘으면 413 */
const textIn = (value, max) => {
  if (typeof value !== 'string') throw new Refusal(400, 'bad-input')
  if (value.length > max) throw new Refusal(413, 'too-long')
  return clean(value).trim()
}

/** 비어 있으면 안 되는 글 */
const needed = (value, max) => {
  const text = textIn(value, max)
  if (!text) throw new Refusal(400, 'bad-input')
  return text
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
    const inside = file ? textIn(file.text, limits.file) : ''
    const work = [
      ['메모: ', textIn(memo, limits.memo)],
      ['링크 주소: ', textIn(link, limits.line)],
      // AI는 쪽수나 글자 수를 세면 자주 틀려서, 브라우저가 파일에서 정확히 센 것을 함께 준다
      ['세어 둔 것: ', inside && textIn(file.facts ?? '', limits.line)],
      [`파일(${file ? textIn(file.name, limits.line) : ''}) 내용${file?.cut ? ' (길어서 앞부분만 넣음)' : ''}:\n`, inside],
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
  why: ({ question, facts }) => ({
    max_tokens: 2_000,
    messages: messagesOf(prompt.why, { question: needed(question, limits.line), facts: needed(facts, limits.facts) }),
  }),
  split: ({ task }) => ({ max_tokens: 2_000, messages: messagesOf(prompt.split, { task: needed(task, limits.memo) }) }),
  questions: ({ task, brief = '', talk }) => ({
    max_tokens: 4_000,
    messages: messagesOf(prompt.questions, { task: needed(task, limits.line), brief: textIn(brief, limits.brief), talk: needed(talk, limits.talk) }),
  }),
  chat: ({ known = '', lines }) => ({
    max_tokens: 4_000,
    messages: messagesOf(prompt.chat, { known: textIn(known, limits.facts), lines: needed(lines, limits.talk) }),
  }),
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

/** 거절하면서 보낸 말이 든 곳. Claude와 AI Gateway는 error, 베이즈는 detail에 담고, Gemini는 목록으로 감싸 보낸다 */
const troubleIn = (data) => (Array.isArray(data) ? data[0] : data) ?? {}

/**
 * AI가 거절한 까닭. 쓰는 사람에게는 모두 "지금은 쓸 수 없어요"로 보이지만, 팀은 코드를 보고 무엇을 고칠지 안다.
 * not-ready 열쇠나 권한이 없음, no-credit 크레딧이 없거나 결제 수단을 등록하지 않음, too-many 한꺼번에 많이 물음
 */
const refusalOf = (by, status, data) => {
  const { error } = troubleIn(data)
  const said = `${error?.type} ${error?.message}`
  if (status === 402 || /customer_verification_required|credit balance/i.test(said)) return new Refusal(503, 'no-credit')
  if (status === 401 || status === 403 || /api key not valid/i.test(said)) return new Refusal(503, 'not-ready')
  if (status === 429) return new Refusal(429, 'too-many')
  // 베이즈는 기관이 정한 규칙(개인정보, 금칙어)에 걸린 글을 400으로 돌려보낸다. 그런 글은 다른 AI에게도 보내지 않는다
  return new Refusal(502, 'failed', by === 'baze' && status === 400)
}

/** 기록에 남길 말. 베이즈가 IP를 막았으면 이 서버의 IP도 온다. 열쇠가 섞여 와도 남기지 않는다 */
const wordsOf = (data, token) => {
  const { error, detail } = troubleIn(data)
  const parts = [error?.type ?? error?.status, detail?.code, typeof detail === 'string' ? detail : detail?.message, detail?.data?.ip]
  return parts.filter((x) => typeof x === 'string' || typeof x === 'number').join(' ').replaceAll(token, '[열쇠]').slice(0, 160)
}

/** 답이 글 하나가 아니라 조각으로 나뉘어 오기도 한다 */
const answerIn = (data) => {
  const content = data?.choices?.[0]?.message?.content
  return Array.isArray(content) ? content.map((x) => x?.text ?? '').join('') : content
}

const askOne = async ({ by, url, token, model, least }, job, signal) => {
  let status = 0
  let data
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal,
      // 이름을 밝히지 않으면 막는 곳이 있다
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'mogak-teamplay' },
      body: JSON.stringify({ model, stream: false, ...job, max_tokens: Math.max(job.max_tokens, least) }),
    })
    status = res.status
    data = await res.json()
  } catch {
    if (signal.aborted) throw new Refusal(504, 'too-slow', true)
    // 연결이 끊겼거나 답이 JSON이 아니다. 아래에서 상태만 보고 까닭을 가린다
  }
  const answer = answerIn(data)
  if (status === 200 && typeof answer === 'string' && answer.trim()) return answer
  // 배포한 팀이 Vercel 기록에서 까닭을 찾을 수 있게 남긴다. 열쇠와 보낸 글은 적지 않는다
  const host = URL.canParse(url) ? new URL(url).host : '주소가 틀림'
  console.warn(`AI가 답하지 못했어요 (${by}, ${host}, ${model}): ${status || '연결 실패'} ${wordsOf(data, token)}`)
  throw refusalOf(by, status, data)
}

/** 차례대로 묻고 처음 온 답을 쓴다. 아무도 답하지 못하면 맨 처음 물은 AI의 까닭을 알린다 */
export const askAi = async (sources, job) => {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), WAIT)
  let why
  try {
    for (const source of sources) {
      try {
        return await askOne(source, job, stop.signal)
      } catch (e) {
        if (!(e instanceof Refusal)) throw e
        why ??= e
        if (e.last) break
      }
    }
  } finally {
    clearTimeout(timer)
  }
  throw why
}

export default {
  async fetch(request) {
    const sources = sourcesOf(request)
    if (request.method === 'GET') return json(200, sources.length ? { ready: true, by: sources[0].by } : { ready: false })
    try {
      if (request.method !== 'POST') throw new Refusal(405, 'bad-input')
      if (fromElsewhere(request)) throw new Refusal(403, 'other-site')
      if (!sources.length) throw new Refusal(503, 'not-ready')
      const job = await readJob(request)
      countCall(request)
      return json(200, { ok: true, answer: await askAi(sources, job) })
    } catch (e) {
      if (!(e instanceof Refusal)) throw e
      return json(e.status, { ok: false, reason: e.message })
    }
  },
}
