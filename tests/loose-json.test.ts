// 실행: npx tsx --test tests/*.test.ts
// AI가 글 안의 큰따옴표를 \"로 적지 않아도 답을 읽는지, 그러다 틀린 답이나 잘린 답까지 받아들이지는 않는지 본다.
import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { readChat } from '../src/ai/chat'
import { askWhy } from '../src/ai/why'
import { jsonIn } from '../src/core/brief'
import { readLooks } from '../src/core/check'
import prompt from '../src/core/prompt.json' with { type: 'json' }

afterEach(() => mock.reset())

test('답 읽기: 글 안의 따옴표와 줄바꿈을 잘못 적은 답도 읽는다', () => {
  const cases: [string, unknown][] = [
    ['{"answer":"팀원 1이 "자료 조사 1"을 맡아요."}', { answer: '팀원 1이 "자료 조사 1"을 맡아요.' }],
    ['{"answer":"작업 아래의 "이 일은 못 하겠어요""}', { answer: '작업 아래의 "이 일은 못 하겠어요"' }],
    ['{"answer":"본인은 "설문", "보고서"를 맡아요. "네": 라고 했어요"}', { answer: '본인은 "설문", "보고서"를 맡아요. "네": 라고 했어요' }],
    ['```json\n{"answer":"첫 줄이에요.\n둘째 줄이에요."}\n```', { answer: '첫 줄이에요.\n둘째 줄이에요.' }],
    ['{"why":"화면이 5" 이상이에요","n":[1, -2.5, true, null],"checks":["10쪽 "안팎"","인용 표시"],}', { why: '화면이 5" 이상이에요', n: [1, -2.5, true, null], checks: ['10쪽 "안팎"', '인용 표시'] }],
    ['[참고] {"answer":"그 일은 "본인"이 맡아요"} 끝', { answer: '그 일은 "본인"이 맡아요' }],
    // 스스로 고쳐 적었으면 마지막 것
    ['{"answer":"처음 "가"예요"} 다시 적으면 {"answer":"나중 "나"예요"}', { answer: '나중 "나"예요' }],
    ['{"answer":"\\u0041\\n\\\'작은\' "큰""}', { answer: 'A\n\'작은\' "큰"' }],
  ]
  for (const [answer, value] of cases) assert.deepEqual(jsonIn(answer), value, answer)
})

test('답 읽기: 바르게 적은 답은 그대로 읽고, 잘린 답과 JSON이 없는 답은 받지 않는다', () => {
  assert.deepEqual(jsonIn('{"answer":"바른 \\"따옴표\\" 답"}'), { answer: '바른 "따옴표" 답' })
  // 바르게 적은 것이 있으면 잘못 적은 것은 보지 않는다
  assert.deepEqual(jsonIn('{"answer":"틀린 "답"이에요"} {"answer":"바른 답"}'), { answer: '바른 답' })
  // 안쪽의 온전한 묶음만 골라서 답인 척하지 않는다
  for (const cut of ['{"tasks":[{"title":"가 "나" 다","kind":"quick"},{"title":"잘린', '{"answer":"끝나지 "않은"', '그런 답은 없어요', '[1] 답이 없어요', '{답: 없음}'])
    assert.throws(() => jsonIn(cut), SyntaxError, cut)
})

test('답 읽기: 아주 길거나 괄호가 겹겹인 답에서도 멈추지 않는다', () => {
  const start = performance.now()
  for (const odd of [`{"answer":"${'"가" '.repeat(20_000)}`, '['.repeat(100_000), '{"a":'.repeat(5_000), '{"a":"b" c'.repeat(5_000)]) assert.throws(() => jsonIn(odd))
  assert.ok(performance.now() - start < 3000)
})

test('따옴표를 잘못 적은 답을 네 가지 일에서도 읽는다', async () => {
  const facts = { 나: { '내 몫': '10점' } }
  let asked = 0
  mock.method(globalThis, 'fetch', async () => {
    asked++
    return Response.json({ ok: true, answer: '{"answer":"몫은 10점이에요. "보고서 초안"은 맞아서 맡았어요."}' })
  })
  assert.equal(await askWhy('왜 저예요?', facts), '몫은 10점이에요. "보고서 초안"은 맞아서 맡았어요.')
  assert.equal(asked, 1, '다시 묻지 않는다')

  assert.deepEqual(readLooks('{"checks":[{"n":1,"why":"제목에 "최종"이라고 적혀 있어요.","found":"yes"}]}', 1), [{ found: 'yes', why: '제목에 "최종"이라고 적혀 있어요.' }])
  const { tasks } = readChat('{"tasks":[{"title":"강의실 예약하기","kind":"quick","role":"pm","quote":"그럼 "큰 강의실"로 예약해야 돼요"}],"decisions":[]}', [{ who: '팀원 1', text: '그럼 "큰 강의실"로 예약해야 돼요' }], [{ name: '환' }], [])
  assert.deepEqual(tasks.map((t) => [t.title, t.hours]), [['강의실 예약하기', 1]])
})

test('요청문: 새로 물을 때는 글 안에 작은따옴표를 쓰게 한다', () => {
  for (const kind of ['why', 'split', 'questions', 'chat'] as const) assert.match(prompt[kind].rules.join('\n'), /큰따옴표 대신 작은따옴표/)
  // 안내문의 근거 문장은 따옴표까지 그대로 옮겨야 한다
  assert.doesNotMatch(prompt.brief.rules.join('\n'), /작은따옴표/)
})
