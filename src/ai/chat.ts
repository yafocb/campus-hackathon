import { dataIn, listOf, wordsOf } from './answer'
import { askFor } from './client'
import { JOSA, labelIn, literal, withNames } from './names'
import { proofIn } from '../core/proof'
import { scrub } from '../core/safety'
import { isKind, STANDARD } from '../core/standard'
import { ROLES } from '../state/roles'
import type { ChatMessage, Member, RoleKey } from '../state/types'

/** 토론에서 할 일과 정한 것 뽑기. 이름을 바꿔서 보내고, 근거가 대화에 없는 답은 버린다 */

/** 이름을 바꾸고 연락처를 가린 말 한 줄 */
export interface Line {
  who: string
  text: string
}

/** 새로 해야 할 일 후보 */
export interface Found {
  title: string
  role: RoleKey
  hours: number
  /** 근거가 된 말과 그 말을 한 사람 */
  quote: string
  who: string
  /** 화면에서 고른 것과 이미 넣은 것 */
  pick?: boolean
  added?: boolean
}

/** 팀이 정한 것 */
export interface Decided {
  text: string
  quote: string
  who: string
}

export interface ChatResult {
  tasks: Found[]
  decisions: Decided[]
  /** 작업으로 넣은 뒤 어디에 생겼는지 알리는 말 */
  note?: string
}

/** 최근 이만큼만, 한 마디는 이 길이까지만 본다 */
export const CHAT_LINES = 40
const LINE_MAX = 280
/** 짧은 말도 근거가 된다. 한 사람의 말 안에서만 찾으므로 엉뚱한 곳과 겹칠 일이 적다 */
const SHORT_QUOTE = 4
/** 비슷한 표준 작업을 고르지 못했을 때와, 전화나 예약처럼 금방 끝나는 일일 때 */
const HOURS = 2
const QUICK = 1

const label = (i: number) => `팀원 ${i + 1}`

/**
 * 대화를 보낼 모양으로 바꾼다. 말한 사람은 모두 "팀원 1"처럼 적고, 말 속에서 부른 이름도 바꾼다.
 * 짧은 별명은 흔한 낱말일 수 있어서("환", "하늘", "지원") @를 붙였거나, 님, 씨, 에게처럼 사람을 부르는 말이 뒤에 올 때만 바꾼다.
 */
export const linesOf = (chat: ChatMessage[], members: Pick<Member, 'id' | 'name'>[]): Line[] => {
  const names = members
    .map((m, i) => ({ name: m.name, to: label(i) }))
    .filter((x) => x.name)
    .sort((a, b) => b.name.length - a.name.length)
    .map(({ name, to }) => {
      const after = name.length < 3 ? '\\s?(?:님|씨)|에게|한테|[아야],|이(?:가|는|도|랑|한테|에게)' : `\\s?(?:님|씨)|${JOSA}|[아야]|[^가-힣\\w]|$`
      return { to, find: new RegExp(`(?<=@)${literal(name)}|(?<![가-힣\\w])${literal(name)}(?=${after})`, 'g') }
    })
  return chat.slice(-CHAT_LINES).map((m) => {
    const at = members.findIndex((x) => x.id === m.authorId)
    return { who: at < 0 ? '팀원' : label(at), text: scrub(names.reduce((s, n) => s.replace(n.find, n.to), m.text)).text.slice(0, LINE_MAX) }
  })
}

/** 옮겨 온 말에 나온 "팀원 2"를 별명으로 되돌린다. 사람이 한 말이라 다른 글자는 고치지 않는다 */
const nameBack = (members: Pick<Member, 'name'>[]) => (s: string) =>
  s.replace(labelIn(), (all, n: string) => members[Number(n) - 1]?.name ?? all)

const plain = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase().replace(/하기$/, '')

/** 같은 일인지. "PPT 디자인"과 "PPT 디자인하기"처럼 끝만 조금 다른 것도 같다고 본다 */
export const sameTask = (a: string, b: string): boolean => {
  const [short, long] = [plain(a), plain(b)].sort((x, y) => x.length - y.length)
  return short === long || (short.length >= 3 && long.startsWith(short) && short.length / long.length >= 0.7)
}

export const readChat = (answer: string, lines: Line[], members: Pick<Member, 'name'>[], existing: string[]): ChatResult => {
  const data = dataIn(answer)
  if (!Array.isArray(data.tasks) && !Array.isArray(data.decisions)) throw new Error('할 일 목록이 없어요')
  const back = nameBack(members)
  const named = (s: string) => withNames(s, members.map((m) => m.name))
  const finders = lines.map((l) => ({ who: l.who, find: proofIn(l.text) }))
  /** 근거가 된 말을 찾는다. 대화에 없는 말이면 null */
  const said = (v: unknown) => {
    // "팀원 2: 포스터도 만들자"처럼 누가 한 말인지까지 옮겨 오기도 한다
    const quote = wordsOf(v, 300).replace(/^["“']?팀원\s?\d*\s?[:：]\s?/, '')
    const line = finders.find((f) => f.find(quote, SHORT_QUOTE))
    return line ? { quote: back(quote), who: back(line.who) } : null
  }

  const tasks: Found[] = []
  for (const it of listOf(data.tasks, 12)) {
    const title = named(wordsOf(it.title, 40))
    const proof = said(it.quote)
    if (!title || !proof || [...existing, ...tasks.map((t) => t.title)].some((x) => sameTask(x, title))) continue
    const kind = isKind(it.kind) ? it.kind : undefined
    const role = ROLES.find((r) => r.key === it.role)?.key ?? (kind ? STANDARD[kind].role : 'pm')
    tasks.push({ title, role, hours: kind ? STANDARD[kind].hours : it.kind === 'quick' ? QUICK : HOURS, ...proof })
  }
  const decisions = listOf(data.decisions, 8).flatMap((it): Decided[] => {
    const text = named(wordsOf(it.text, 120))
    const proof = said(it.quote)
    return text && proof ? [{ text, ...proof }] : []
  })
  return { tasks: tasks.slice(0, 5), decisions: decisions.slice(0, 5) }
}

/** 걸리는 시간은 AI가 지어내지 않고, 요청문(core/prompt.json)의 표준 시간표에서 비슷한 일을 고르게 한다 */
export const askChat = (chat: ChatMessage[], members: Pick<Member, 'id' | 'name'>[], existing: string[]): Promise<ChatResult> => {
  const lines = linesOf(chat, members)
  return askFor(
    'chat',
    { known: existing.map((t) => scrub(t).text).join('\n'), lines: lines.map((l) => `${l.who}: ${l.text.replace(/\s*\n\s*/g, ' ')}`).join('\n') },
    (a) => readChat(a, lines, members, existing),
  )
}
