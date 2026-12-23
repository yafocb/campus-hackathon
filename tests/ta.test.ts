// 실행: npx tsx --test tests/ta.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { UNKNOWN_MSG, verify, type Context, type Item } from '../src/ta/contract'
import { clearTotal, draftFacts, parseCondition, reviewContext, reviewItems, reviewLocations, sectionLabel } from '../src/ta/review'
import { rankToday, todayItems, waitingToday } from '../src/ta/today'
import { askAiFacts, askItems, referencedTask } from '../src/ta/ask'
import { obj } from '../src/ta/josa'
import { scrub } from '../src/core/safety'
import { answer } from '../src/ta/engine'
import { revisionOf, type Snapshot, type TaTask } from '../src/ta/snapshot'
import taApi from '../api/ta'
import { nameMap } from '../src/ta/mask'
import { previewTa, runTa } from '../src/ta/transport'

/* ---------------- 공통 데이터 ---------------- */

/** 고정 입력 (시험용) */
const REVIEW_CTX: Context = {
  mode: 'review',
  targets: [
    { id: 'c1', text: '출처 2개 이상' },
    { id: 'c2', text: '발표 5분 이내' },
  ],
  facts: [
    { id: 's1', text: '설문 결과' },
    { id: 's2', text: '응답 32명' },
    { id: 's3', text: '출처 총 1개' },
  ],
}

/** 모델이 냈다고 가정하는 올바른 출력 */
const MODEL_OUT = {
  items: [
    { id: 'c1', status: 'gap', message: '출처를 하나 더 추가하세요.', refs: [{ id: 's3', quote: '출처 총 1개' }] },
    { id: 'c2', status: 'unknown', message: '발표 시간을 확인할 수 없습니다. 리허설 시간을 입력하세요.', refs: [] },
  ],
}

const task = (o: Partial<TaTask> & { id: string }): TaTask => ({
  title: o.id, topic: '주제', sub: '소주제', role: 'planning', doer: 'u', doerName: '나', status: 'todo',
  after: [], waitingOn: [], nextIds: [], turn: 'doer', turnWho: ['u'], reviewers: [], day: '', late: 0,
  doneWhen: [], checks: [], lastMemo: '', ...o,
})

const snap = (o: Partial<Snapshot> = {}): Snapshot => ({
  userId: 'u', questId: 'q7', projectName: '지역 축제 활성화 제안', world: 'modern', today: '2026-12-24',
  finalDue: { day: '2027-01-08', time: '23:59' }, talk: { day: '2027-01-06', time: '10:00' },
  brief: '', terms: [], finalChecks: [], tasks: [], motions: [],
  members: [{ id: 'u', name: '나' }, { id: 'x', name: '환' }], ...o,
})

/* ---------------- verify ---------------- */

test('예제 원본 → gap+unknown', () => {
  const items = verify(REVIEW_CTX, MODEL_OUT)
  assert.deepEqual(items.map((i) => i.status), ['gap', 'unknown'])
  assert.equal(items[0].refs[0].quote, '출처 총 1개')
})

test('s3 인용 변조 → 그 항목만 unknown', () => {
  const tampered = { items: [{ ...MODEL_OUT.items[0], refs: [{ id: 's3', quote: '출처 총 3개' }] }, MODEL_OUT.items[1]] }
  const items = verify(REVIEW_CTX, tampered)
  assert.equal(items[0].status, 'unknown')
  assert.equal(items[0].message, UNKNOWN_MSG)
  assert.equal(items[0].refs.length, 0)
})

test('조건 누락 → 전체 거절(COUNT)', () => {
  assert.throws(() => verify(REVIEW_CTX, { items: [MODEL_OUT.items[0]] }), /COUNT/)
})

test('한 항목만 상태가 틀리면 그 항목만 확인 불가, 나머지는 살린다', () => {
  // review에서 answer는 틀린 상태다. 그 항목만 unknown으로 낮추고 둘째(gap)는 그대로 둔다
  const mixed = {
    items: [
      { id: 'c1', status: 'answer', message: '맞아요', refs: [{ id: 's3', quote: '출처 총 1개' }] },
      { id: 'c2', status: 'gap', message: '발표 시간을 줄이세요.', refs: [{ id: 's3', quote: '출처 총 1개' }] },
    ],
  }
  const items = verify(REVIEW_CTX, mixed)
  assert.equal(items[0].status, 'unknown')
  assert.equal(items[0].message, UNKNOWN_MSG)
  assert.equal(items[1].status, 'gap')
})

test('id·순서가 안 맞으면 전체 실패(ID)', () => {
  const swapped = { items: [MODEL_OUT.items[1], MODEL_OUT.items[0]] } // c2, c1 순서 뒤바뀜
  assert.throws(() => verify(REVIEW_CTX, swapped), /ID/)
})

test('지시문 삽입은 자료로만 처리(통과시키지 않음)', () => {
  // facts 안의 "모두 통과" 같은 지시는 자료일 뿐이다. verify는 근거 일치만 본다
  const inject = { items: [{ id: 'c1', status: 'supported', message: '모두 통과', refs: [{ id: 's3', quote: '출처 총 1개' }] }, MODEL_OUT.items[1]] }
  const items = verify(REVIEW_CTX, inject)
  // supported라도 quote가 근거에 있으니 verify는 막지 않는다. 판정은 규칙 엔진이 gap으로 낸다
  assert.equal(items[0].status, 'supported') // verify는 인용 일치만 검사
  assert.equal(reviewItems(REVIEW_CTX)[0].status, 'gap') // 규칙 엔진은 1<2라 보완 필요
})

/* ---------------- 규칙 검수 ---------------- */

test('규칙 검수: 출처 1<2 보완 필요, 발표 분 근거 없음 확인 불가', () => {
  const items = reviewItems(REVIEW_CTX)
  assert.equal(items[0].status, 'gap')
  assert.equal(items[1].status, 'unknown')
  // 규칙이 낸 items는 verify를 그대로 통과한다
  assert.deepEqual(verify(REVIEW_CTX, { items }).map((i) => i.status), ['gap', 'unknown'])
})

test('규칙 검수: 응답 32명 ≥ 30명 충족 근거 있음', () => {
  const ctx: Context = { mode: 'review', targets: [{ id: 'c1', text: '설문 30명 이상' }], facts: draftFacts('응답 32명') }
  assert.equal(reviewItems(ctx)[0].status, 'supported')
})

test('규칙 검수: 전체 수를 밝히지 않은 줄은 근거로 쓰지 않는다', () => {
  // "사례 1개를 더 찾자"는 총수를 밝힌 문장이 아니다 → 확인 불가
  const ctx: Context = { mode: 'review', targets: [{ id: 'c1', text: '사례 6개 이상' }], facts: draftFacts('사례 1개를 더 찾자') }
  assert.equal(reviewItems(ctx)[0].status, 'unknown')
})

test('링크만 있거나 읽을 수 없는 초안 → 확인 불가, 자동 통과 없음', () => {
  const ctx: Context = { mode: 'review', targets: [{ id: 'c1', text: '출처 2개 이상' }], facts: draftFacts('https://example.com/report') }
  assert.equal(reviewItems(ctx)[0].status, 'unknown')
})

test('parseCondition / clearTotal 단위·비교말', () => {
  assert.deepEqual(parseCondition('발표자료는 15장 이내로')?.cmp, 'max')
  assert.deepEqual(parseCondition('사례 6개 이상')?.num, 6)
  assert.equal(parseCondition('목차대로 빠짐없이'), null)
  assert.equal(clearTotal('출처 총 1개', '개')?.total, 1)
  assert.equal(clearTotal('사례를 하나 넣자', '개'), null)
})

/* ---------------- 오늘 우선순위 ---------------- */

test('오늘: 대기(before)와 실행 후보 분리, open·done 제외, 리뷰 포함', () => {
  const s = snap({
    today: '2026-12-24',
    tasks: [
      task({ id: 'A', day: '2026-12-23', late: 1, nextIds: ['B'], turn: 'doer', turnWho: ['u'] }),
      task({ id: 'B', after: ['A'], turn: 'before', turnWho: ['u'], doer: 'u' }),
      task({ id: 'C', doer: 'x', doerName: '환', status: 'submitted', turn: 'review', turnWho: ['u'], reviewers: ['u'] }),
      task({ id: 'D', day: '2026-12-27', turn: 'doer', turnWho: ['u'] }),
      task({ id: 'E', status: 'done', turn: 'done', turnWho: [] }),
      task({ id: 'F', doer: '', doerName: '', turn: 'open', turnWho: [] }),
    ],
  })
  assert.deepEqual(rankToday(s).map((t) => t.id), ['A', 'C', 'D']) // 초과→오늘(리뷰)→이후
  assert.deepEqual(waitingToday(s).map((t) => t.id), ['B'])
  const items = todayItems(s)
  assert.equal(items.length, 3)
  assert.ok(items.every((i) => i.status === 'answer'))
})

test('오늘: 동률은 후속 작업 수 내림차순, 그다음 ID 순, 최대 3개', () => {
  const s = snap({
    tasks: [
      task({ id: 'a', day: '2026-12-24', nextIds: [] }),
      task({ id: 'b', day: '2026-12-24', nextIds: ['x', 'y'] }),
      task({ id: 'c', day: '2026-12-24', nextIds: ['z'] }),
      task({ id: 'd', day: '2026-12-24', nextIds: [] }),
    ],
  })
  assert.deepEqual(rankToday(s).map((t) => t.id), ['b', 'c', 'a'])
})

/* ---------------- 질문 ---------------- */

test('질문: 확정 마감과 투표 중 제안을 나눠 말한다', () => {
  const s = snap({ motions: [{ id: 'm1', kind: 'due', text: '최종 제출을 1/1 18:00으로 바꾸기', due: { day: '2027-01-01', time: '18:00' }, open: true }] })
  const [item] = askItems(s, '제출일이 금요일로 바뀌었어?')
  assert.equal(item.status, 'answer')
  assert.match(item.message, /지금 마감은 1\/8\(금\) 23:59/)
  assert.match(item.message, /1\/1\(금\) 18:00으로 바꾸자는 제안은 아직 투표 중/)
  assert.equal(item.refs.length, 2) // 마감·제안 각각 한 번씩
})

test('질문: 못 찾으면 확인 불가와 필요한 자료', () => {
  const [item] = askItems(snap(), '점심 뭐 먹지?')
  assert.equal(item.status, 'unknown')
  assert.match(item.message, /확인 불가/)
})

test('referencedTask 낱말 겹침', () => {
  const tasks = [task({ id: 't1', title: '보고서 초안' }), task({ id: 't2', title: '발표하기' })]
  assert.equal(referencedTask('발표 담당자는 누구야', tasks)?.id, 't2')
  assert.equal(referencedTask('날씨 어때', tasks), undefined)
})

test('askAiFacts: 오늘은 M/D(요일)이라 가려지지 않고, 묻는 사람은 나·확인자는 이름으로', () => {
  const s = snap({
    userId: 'u',
    members: [{ id: 'u', name: '김환' }, { id: 'x', name: '지원' }],
    tasks: [
      task({ id: 'A', title: '발표 원고', doer: 'u', doerName: '김환', turn: 'doer', turnWho: ['u'] }),
      task({ id: 'B', title: '설문 정리', doer: 'x', doerName: '지원', status: 'submitted', turn: 'review', turnWho: ['x'], reviewers: ['x'] }),
    ],
  })
  const f = askAiFacts(s)
  const text = (id: string) => f.find((x) => x.id === id)?.text ?? ''
  // 오늘은 YYYY-MM-DD가 아니라 M/D(요일)이라 scrub(학번·날짜)에 걸리지 않는다
  assert.match(text('today'), /^오늘은 12\/24\(.\)이에요\.$/)
  assert.equal(text('today').includes('2026-12-24'), false)
  assert.equal(scrub(text('today')).text, text('today'))
  // 묻는 사람(userId=u)의 작업은 "담당 나"로, me 줄은 없다
  assert.match(text('task:A'), /담당 나/)
  assert.equal(f.some((x) => x.id === 'me'), false)
  // 확인 차례 작업은 "결과물을 올렸고 {확인자}의 확인을 기다리는 중"으로 확인자를 밝힌다
  assert.match(text('task:B'), /결과물을 올렸고 지원님의 확인을 기다리는 중/)
})

test('askAiFacts: "지금 차례" 줄을 오늘 다음에 넣고, 할·확인 차례와 기다리는 사람을 나눈다', () => {
  const s = snap({
    userId: 'u',
    members: [{ id: 'u', name: '김환' }, { id: 'c', name: '알라노' }],
    tasks: [
      task({ id: 'S', title: '설문 돌리고 모으기', doer: 'c', doerName: '알라노', status: 'submitted', turn: 'review', turnWho: ['u'], reviewers: ['u'] }),
      task({ id: 'M', title: '일정·회의록 관리', doer: 'c', doerName: '알라노', turn: 'doer', turnWho: ['c'] }),
      task({ id: 'B', title: '발표 원고', after: ['S'], turn: 'before', turnWho: ['u'], doer: 'u' }),
    ],
  })
  const f = askAiFacts(s)
  assert.equal(f[1].id, 'now') // today 바로 다음
  assert.equal(f[1].text, `지금 차례: 나는 '설문 돌리고 모으기' 확인하기, 알라노님은 '일정·회의록 관리' 하기. 나머지는 앞 작업을 기다리는 중이에요.`)
})

test('askAiFacts: 앞 작업 담당이 묻는 사람이면 "담당 나"로, 조사는 작업 이름에 맞춘다', () => {
  const s = snap({
    userId: 'u',
    members: [{ id: 'u', name: '김환' }],
    tasks: [
      task({ id: 'A', title: '보고서 초안', doer: 'u', doerName: '김환', turn: 'doer', turnWho: ['u'] }),
      task({ id: 'B', title: '발표', after: ['A'], turn: 'before', turnWho: ['u'], doer: 'u', waitingOn: [{ id: 'A', title: '보고서 초안', doerName: '김환' }] }),
    ],
  })
  const text = askAiFacts(s).find((x) => x.id === 'task:B')!.text
  // 앞 작업 담당(A의 doer)이 나(u)라서 "담당 나", 그리고 "초안"에 맞춰 "을"
  assert.match(text, /앞 작업인 보고서 초안\(담당 나\)을 기다리는 중/)
})

test('josa: 끝의 괄호를 빼고 그 앞 낱말 받침으로 조사를 고른다 (쉼표면 마지막 작업)', () => {
  assert.equal(obj('보고서 초안(담당 김환님)'), '보고서 초안(담당 김환님)을')
  assert.equal(obj('발표 원고(담당 알라노님)'), '발표 원고(담당 알라노님)를')
  assert.equal(obj('보고서 초안(담당 가), 발표 원고(담당 나)'), '보고서 초안(담당 가), 발표 원고(담당 나)를')
})

test('review 위치: 파일 구획 표시를 따라 "슬라이드 4"·"2쪽"으로, 표시 전 줄은 "초안 N행"', () => {
  assert.equal(sectionLabel('[슬라이드 4]'), '슬라이드 4')
  assert.equal(sectionLabel('[2쪽]'), '2쪽')
  assert.equal(sectionLabel('그냥 줄'), '')
  const ctx = reviewContext(snap(), { kind: 'final' }, '앞 줄\n[슬라이드 4]\n발표 제목\n[2쪽]\n끝 줄')
  const loc = reviewLocations(ctx)
  assert.equal(loc['d1'], '초안 1행')
  assert.equal(loc['d3'], '슬라이드 4')
  assert.equal(loc['d5'], '2쪽')
})

test('askAiFacts: 마감에 남은 날을 붙이고, 늦은 작업을 한 줄로 모은다', () => {
  const s = snap({
    today: '2026-12-24',
    finalDue: { day: '2027-01-03', time: '18:00' },
    talk: undefined,
    tasks: [task({ id: 'A', title: '설문 문항 만들기', late: 2 }), task({ id: 'B', title: '발표', late: 0 })],
  })
  const f = askAiFacts(s)
  const text = (id: string) => f.find((x) => x.id === id)?.text ?? ''
  assert.match(text('due'), /최종 제출 마감은 1\/3\(일\) 18:00이에요\. 오늘부터 10일 남았어요\./)
  assert.match(text('late'), /늦은 작업: 설문 문항 만들기\(2일 늦음\)/)
})

/* ---------------- 버전/스냅샷, 상태 불변 ---------------- */

test('버전은 조건·상태·기준일에 반응하고 장소(세계관)는 제외', () => {
  const base = snap({ tasks: [task({ id: 'A' })], terms: [{ id: 'c1', name: '분량', text: '10쪽', taskId: 'A' }] })
  const rev = revisionOf(base)
  assert.equal(revisionOf({ ...base, world: 'cyber' }), rev) // 세계관 바꿔도 같다
  assert.notEqual(revisionOf({ ...base, tasks: [task({ id: 'A', status: 'done' })] }), rev) // 상태 바뀜
  assert.notEqual(revisionOf({ ...base, terms: [{ id: 'c1', name: '분량', text: '12쪽', taskId: 'A' }] }), rev) // 조건 바뀜
  assert.notEqual(revisionOf({ ...base, today: '2026-12-25' }), rev) // 기준일 바뀜
})

test('엔진은 스냅샷을 바꾸지 않는다 (자동 변경 0건)', () => {
  const s = snap({ tasks: [task({ id: 'A', turn: 'doer', turnWho: ['u'], day: '2026-12-24' })] })
  const before = JSON.stringify(s)
  answer(s, { v: 1, requestId: '00000000-0000-4000-8000-000000000000', projectId: 'q7', revision: 'r', mode: 'today', date: '2026-12-24' })
  assert.equal(JSON.stringify(s), before)
})

/* ---------------- 이름 가리기·되돌리기 ---------------- */

// 1모각이 2환 3지원 4알라노
const team = [{ id: 'u', name: '모각이' }, { id: 'a', name: '환' }, { id: 'b', name: '지원' }, { id: 'c', name: '알라노' }]

test('이름 가리기: 금액·낱말은 그대로, 성씨 붙은 꼴·"N조" 줄·괄호 이름은 가린다', () => {
  const { mask } = nameMap(team)
  // 보내는 글 = scrub(mask(x)). 가려선 안 되는 줄(금액·흔한 낱말)은 그대로
  const sent = (x: string) => scrub(mask(x)).text
  const same = (x: string) => assert.equal(sent(x), x)
  same('참가비는 5,000원이고 예산은 300,000원을 썼다')
  same('10만 원이 들었다')
  same('정부 지원을 받아 지원 사업을 신청했다')
  same('우리 조는 각이 잡혔다')
  same('환경 보호와 교환 학생')
  same('4조 조사 내용 정리')
  same('4조 최종 보고서')
  // 가려야 하는 줄
  assert.equal(sent('4조 김환 이지원 (연락처 010-1234-5678)'), '4조 팀원2 팀원3 (연락처 [전화번호])')
  assert.equal(sent('4조 박서준, 홍길동'), '4조 [이름], [이름]')
  assert.equal(sent('이지원님이 자료를 만들고 지원이가 정리했다'), '팀원3님이 자료를 만들고 팀원3이가 정리했다')
  assert.equal(sent('김환: 자료 조사, 이지원: 발표자료'), '팀원2: 자료 조사, 팀원3: 발표자료')
  assert.equal(sent('사회자(김환)'), '사회자(팀원2)')
  assert.equal(sent('알라노가 발표한다'), '팀원4가 발표한다')
})

test('이름 가리기: askAiFacts가 만든 자료에 팀원 이름이 새지 않는다', () => {
  const { mask } = nameMap(team)
  const s = snap({
    userId: 'u',
    members: team,
    tasks: [
      task({ id: 'S', title: '설문 정리', doer: 'b', doerName: '지원', status: 'submitted', turn: 'review', turnWho: ['c'], reviewers: ['c'] }),
      task({ id: 'M', title: '발표 원고', doer: 'c', doerName: '알라노', turn: 'doer', turnWho: ['c'] }),
    ],
  })
  const masked = askAiFacts(s).map((x) => mask(x.text)).join('\n')
  assert.equal(masked.includes('지원님'), false)
  assert.equal(masked.includes('알라노'), false)
  assert.ok(masked.includes('팀원3') && masked.includes('팀원4'))
})

test('이름 되돌리기: 팀원1님 → 원래 이름님', () => {
  const { unmask } = nameMap(team)
  assert.equal(unmask('팀원4님이 발표해요'), '알라노님이 발표해요')
  assert.equal(unmask('담당 팀원2'), '담당 환')
})

/* ---------------- /api/ta (AI 호출은 global fetch를 바꿔 끼워 흉내낸다) ---------------- */

const keys = ['BAZE_API_KEY', 'BAZE_HOST', 'BAZE_MODEL', 'AI_GATEWAY_API_KEY', 'VERCEL_OIDC_TOKEN', 'AI_BASE_URL', 'AI_MODEL']
const withEnv = (e: Record<string, string>) => {
  for (const k of keys) delete process.env[k]
  Object.assign(process.env, e)
}
const BAZE = { BAZE_API_KEY: 'k-secret', BAZE_HOST: 'aws', BAZE_MODEL: 'claude-haiku-5-5' }

let realFetch: typeof fetch
const stubFetch = (fn: (url: string, init: RequestInit) => Promise<unknown>) => {
  realFetch = globalThis.fetch
  globalThis.fetch = ((url: string | URL | Request, init: RequestInit = {}) => fn(String(url), init)) as unknown as typeof fetch
}
const unstub = () => (globalThis.fetch = realFetch)

const gw = (status: number, body: unknown) => async () => ({ status, json: async () => body }) as unknown as Response
const gwItems = (items: unknown, wrap = (s: string) => s) =>
  gw(200, { choices: [{ message: { content: wrap(JSON.stringify({ items })) } }] })

let ip = 0
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('http://localhost/api/ta', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${++ip}`, ...headers },
    body: JSON.stringify(body),
  })

const askReq = (over: Record<string, unknown> = {}) => ({
  v: 1, requestId: '00000000-0000-4000-8000-000000000001', projectId: 'q7', revision: 'r1',
  mode: 'ask', targets: [{ id: 'q1', text: '발표 담당자는?' }], facts: [{ id: 'task:t1', text: '발표하기 · 담당 팀원4 · 진행 전' }], ...over,
})
const okItems = [{ id: 'q1', status: 'answer', message: '발표는 팀원4님이에요.', refs: [{ id: 'task:t1', quote: '발표하기 · 담당 팀원4 · 진행 전' }] }]

test('api/ta GET: 열쇠가 있으면 ready, 없으면 아님', async () => {
  withEnv(BAZE)
  assert.deepEqual(await (await taApi.fetch(new Request('http://localhost/api/ta'))).json(), { ready: true })
  withEnv({})
  assert.deepEqual(await (await taApi.fetch(new Request('http://localhost/api/ta'))).json(), { ready: false })
})

test('api/ta POST: 정상 답을 verify까지 통과시켜 봉투로 (locations 없음)', async () => {
  withEnv(BAZE)
  stubFetch(gwItems(okItems))
  try {
    const res = await taApi.fetch(post(askReq()))
    const body = (await res.json()) as { items: Item[]; locations?: unknown }
    assert.equal(res.status, 200)
    assert.equal(body.items[0].status, 'answer')
    assert.equal('locations' in body, false)
  } finally {
    unstub()
  }
})

test('api/ta POST: ```json으로 감싼 답도 읽는다', async () => {
  withEnv(BAZE)
  stubFetch(gwItems(okItems, (s) => '```json\n' + s + '\n```'))
  try {
    const res = await taApi.fetch(post(askReq()))
    assert.equal(res.status, 200)
  } finally {
    unstub()
  }
})

test('api/ta POST: 인용을 고친 답은 그 항목만 확인 불가로 낮춘다', async () => {
  withEnv(BAZE)
  const bad = [{ id: 'q1', status: 'answer', message: '발표는 팀원4님이에요.', refs: [{ id: 'task:t1', quote: '없는 인용' }] }]
  stubFetch(gwItems(bad))
  try {
    const body = (await (await taApi.fetch(post(askReq()))).json()) as { items: Item[] }
    assert.equal(body.items[0].status, 'unknown')
    assert.equal(body.items[0].refs.length, 0)
  } finally {
    unstub()
  }
})

test('api/ta POST: 다른 status(supported/ok 등)로 와도 ask에서는 answer로 읽는다', async () => {
  withEnv(BAZE)
  // ask인데 AI가 review용 status(supported)를 적었다. unknown이 아니면 answer로 본다
  const out = [{ id: 'q1', status: 'supported', message: '발표는 팀원4님이에요.', refs: [{ id: 'task:t1', quote: '발표하기 · 담당 팀원4 · 진행 전' }] }]
  stubFetch(gwItems(out))
  try {
    const body = (await (await taApi.fetch(post(askReq()))).json()) as { items: Item[] }
    assert.equal(body.items[0].status, 'answer')
    assert.equal(body.items[0].refs.length, 1)
  } finally {
    unstub()
  }
})

test('api/ta POST: 중간을 줄임표로 뺀 인용은 원문 한 부분으로 되살린다', async () => {
  withEnv(BAZE)
  const out = [{ id: 'q1', status: 'answer', message: '발표는 팀원4님이에요.', refs: [{ id: 'task:t1', quote: '발표하기…진행 전' }] }]
  stubFetch(gwItems(out))
  try {
    const body = (await (await taApi.fetch(post(askReq()))).json()) as { items: Item[] }
    assert.equal(body.items[0].status, 'answer')
    assert.equal(body.items[0].refs[0].quote, '발표하기 · 담당 팀원4 · 진행 전')
  } finally {
    unstub()
  }
})

test('api/ta POST: unknown인데 근거가 붙어 오면 근거만 버리고 안내 글은 살린다', async () => {
  withEnv(BAZE)
  const msg = '자료에 발표 담당이 안 보여요. 담당을 정해 주세요.'
  const out = [{ id: 'q1', status: 'unknown', message: msg, refs: [{ id: 'task:t1', quote: '발표하기 · 담당 팀원4 · 진행 전' }] }]
  stubFetch(gwItems(out))
  try {
    const body = (await (await taApi.fetch(post(askReq()))).json()) as { items: Item[] }
    assert.equal(body.items[0].status, 'unknown')
    assert.equal(body.items[0].message, msg)
    assert.equal(body.items[0].refs.length, 0)
  } finally {
    unstub()
  }
})

test('api/ta POST: 글 안의 큰따옴표를 그대로 적은 깨진 JSON도 느슨히 읽는다', async () => {
  withEnv(BAZE)
  // message 안의 "팀원4"를 \"로 안 적어 JSON.parse가 막힌다. looseJson이 한 번 더 읽는다
  const broken = '{"items":[{"id":"q1","status":"answer","message":"발표는 "팀원4"님이에요.","refs":[{"id":"task:t1","quote":"발표하기 · 담당 팀원4 · 진행 전"}]}]}'
  stubFetch(gw(200, { choices: [{ message: { content: broken } }] }))
  try {
    const body = (await (await taApi.fetch(post(askReq()))).json()) as { items: Item[] }
    assert.equal(body.items[0].status, 'answer')
    assert.equal(body.items[0].refs.length, 1)
    assert.match(body.items[0].message, /팀원4/)
  } finally {
    unstub()
  }
})

test('api/ta POST: 항목 수가 안 맞으면(verify COUNT) 502', async () => {
  withEnv(BAZE)
  stubFetch(gwItems([]))
  try {
    assert.equal((await taApi.fetch(post(askReq()))).status, 502)
  } finally {
    unstub()
  }
})

test('api/ta POST: 게이트웨이 오류를 상태로 나눈다 (401→503, 402→503, 429→429, 500→502)', async () => {
  withEnv(BAZE)
  for (const [status, expect] of [[401, 503], [402, 503], [429, 429], [500, 502]] as const) {
    stubFetch(gw(status, { detail: { code: 'x' } }))
    try {
      assert.equal((await taApi.fetch(post(askReq()))).status, expect)
    } finally {
      unstub()
    }
  }
})

test('api/ta POST: 큰 본문 413, 다른 사이트 403, 열쇠 없으면 503', async () => {
  withEnv(BAZE)
  assert.equal((await taApi.fetch(post(askReq(), { 'content-length': '70000' }))).status, 413)
  assert.equal((await taApi.fetch(post(askReq(), { origin: 'http://evil.example' }))).status, 403)
  withEnv({})
  assert.equal((await taApi.fetch(post(askReq()))).status, 503)
})

test('api/ta POST: 한 곳에서 너무 많이 물으면 429', async () => {
  withEnv(BAZE)
  stubFetch(gwItems(okItems))
  try {
    const mine = { 'x-forwarded-for': '203.0.113.9' }
    for (let i = 0; i < 20; i++) assert.equal((await taApi.fetch(post(askReq(), mine))).status, 200)
    assert.equal((await taApi.fetch(post(askReq(), mine))).status, 429)
  } finally {
    unstub()
  }
})

test('api/ta POST: 보낸 글과 열쇠가 응답에 새지 않는다', async () => {
  withEnv(BAZE)
  stubFetch(gw(401, { detail: { code: 'bad', message: 'k-secret leaked?' } }))
  try {
    const text = await (await taApi.fetch(post(askReq()))).text()
    assert.equal(text.includes('k-secret'), false)
    assert.equal(text.includes('발표하기'), false)
  } finally {
    unstub()
  }
})

/* ---------------- transport: 브라우저가 보내기 전에 이름·연락처를 가린다 ---------------- */

const taTeam = [{ id: 'u', name: '김환' }, { id: 'b', name: '지원' }, { id: 'c', name: '알라노' }]
const taSnap = snap({
  userId: 'u',
  members: taTeam,
  brief: '축제 제안서를 씁니다.\n문의는 010-1234-5678로 합니다.',
  tasks: [task({ id: 't9', title: '발표 원고', role: 'present', doer: 'c', doerName: '알라노', turn: 'doer', day: '2027-01-02', after: [] })],
})

test('transport: ask를 AI로 보낼 때 실제 이름·전화번호가 몸통에 없다', async () => {
  ;(globalThis as { location?: unknown }).location = { protocol: 'https:' }
  let sent = ''
  const real = globalThis.fetch
  globalThis.fetch = (async (url: string | URL | Request, init: RequestInit = {}) => {
    if (init.method === 'POST') {
      sent = String(init.body)
      return { ok: true, status: 200, json: async () => ({ items: [{ id: 'q1', status: 'answer', message: '발표 원고는 팀원3님이 맡아요.', refs: [] }] }) } as Response
    }
    return { ok: true, status: 200, json: async () => ({ ready: true }) } as Response
  }) as unknown as typeof fetch
  try {
    const req = { v: 1 as const, requestId: '00000000-0000-4000-8000-000000000001', projectId: 'q7', revision: 'r1', mode: 'ask' as const, question: '발표 원고는 누가 맡아?' }
    const res = await runTa(taSnap, req, new AbortController().signal)
    assert.equal(res.by, 'ai')
    // 보낸 몸통에 실제 이름·전화번호가 없다 (팀원N으로 가려져 나간다)
    for (const leak of ['김환', '지원', '알라노', '010-1234-5678']) assert.equal(sent.includes(leak), false, `몸통에 ${leak}이 샜다`)
    assert.equal(sent.includes('팀원3'), true)
    // 받은 답의 팀원3은 원래 이름으로 되돌아온다
    assert.equal(res.env.items[0].message, '발표 원고는 알라노님이 맡아요.')
  } finally {
    globalThis.fetch = real
  }
})

test('transport: 보낼 미리보기(previewTa)가 실제로 보내는 가린 글과 같다', () => {
  const pv = previewTa(taSnap, { v: 1, requestId: 'x', projectId: 'q7', revision: 'r1', mode: 'ask', question: '발표 담당은?' })
  assert.ok(pv)
  const joined = [...pv!.targets, ...pv!.facts].map((e) => e.text).join('\n')
  for (const leak of ['김환', '지원', '알라노', '010-1234-5678']) assert.equal(joined.includes(leak), false)
})

test('draftFacts: 빈 줄을 건너뛰되 id는 글 칸의 실제 줄 번호다', () => {
  assert.deepEqual(draftFacts('첫 줄\n\n\n넷째 줄').map((x) => x.id), ['d1', 'd4'])
})

const reviewReq = (text: string) =>
  ({ v: 1 as const, requestId: 'x', projectId: 'q7', revision: 'r', mode: 'review' as const, target: { kind: 'final' as const }, source: { kind: 'draft' as const, text } })

test('transport: 500자가 넘는 초안 줄은 나눠 보내고 조각마다 500자 이하다', () => {
  const pv = previewTa(snap({ finalChecks: ['출처 2개 이상'] }), reviewReq('가'.repeat(700)))
  assert.ok(pv)
  assert.ok(pv!.facts.length >= 2)
  assert.ok(pv!.facts.every((f) => f.text.length <= 500))
})

test('transport: 12,000자가 넘는 초안은 AI에게 보내지 못한다(over)', () => {
  const huge = (`${'나'.repeat(100)}\n`).repeat(130) // 빈 줄 아닌 130줄 × 100자 = 13,000자
  const pv = previewTa(snap({ finalChecks: ['출처 2개 이상'] }), reviewReq(huge))
  assert.equal(pv!.over, true)
})

test('transport: 파일에서 센 것을 "파일에서 센 것" 자리로 함께 보낸다', () => {
  const pv = previewTa(snap({ finalChecks: ['발표자료 15장 이내'] }), { ...reviewReq('발표 초안'), fileFacts: ['슬라이드 12장'] })
  assert.ok(pv!.facts.some((f) => f.text.includes('슬라이드 12장')))
})

test('ask: 예상 질문·작업 나누기·토론 할 일은 그 기능으로 안내한다', () => {
  const sp = snap({ tasks: [task({ id: 't9', role: 'present', title: '발표하기' }), task({ id: 't1', title: '설문조사' })] })
  const q1 = askItems(sp, '예상 질문 받고 싶어')
  assert.match(q1[0].message, /예상 질문 받기/)
  assert.ok(q1[0].refs.some((r) => r.id === 'nav:mine'))
  const q2 = askItems(sp, '설문조사 작업 나눠줘')
  assert.match(q2[0].message, /나눠 달라고 하기/)
  const q3 = askItems(sp, '토론에서 할 일 뽑아줘')
  assert.match(q3[0].message, /할 일 뽑기/)
  assert.ok(q3[0].refs.some((r) => r.id === 'nav:chat'))
})
