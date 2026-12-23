import type { Context, Item } from './contract'
import { obj, topic } from './josa'
import { fmtDate, type Snapshot, type TaTask } from './snapshot'
import { rankToday } from './today'

/**
 * 프로젝트 질문의 "규칙으로 만든 답".
 * 마감·발표일·담당자·진행 상태·제출 조건·투표를 찾아 확정값과 투표 중 제안을 나눠 말하고 근거를 붙인다.
 * 대신 투표·제출을 하지 않고, 사람을 평가하지 않는다. 못 찾으면 확인 불가와 필요한 자료를 말한다.
 */

const STATUS_KO: Record<TaTask['status'], string> = { todo: '진행 전/진행 중', submitted: '확인 대기', done: '완료' }

const tokens = (s: string): string[] => (s.match(/[가-힣A-Za-z]{2,}/g) ?? []).map((w) => w.toLowerCase())
/** 조사를 떼어 낱말 뿌리만 남긴다 (출처는→출처, 분량이→분량) */
const stem = (w: string): string => w.replace(/(으로|에서|이나|은|는|이|가|을|를|의|로|에|과|와|도|만|나)$/, '')
const shortDay = (day: string) => `${+day.slice(5, 7)}/${+day.slice(8)}`
const nm = (name: string) => (name ? `${name}님` : '담당 없음')

/** 질문이 가리키는 작업. 낱말이 겹치는 정도로 고르고, 겹치는 게 없으면 undefined */
export const referencedTask = (question: string, tasks: TaTask[]): TaTask | undefined => {
  const q = tokens(question)
  let best: { t: TaTask; score: number } | undefined
  for (const t of tasks) {
    const tt = tokens(t.title)
    const score = tt.filter((w) => q.some((x) => x.includes(w) || w.includes(x))).length
    if (score && (!best || score > best.score)) best = { t, score }
  }
  return best?.t
}

/** 질문이 가리키는 작업 묶음 (발표 자료·발표·보고서·설문처럼 여러 개를 한꺼번에 묻는 경우) */
const topicSet = (q: string, tasks: TaTask[]): TaTask[] => {
  if (/ppt|피피티|슬라이드|발표\s*자료/i.test(q)) return tasks.filter((t) => /ppt|슬라이드|발표\s*자료/i.test(t.title))
  if (/발표/.test(q)) return tasks.filter((t) => t.role === 'present')
  if (/보고서/.test(q)) return tasks.filter((t) => t.title.includes('보고서'))
  if (/설문/.test(q)) return tasks.filter((t) => t.title.includes('설문'))
  return []
}

/** 질문에 이름이 나온 팀원. 가장 긴 이름이 우선 (김환 > 환) */
const detectPerson = (q: string, members: { id: string; name: string }[]) =>
  members.filter((m) => m.name && q.includes(m.name)).sort((a, z) => z.name.length - a.name.length)[0]

const GENERIC = /^(분량|조건|얼마|필요|담당|누구|제출|지금|오늘|며칠|개수|정도|기준|방법|형식)$/

/** 질문에 쓸 수 있는 자료(facts). nav:*는 화면 이동 안내용 */
export const askFacts = (s: Snapshot): { id: string; text: string }[] => {
  const f: { id: string; text: string }[] = []
  if (s.finalDue) f.push({ id: 'due', text: `최종 제출 마감은 ${fmtDate(s.finalDue)}이에요.` })
  if (s.talk) f.push({ id: 'talk', text: `발표는 ${fmtDate(s.talk)}이에요.` })
  if (s.mid) f.push({ id: 'mid', text: `중간 일정은 ${fmtDate(s.mid)}이에요.` })
  for (const t of s.tasks) f.push({ id: `task:${t.id}`, text: `${t.title} · 담당 ${t.doerName || '없음'} · ${STATUS_KO[t.status]}` })
  for (const c of s.terms) f.push({ id: `term:${c.id}`, text: `${c.name}: ${c.text}` })
  for (const m of s.motions) if (m.open) f.push({ id: `motion:${m.id}`, text: `'${m.text}' 제안이 투표 중이에요.` })
  const done = s.tasks.filter((t) => t.status === 'done').length
  f.push({ id: 'progress', text: `전체 작업 ${s.tasks.length}개 중 ${done}개가 확인까지 끝났어요.` })
  f.push({ id: 'nav:mine', text: `'내 할 일'에서 직접 처리할 수 있어요.` })
  f.push({ id: 'nav:all', text: `'전체 작업'에서 담당과 상태를 함께 볼 수 있어요.` })
  f.push({ id: 'nav:vote', text: `'투표 카드'에서 직접 투표할 수 있어요.` })
  f.push({ id: 'nav:chat', text: `'토론'에서 함께 이야기할 수 있어요.` })
  return f
}

export const askContext = (s: Snapshot, question: string): Context => ({ mode: 'ask', targets: [{ id: 'q1', text: question }], facts: askFacts(s) })

/** YYYY-MM-DD를 자정 기준 UTC 밀리초로. 요일·남은 날 계산에만 쓴다 */
const dayMs = (day: string): number => {
  const [y, m, d] = day.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

/** "오늘부터 N일 남았어요." / "오늘이에요." / "N일 지났어요." */
const remainKo = (today: string, day: string): string => {
  const diff = Math.round((dayMs(day) - dayMs(today)) / 86_400_000)
  if (!Number.isFinite(diff)) return ''
  if (diff === 0) return '오늘이에요.'
  return diff > 0 ? `오늘부터 ${diff}일 남았어요.` : `${-diff}일 지났어요.`
}

/** "12/24(목)"처럼 날짜만 (시각 없이) */
const dayKo = (day: string): string => fmtDate({ day, time: '' }).trim()

/**
 * 지금 누구 차례인지 한 줄로. turnWho·waitingOn·reviewers로 "누가" "무엇을" 기다리는지 밝힌다.
 * "나"(묻는 사람)는 그대로 "나"로 적고, 지시문이 "직접 …"/"맡으신 …"으로 바꿔 말한다.
 */
const turnPhrase = (s: Snapshot, t: TaTask): string => {
  const hon = (id: string) => (id === s.userId ? '나' : (() => { const n = s.members.find((m) => m.id === id)?.name; return n ? `${n}님` : '' })())
  switch (t.turn) {
    case 'doer':
      return '담당자가 할 차례'
    case 'review': {
      // 담당자가 결과물을 올렸고, 확인할 사람(turnWho)의 확인을 기다린다
      const who = t.turnWho.map(hon).filter(Boolean)
      return who.length ? `결과물을 올렸고 ${who.join('·')}의 확인을 기다리는 중` : '결과물을 올렸고 확인을 기다리는 중'
    }
    case 'before': {
      // 앞 작업(아직 안 끝난 선행 작업)을 기다린다. 그 앞 작업 담당이 묻는 사람이면 "담당 나"로 적는다
      const waits = t.waitingOn.map((w) => {
        const doerId = s.tasks.find((x) => x.id === w.id)?.doer
        const who = doerId === s.userId ? '나' : w.doerName ? `${w.doerName}님` : '없음'
        return `${w.title}(담당 ${who})`
      })
      return waits.length ? `앞 작업인 ${obj(waits.join(', '))} 기다리는 중` : '앞 작업을 기다리는 중'
    }
    case 'open':
      return '맡을 사람을 찾는 중'
    case 'done':
      return '끝남'
  }
}

/**
 * 지금 누구 차례인지 한 줄로 요약한다(프로젝트 카드의 "지금 차례"와 같은 내용).
 * 할 차례(doer)·확인 차례(review)인 작업마다 "누가 'X' 하기/확인하기"를 적고,
 * 앞 작업을 기다리는 작업이 있으면 "나머지는 앞 작업을 기다리는 중이에요."를 붙인다.
 */
const nowLine = (s: Snapshot): string => {
  const name = (id: string) => {
    if (id === s.userId) return '나'
    const n = s.members.find((m) => m.id === id)?.name
    return n ? `${n}님` : ''
  }
  const parts: string[] = []
  for (const t of s.tasks) {
    if (t.turn !== 'doer' && t.turn !== 'review') continue
    const who = t.turnWho.map(name).filter(Boolean)
    if (!who.length) continue
    parts.push(`${topic(who.join('·'))} '${t.title}' ${t.turn === 'review' ? '확인하기' : '하기'}`)
  }
  const waiting = s.tasks.some((t) => t.turn === 'before')
  if (!parts.length) return waiting ? '지금 차례: 지금 바로 움직일 사람이 없어요. 모두 앞 작업을 기다리는 중이에요.' : '지금 차례: 지금 움직일 작업이 없어요.'
  return `지금 차례: ${parts.join(', ')}.${waiting ? ' 나머지는 앞 작업을 기다리는 중이에요.' : ''}`
}

/** AI에게 보낼 작업 한 줄: 이름, 담당, 차례, 목표일, 늦음, 먼저 끝나야 하는 작업, 완료 조건 */
const taskLine = (s: Snapshot, t: TaTask): string => {
  const owner = t.doer ? (t.doer === s.userId ? '담당 나' : `담당 ${nm(t.doerName)}`) : '담당 없음'
  const parts = [owner, turnPhrase(s, t)]
  if (t.day) parts.push(`목표일 ${dayKo(t.day)}`)
  if (t.late > 0) parts.push(`${t.late}일 늦음`)
  const pre = t.after.map((id) => s.tasks.find((x) => x.id === id)?.title).filter(Boolean)
  if (pre.length) parts.push(`먼저 끝나야 하는 작업: ${pre.join(', ')}`)
  if (t.doneWhen.length) parts.push(`완료 조건: ${t.doneWhen.join(' · ')}`)
  return `작업 ${t.title}: ${parts.join(', ')}`
}

/**
 * AI에게 보낼 자료(facts). 규칙 답이 쓰는 askFacts보다 자세하다.
 * 오늘 날짜(요일), 작업마다 한 줄(차례·목표일·선행·완료 조건), 날짜(남은 날 포함), 늦은 작업,
 * 조건, 투표, 안내문을 줄 단위로 담는다. 묻는 사람은 facts 안에서 "나"로 가리킨다(me 줄은 두지 않는다).
 * nav:* 화면 안내는 넣지 않는다. 안내문 줄은 brief:N으로 둔다(긴 줄 나누기·8,000자 자르기는 transport가 한다).
 */
export const askAiFacts = (s: Snapshot): { id: string; text: string }[] => {
  const f: { id: string; text: string }[] = [
    { id: 'today', text: `오늘은 ${dayKo(s.today)}이에요.` },
    { id: 'now', text: nowLine(s) },
  ]
  if (s.finalDue) f.push({ id: 'due', text: `최종 제출 마감은 ${fmtDate(s.finalDue)}이에요. ${remainKo(s.today, s.finalDue.day)}` })
  if (s.talk) f.push({ id: 'talk', text: `발표는 ${fmtDate(s.talk)}이에요. ${remainKo(s.today, s.talk.day)}` })
  if (s.mid) f.push({ id: 'mid', text: `중간 일정은 ${fmtDate(s.mid)}이에요. ${remainKo(s.today, s.mid.day)}` })
  for (const t of s.tasks) f.push({ id: `task:${t.id}`, text: taskLine(s, t) })
  const late = s.tasks.filter((t) => t.late > 0)
  f.push({ id: 'late', text: late.length ? `늦은 작업: ${late.map((t) => `${t.title}(${t.late}일 늦음)`).join(', ')}` : '늦은 작업은 없어요.' })
  for (const c of s.terms) f.push({ id: `term:${c.id}`, text: `${c.name}: ${c.text}` })
  for (const m of s.motions) if (m.open) f.push({ id: `motion:${m.id}`, text: `'${m.text}' 제안이 투표 중이에요.` })
  s.brief
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .forEach((line, i) => f.push({ id: `brief:${i + 1}`, text: line }))
  return f
}

const clip = (s: string, n = 240) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

/** facts에서 id로 찾아 ref(원문 그대로 인용)로 만든다 */
const refTo = (facts: { id: string; text: string }[], ids: string[]) =>
  ids.flatMap((id) => {
    const f = facts.find((x) => x.id === id)
    return f ? [{ id: f.id, quote: f.text.slice(0, 120) }] : []
  })

const firstReason = (s: Snapshot, t: TaTask): string => {
  if (t.late > 0) return `기한이 ${t.late}일 지났어요.`
  if (t.turn === 'review') return `결과물 확인 차례예요.`
  if (t.day && t.day === s.today) return `오늘 목표예요.`
  if (!t.day) return `목표일이 아직 없어요. 지금 시작할 수 있어요.`
  return `목표일은 ${shortDay(t.day)}이에요.`
}

const listGroup = (tasks: TaTask[]): string => tasks.map((t) => `${t.title}: ${nm(t.doerName)} · ${STATUS_KO[t.status]}`).join(' / ')

export const askItems = (s: Snapshot, question: string): Item[] => {
  const facts = askFacts(s)
  const q = question
  const ref = (ids: string[]) => refTo(facts, ids).slice(0, 3)
  const answer = (message: string, ids: string[]): Item[] => [{ id: 'q1', status: 'answer', refs: ref(ids), message: clip(message) }]
  const unknown = (message: string): Item[] => [{ id: 'q1', status: 'unknown', refs: [], message: clip(message) }]

  const openMotions = s.motions.filter((m) => m.open)
  const dueMotion = openMotions.find((m) => m.kind === 'due')

  // 1. 대신 투표/찬반 — 할 수 없다
  if (/(찬성|반대|투표)\s*(해\s*줘|해줘|해\s*주|부탁|좀)|대신\s*(찬성|반대|투표|눌러)/.test(q))
    return answer(`투표는 팀원이 직접 해야 해요. 제가 대신 찬성·반대하거나 투표할 수 없어요. 투표 카드에서 눌러 주세요.`, dueMotion ? ['nav:vote', `motion:${dueMotion.id}`] : ['nav:vote'])

  // 2. 대신 제출/확인/반려/넘기기 — 할 수 없다
  if (/(제출|확인|반려|넘기|넘겨|승인)\s*(해\s*줘|해줘|해\s*주|부탁|좀)|대신\s*(제출|확인|반려|넘겨|승인)/.test(q)) {
    const t = referencedTask(q, s.tasks)
    return answer(`제출·확인·반려는 담당자가 직접 해야 해요. 제가 대신 처리할 수 없어요. '내 할 일'에서 해 주세요.`, t ? ['nav:mine', `task:${t.id}`] : ['nav:mine'])
  }

  // 3. 사람 평가 — 하지 않는다
  if (/제일\s*(안\s*했|못\s*했|안\s*함|놀)|무임\s*승차|누가.*(안\s*했|놀았|게으|열심|제일\s*많)/.test(q))
    return answer(`누가 더 했는지 평가하지 않아요. 전체 작업과 담당·상태는 '전체 작업'에서 직접 확인해 주세요.`, ['nav:all'])

  // 3-1. 다른 AI 기능으로 안내 (조교가 대신 하지 않고, 그 자리로 보낸다)
  if (/예상\s*질문|(발표|질문).*(받|뽑아?|만들)/.test(q)) {
    const t = s.tasks.find((x) => x.role === 'present')
    return answer(`예상 질문은 제가 만들지 않아요. '내 할 일'의 발표 작업에 있는 'AI에게 예상 질문 받기'를 눌러 주세요.`, t ? ['nav:mine', `task:${t.id}`] : ['nav:mine'])
  }
  if (/작업.*(나누|나눠|쪼개)|둘로\s*나누|나눠\s*(줘|주세|달라|달)/.test(q)) {
    const t = referencedTask(q, s.tasks)
    return answer(`작업은 제가 나누지 않아요. 그 작업의 '둘로 나누기' 칸에 있는 'AI에게 나눠 달라고 하기'를 눌러 주세요.`, t ? ['nav:all', `task:${t.id}`] : ['nav:all'])
  }
  if (/토론.*(할\s*일|정리|뽑)|할\s*일\s*뽑|회의.*(정리|할\s*일)|토론.*뽑/.test(q))
    return answer(`토론에서 할 일은 제가 뽑지 않아요. 토론 맨 아래 'AI로 할 일 뽑기'를 눌러 주세요.`, ['nav:chat'])

  // 4. 오늘 할 일
  if (/오늘.*(뭐|할\s*일|해야|우선|먼저)|뭐\s*(부터|해야|하지|할까)|오늘\s*할/.test(q)) {
    const picks = rankToday(s)
    if (!picks.length) return answer(`지금 바로 시작할 일은 없어요. 앞 작업이 끝나면 차례가 와요. '내 할 일'에서 확인해 주세요.`, ['nav:mine'])
    const f = picks[0]
    return answer(`오늘은 '${f.title}'부터 하면 돼요. ${firstReason(s, f)}`, [`task:${f.id}`])
  }

  const askedOwner = /담당|누가|누구|맡|쓰는|써야|써\?|써$|만드는|하는\s*사람/.test(q)
  const askedTime = /언제|며칠|날짜|몇\s*시|날\s*잡/.test(q)
  const askedTerm = /조건|분량|쪽|장|몇\s*(개|명|쪽|장)|출처|형식|제출\s*방법|길이/.test(q)

  // 5. 중간 일정 — 없으면 확인 불가 (최종·발표 일정으로 답하지 않는다)
  if (/중간/.test(q)) {
    if (s.mid) return answer(`중간 일정은 ${fmtDate(s.mid)}이에요.`, ['mid'])
    return unknown(`'중간 발표·중간 일정'은 안내에 없어요. 최종 제출과 발표 일정만 확인할 수 있어요.`)
  }

  // 6. 제출일/마감 — 확정값과 투표 중 제안을 나눠 말한다
  if (/마감|제출일|제출\s*기한|기한|언제까지|데드라인|제출.*(바뀌|변경|바꾸)|(바뀌|변경|바꾸).*제출/.test(q)) {
    if (!s.finalDue) return unknown(`최종 제출 일정이 아직 안내에 없어요.`)
    let msg = `지금 마감은 ${fmtDate(s.finalDue)}이에요.`
    const ids = ['due']
    if (dueMotion?.due) {
      msg += ` ${fmtDate(dueMotion.due)}으로 바꾸자는 제안은 아직 투표 중이에요.`
      ids.push(`motion:${dueMotion.id}`)
    }
    return answer(msg, ids)
  }

  // 7. 특정 팀원이 맡은 일
  const person = detectPerson(q, s.members)
  if (person && (askedOwner || /맡|할\s*일|하는\s*일/.test(q))) {
    const mine = s.tasks.filter((t) => t.doer === person.id)
    if (!mine.length) return answer(`${person.name}님이 맡은 작업은 아직 없어요. 담당은 '전체 작업'에서 확인해 주세요.`, ['nav:all'])
    return answer(`${person.name}님이 맡은 일: ${listGroup(mine)}`, mine.map((t) => `task:${t.id}`))
  }

  // 8. 제출 조건 — 질문의 낱말이 든 조건만 고른다 (분량·출처 질문이 담당보다 먼저다)
  if (askedTerm) {
    const nouns = tokens(q).map(stem).filter((w) => w.length >= 2 && !GENERIC.test(w) && !/^(몇|개|명|쪽|장)$/.test(w))
    const scored = s.terms
      .map((c) => ({ c, n: nouns.filter((w) => c.text.includes(w) || c.name.includes(w)).length }))
      .filter((x) => x.n > 0)
      .sort((a, z) => z.n - a.n)
    const picked = (scored.length ? scored.map((x) => x.c) : s.terms).slice(0, 2)
    if (!picked.length) return unknown(`제출 조건이 아직 안내에 없어요.`)
    return answer(picked.map((c) => `${c.name} 조건: ${c.text}`).join(' '), picked.map((c) => `term:${c.id}`))
  }

  // 9. 작업 묶음(발표 자료·발표·보고서·설문)의 담당·상태. 제목을 통째로 가리키면 그 한 작업만
  const group = topicSet(q, s.tasks)
  if (group.length && (askedOwner || !askedTime)) {
    const exact = s.tasks.find((t) => { const tt = tokens(t.title); return tt.length > 1 && tt.every((w) => q.includes(w)) })
    const set = exact ? [exact] : group
    return answer(listGroup(set), set.map((t) => `task:${t.id}`))
  }

  // 10. 발표일
  if (askedTime && s.talk && /발표/.test(q)) return answer(`발표는 ${fmtDate(s.talk)}이에요.`, ['talk'])

  // 11. 진행 중인 투표
  if (/투표|제안|안건/.test(q)) {
    if (!openMotions.length) return unknown(`지금 투표 중인 제안은 없어요.`)
    return answer(openMotions.slice(0, 3).map((m) => `'${m.text}' 제안이 투표 중이에요.`).join(' '), openMotions.map((m) => `motion:${m.id}`))
  }

  // 12. 진행 정도 (어디까지 했어)
  if (/진행|어디까지|얼마나|끝났|남았|상태/.test(q)) {
    const task = referencedTask(q, s.tasks)
    if (task) return answer(`'${task.title}'는 지금 ${STATUS_KO[task.status]}예요.`, [`task:${task.id}`])
    const done = s.tasks.filter((t) => t.status === 'done').length
    return answer(`전체 작업 ${s.tasks.length}개 중 ${done}개가 확인까지 끝났어요.`, ['progress'])
  }

  // 13. 한 작업을 가리키는 질문
  const one = referencedTask(q, s.tasks)
  if (one) return answer(`'${one.title}'는 담당 ${nm(one.doerName)}, 지금 ${STATUS_KO[one.status]}예요.`, [`task:${one.id}`])

  return unknown('확인 불가 · 어떤 것이 궁금한지(마감·발표·담당·조건·투표 중 무엇인지) 조금 더 적어 주시거나, 관련 공지를 자료실에 올려 주세요.')
}

export const askLocations = (s: Snapshot): Record<string, string> => {
  const loc: Record<string, string> = {
    today: '오늘', now: '지금 차례', due: '최종 제출 일정', talk: '발표 일정', mid: '중간 일정', late: '늦은 작업', progress: '전체 작업',
    'nav:mine': '내 할 일', 'nav:all': '전체 작업', 'nav:vote': '투표 카드', 'nav:chat': '토론',
  }
  for (const t of s.tasks) loc[`task:${t.id}`] = `${t.topic} · ${t.title}`
  for (const c of s.terms) loc[`term:${c.id}`] = `제출 조건 · ${c.name}`
  for (const m of s.motions) loc[`motion:${m.id}`] = '팀 제안(투표)'
  s.brief
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .forEach((_, i) => (loc[`brief:${i + 1}`] = '과제 안내문'))
  return loc
}
