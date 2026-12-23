// 실행: npx tsx --test tests/*.test.ts
// 달력 파일. 다른 앱이 읽는 파일이라 한 글자만 어긋나도 열리지 않는다. 접기, 시각, 월말을 특히 본다.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { buildIcs, icsEvents, icsName, type IcsEvent } from '../src/core/ics'
import { SAMPLE_BRIEF } from '../src/core/sample'
import { makeProject } from '../src/state/demo'
import { acceptTask, submitTask } from '../src/state/project'
import { allTasks, lookAs, quest, reviewers, state, todos, turn } from '../src/state/store'

const NOW = Date.parse('2026-12-23T18:00:00+09:00')
const event = (over: Partial<IcsEvent> = {}): IcsEvent => ({ uid: 'q1-t1', title: '보고서 초안', note: '', day: '2026-12-27', time: '', ...over })
const unfold = (ics: string) => ics.replaceAll('\r\n ', '').split('\r\n')
/** 한 일정의 줄. 알림 안의 줄은 뺀다 */
const linesOf = (over: Partial<IcsEvent>) => unfold(buildIcs([event(over)], NOW).replace(/BEGIN:VALARM[\s\S]*?END:VALARM\r\n/g, ''))
const value = (over: Partial<IcsEvent>, name: string) => linesOf(over).find((l) => l.startsWith(name))?.slice(name.length)
const triggers = (over: Partial<IcsEvent>) => unfold(buildIcs([event(over)], NOW)).filter((l) => l.startsWith('TRIGGER:')).map((l) => l.slice(8))

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: NOW })
  lookAs('m1')
})
afterEach(() => mock.timers.reset())

test('달력 파일: 줄은 모두 CRLF로 끝나고, 75바이트를 넘지 않고, 한글이 중간에 잘리지 않는다', () => {
  const title = '지역 축제 담당자 인터뷰 질문을 미리 정리해서 팀 전체가 한 번씩 읽어 보고 고친 다음 메일로 보내 두기 🎪🎪🎪'
  const note = '가나다라마바사아자차카타파하 '.repeat(12).trim()
  const ics = buildIcs([event({ title, note }), event({ uid: 'q1-t2', title: 'A'.repeat(200) })], NOW)
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n') && ics.endsWith('END:VCALENDAR\r\n'))
  assert.ok(!/[^\r]\n|\r[^\n]/.test(ics), '줄 끝이 섞이지 않는다')

  const raw = ics.split('\r\n')
  const strict = new TextDecoder('utf-8', { fatal: true })
  for (const line of raw) {
    const bytes = new TextEncoder().encode(line)
    assert.ok(bytes.length <= 75, `${bytes.length}바이트: ${line}`)
    assert.equal(strict.decode(bytes), line, '그림 글자도 반으로 나뉘지 않는다')
  }
  assert.ok(raw.some((l) => l.startsWith(' ')), '긴 줄은 접힌다')
  // 펴면 처음 적은 글자 그대로다
  assert.ok(unfold(ics).includes(`SUMMARY:${title}`))
  assert.ok(unfold(ics).includes(`DESCRIPTION:${note}`))
  assert.ok(unfold(ics).includes(`SUMMARY:${'A'.repeat(200)}`))
})

test('달력 파일: 딱 75바이트는 접지 않고, 한 글자라도 넘으면 접는다', () => {
  const at = (n: number) => buildIcs([event({ title: 'a'.repeat(n) })], NOW).split('\r\n').filter((l) => l.startsWith('SUMMARY:'))[0]
  assert.equal(at(67).length, 75)
  assert.equal(at(68).length, 75)
  assert.ok(buildIcs([event({ title: 'a'.repeat(68) })], NOW).includes(`SUMMARY:${'a'.repeat(67)}\r\n a\r\n`))
})

test('달력 파일: 쉼표, 쌍반점, 역슬래시, 줄바꿈이 다른 뜻으로 읽히지 않는다', () => {
  assert.equal(value({ title: 'PPT, 원고; 정리\\끝' }, 'SUMMARY:'), 'PPT\\, 원고\\; 정리\\\\끝')
  assert.equal(value({ note: '첫 줄\n둘째 줄\r\n셋째\t줄' }, 'DESCRIPTION:'), '첫 줄\\n둘째 줄\\n셋째 줄')
  // 제목에 줄을 넣어 다른 일정을 끼워 넣을 수 없다
  const trick = unfold(buildIcs([event({ title: '끝\r\nEND:VEVENT\r\nBEGIN:VEVENT' })], NOW))
  assert.equal(trick.filter((l) => l === 'BEGIN:VEVENT').length, 1)
})

test('달력 파일: 한국 시각을 세계 표준시로 바꾼다. 해가 바뀌는 밤에도 맞는다', () => {
  const at = (day: string, time: string) => [value({ day, time }, 'DTSTART:'), value({ day, time }, 'DTEND:')]
  assert.deepEqual(at('2026-12-27', '18:00'), ['20261227T090000Z', '20261227T090100Z'])
  assert.deepEqual(at('2027-01-01', '00:30'), ['20261231T153000Z', '20261231T153100Z'])
  assert.deepEqual(at('2026-12-31', '23:59'), ['20261231T145900Z', '20261231T150000Z'], '밤 11시 59분 마감이 다음 날까지 걸치지 않는다')
  assert.equal(value({}, 'DTSTAMP:'), '20261223T090000Z')
})

test('달력 파일: 작업은 하루 종일이고, 월말과 2월에도 끝나는 날이 맞다', () => {
  const ends = (day: string) => [value({ day }, 'DTSTART;VALUE=DATE:'), value({ day }, 'DTEND;VALUE=DATE:')]
  assert.deepEqual(ends('2026-12-31'), ['20261231', '20270101'])
  assert.deepEqual(ends('2027-02-28'), ['20270228', '20270301'])
  assert.deepEqual(ends('2028-02-28'), ['20280228', '20280229'])
})

test('달력 파일: 작업은 하루 전 아침 9시, 제출과 발표는 하루 전과 2시간 전에 알린다', () => {
  assert.deepEqual(triggers({}), ['-PT15H']) // 그날 0시에서 15시간 앞이 전날 9시다
  assert.deepEqual(triggers({ time: '18:00' }), ['-P1D', '-PT2H'])
})

test('내 달력에 넣을 것: 내가 아직 올리지 않은 작업과 남은 날짜만 담는다', () => {
  makeProject('지역 축제', SAMPLE_BRIEF, { due: 10, time: '18:00', talk: 13 })
  const q = quest()
  q.project.dates.push({ kind: 'mid', day: '2026-12-22', time: '', evidence: '' }, { kind: 'mid', day: '2026-12-30', time: '', evidence: '' }, { kind: '', day: '2026-12-29', time: '', evidence: '' })
  const list = () => icsEvents(q, 'm1', '2026-12-23')
  const mine = todos('m1').filter((t) => t.quest === q)
  assert.ok(mine.length)
  assert.deepEqual(list().filter((e) => !e.time).map((e) => [e.title, e.day]).sort(), mine.map((t) => [`${t.task.title} · 지역 축제`, t.day]).sort())
  assert.deepEqual(list().filter((e) => e.time).map((e) => [e.title, e.day, e.time]), [
    ['최종 제출 · 지역 축제', '2027-01-02', '18:00'], ['발표 · 지역 축제', '2027-01-05', '10:00'], ['중간 일정 · 지역 축제', '2026-12-30', '23:59'],
  ], '지난 날짜와 무엇인지 정하지 않은 날짜는 뺀다')

  // 올린 작업은 내가 더 할 일이 없으니 빠진다. 확인이 끝나도 마찬가지다
  const first = allTasks().find((t) => turn(t.id).kind === 'doer' && t.ownerId === 'm1') ?? mine[0].task
  submitTask(first.id, { memo: '다 했어요' })
  assert.ok(!list().some((e) => e.uid.endsWith(first.id)))
  lookAs(reviewers(first.id)[0])
  acceptTask(first.id)
  assert.equal(list().filter((e) => !e.time).length, mine.length - 1)
})

test('내 달력에 넣을 것: 시각을 모르는 발표는 하루 종일로 넣고, 지난 목표일도 빠뜨리지 않는다', () => {
  makeProject('지역 축제', SAMPLE_BRIEF, { talk: 20 })
  const q = quest()
  q.project.dates.find((d) => d.kind === 'talk')!.time = ''
  const talk = icsEvents(q, 'm1', '2026-12-23').find((e) => e.title.startsWith('발표 ·'))!
  assert.equal(talk.time, '')
  assert.deepEqual(triggers(talk), ['-PT15H'])
  assert.equal(icsEvents(q, 'm1', '2027-03-01').length, todos('m1').filter((t) => t.quest === q).length, '날짜는 모두 지났고 내 작업만 남는다')
})

test('내 달력에 넣을 것: 다시 받아도 같은 일정이고, 날짜가 바뀌면 새것이 이긴다', () => {
  makeProject('지역 축제', SAMPLE_BRIEF, { due: 10, talk: 13 })
  const pick = (ics: string, name: string) => unfold(ics).filter((l) => l.startsWith(name)).map((l) => l.slice(name.length))
  const before = buildIcs(icsEvents(quest(), 'm1', '2026-12-23'), NOW)
  const ids = pick(before, 'UID:')
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) assert.match(id, /^\S+@mogakteample$/)

  mock.timers.tick(3_600_000)
  state.project.dates.find((d) => d.kind === 'final')!.day = '2027-01-01'
  const after = buildIcs(icsEvents(quest(), 'm1', '2026-12-23'))
  assert.deepEqual(pick(after, 'UID:'), ids)
  assert.ok(Number(pick(after, 'SEQUENCE:')[0]) > Number(pick(before, 'SEQUENCE:')[0]))
})

test('달력 파일 이름: 프로젝트 이름을 그대로 쓰되 파일에 쓸 수 없는 글자는 뺀다', () => {
  assert.equal(icsName('지역 축제 활성화 제안'), '모각팀플 지역 축제 활성화 제안.ics')
  assert.equal(icsName('A/B: "2팀" <최종>?'), '모각팀플 A B 2팀 최종.ics')
})
