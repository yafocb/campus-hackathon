import { withoutOrders } from '../core/brief'
import { readLooks, type Look } from '../core/check'
import prompt from '../core/prompt.json'
import { scrub, scrubShort } from '../core/safety'

/**
 * 서버의 AI 함수(api/ai.js)에 묻는다. AI가 연결되지 않은 곳에서는 아무것도 보내지 않는다.
 * 보내기 바로 전에 개인정보를 가린다. 누가 부르든 가리지 않은 글이 나가지 않게 하려는 것이다.
 */
const PATH = '/api/ai'
const { limits } = prompt

/** 서버가 45초에 멈추고 까닭을 알려 주니, 그보다 조금 더 기다린다 */
const WAIT = 50_000

/** 서버가 알려 준 까닭을 쓰는 사람의 말로 옮긴다. 열쇠, 크레딧, 횟수 문제는 여기서 할 수 있는 일이 없어서 똑같이 말한다 */
const NOT_NOW = '지금은 AI를 쓸 수 없어요.'
const WHY = new Map([
  ['not-ready', NOT_NOW],
  ['no-credit', NOT_NOW],
  ['too-many', NOT_NOW],
  ['too-slow', 'AI의 답이 너무 오래 걸려요.'],
  ['too-long', '글이 길어서 AI에게 보내지 못했어요.'],
])

let ready: Promise<boolean> | undefined

/** AI를 쓸 수 있는지. 서버에 한 번만 묻고, 파일로 연 시연판이나 서버가 없는 곳에서는 false */
export const aiReady = (): Promise<boolean> => (ready ??= askReady())

const askReady = async (): Promise<boolean> => {
  if (!/^https?:$/.test(globalThis.location?.protocol ?? '')) return false
  try {
    const res = await fetch(PATH, { signal: AbortSignal.timeout(5000) })
    return res.ok && ((await res.json()) as { ready?: unknown }).ready === true
  } catch {
    return false
  }
}

const ask = async (body: object): Promise<string> => {
  let data: { ok?: unknown; answer?: unknown; reason?: unknown }
  try {
    const res = await fetch(PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(WAIT),
    })
    data = (await res.json()) ?? {}
  } catch (e) {
    throw new Error((e as Error).name === 'TimeoutError' ? WHY.get('too-slow') : 'AI에 연결하지 못했어요.')
  }
  if (data.ok === true && typeof data.answer === 'string') return data.answer
  // 다시 물어도 똑같이 안 되는 일이다. 이번 방문 동안은 AI가 없는 것처럼 두어 헛되이 기다리지 않게 한다
  if (data.reason === 'not-ready' || data.reason === 'no-credit') ready = Promise.resolve(false)
  throw new Error(WHY.get(String(data.reason)) ?? 'AI가 답하지 못했어요.')
}

/** AI가 답하기는 했지만 쓸 수 없는 답일 때 */
export class Unreadable extends Error {}

/**
 * 정해진 일을 묻고, read로 답을 검사해서 쓸 모양으로 바꾼다. read가 오류를 던지면 한 번만 더 묻는다.
 * 사람 이름은 부르는 쪽에서 가리고 넘긴다. 연락처와 번호는 여기서 한 번 더 가린다.
 */
export const askFor = async <T>(kind: 'why' | 'split' | 'questions' | 'chat', given: Record<string, string>, read: (answer: string) => T): Promise<T> => {
  const body = { kind, ...Object.fromEntries(Object.entries(given).map(([name, text]) => [name, scrubShort(text).text])) }
  for (let left = 2; left; left--) {
    const answer = await ask(body)
    try {
      return read(answer)
    } catch {
      // 한 번 더 묻거나, 아래에서 읽지 못했다고 알린다
    }
  }
  throw new Unreadable('AI의 답을 읽지 못했어요. 다시 물어봐 주세요.')
}

/** 안내문에서 할 일을 뽑아 달라고 한다. 돌려받은 글은 readAiAnswer()로 검사해서 쓴다 */
export const askBrief = async (text: string): Promise<string> => {
  const safe = withoutOrders(scrub(text).text)
  if (safe.length > limits.brief) throw new Error(`안내문이 ${limits.brief.toLocaleString()}자를 넘어서 AI에게 보내지 못했어요.`)
  return ask({ kind: 'brief', text: safe })
}

export interface Material {
  /** 작업 이름과 확인할 조건 */
  title: string
  conditions: string[]
  memo?: string
  link?: string
  /** 파일의 이름과 글, 프로그램으로 정확히 센 것(쪽수, 글자 수). 긴 글은 앞부분만 보낸다 */
  file?: { name: string; text: string; facts?: string[] }
}

/** 결과물이 조건을 채웠는지 먼저 살펴봐 달라고 한다. 조건과 같은 순서로 돌려주고, 답을 읽지 못한 조건은 비워 둔다 */
export const askCheck = async ({ title, conditions, memo, link, file }: Material): Promise<(Look | undefined)[]> => {
  const safe = (text = '', max = limits.line) => scrub(text).text.slice(0, max)
  const lines = conditions.slice(0, limits.conditions).map((c) => safe(c))
  const answer = await ask({
    kind: 'check',
    title: safe(title),
    conditions: lines,
    memo: safe(memo, limits.memo),
    link: safe(link),
    ...(file && { file: { name: safe(file.name), text: safe(file.text, limits.file), facts: safe(file.facts?.join(', ')), cut: file.text.length > limits.file } }),
  })
  return readLooks(answer, lines.length)
}
