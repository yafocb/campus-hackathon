// 실행: npx tsx --test tests/*.test.ts
// 날짜별 보기가 펼치는 주와 제목에 적는 수. 월말, 연말, 주의 첫날과 끝날에서 하루씩 밀리지 않는지 본다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calendarWeeks, loadOf, timeOf, weeksOf } from '../src/core/calendar'

const starts = (weeks: string[][]) => weeks.map((w) => w[0])
const due = (...days: string[]) => days.map((day) => ({ day, late: false }))

test('한 주는 월요일부터 일요일까지고, 달과 해가 바뀌어도 이어진다', () => {
  assert.deepEqual(weeksOf('2026-12-30', '2026-12-30'), [
    ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'],
  ])
  assert.deepEqual(starts(weeksOf('2026-12-28', '2027-01-03')), ['2026-12-28'], '월요일과 일요일은 같은 주')
  assert.deepEqual(starts(weeksOf('2026-12-27', '2026-12-28')), ['2026-12-21', '2026-12-28'], '일요일과 다음 날은 다른 주')
  assert.deepEqual(weeksOf('2028-02-29', '2028-02-29')[0].slice(0, 4), ['2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02'])
})

test('펼치는 주: 오늘부터 마지막 날짜까지. 앞서 끝낸 주는 접어 둔다', () => {
  const span = { done: ['2026-12-09', '2026-12-22'], left: ['2026-12-25', '2027-01-01'], marks: ['2027-01-02', '2027-01-05'], today: '2026-12-23' }
  const { past, weeks } = calendarWeeks(span)
  assert.deepEqual(starts(weeks), ['2026-12-21', '2026-12-28', '2027-01-04'])
  assert.deepEqual(starts(past), ['2026-12-07', '2026-12-14'])
  assert.deepEqual(starts(calendarWeeks({ ...span, done: ['2026-12-21'] }).past), [], '이번 주에 끝낸 것은 접지 않는다')
})

test('펼치는 주: 밀린 일이 있으면 그 주부터 보여 주고, 마감이 지나도 오늘은 빠지지 않는다', () => {
  const late = calendarWeeks({ done: [], left: ['2026-12-11', '2026-12-25'], marks: ['2026-12-27'], today: '2026-12-23' })
  assert.deepEqual(starts(late.weeks), ['2026-12-07', '2026-12-14', '2026-12-21'])
  const over = calendarWeeks({ done: ['2026-12-10'], left: [], marks: ['2026-12-12'], today: '2026-12-23' })
  assert.deepEqual(starts(over.weeks), ['2026-12-21'])
})

test('펼치는 주: 마친 프로젝트는 처음부터 끝까지 모두 보여 준다', () => {
  const { past, weeks } = calendarWeeks({ done: ['2026-11-23', '2026-12-09'], left: [], marks: ['2026-12-11'], today: '' })
  assert.deepEqual(starts(weeks), ['2026-11-23', '2026-11-30', '2026-12-07'])
  assert.deepEqual(past, [])
  assert.deepEqual(calendarWeeks({ done: [], left: [], marks: [], today: '' }), { past: [], weeks: [] })
})

test('제목: 늦은 일은 따로 세고, 이번 주 일요일까지만 이번 주로 센다', () => {
  const left = [{ day: '2026-12-21', late: true }, ...due('2026-12-22', '2026-12-23', '2026-12-27', '2026-12-28')]
  const load = loadOf(left, '2026-12-23')
  assert.equal(load.late, 1)
  assert.equal(load.week, 3, '앞 작업을 기다리다 지난 것도 이번 주에 끝낼 일이다')
  assert.equal(load.next, '2026-12-28')
  assert.equal(load.peak, undefined, '하루에 하나씩이면 몰린 날이 없다')
  assert.equal(loadOf(due('2026-12-28'), '2026-12-27').week, 0, '일요일에 다음 주 일을 이번 주라고 하지 않는다')
})

test('제목: 가장 많이 겹친 날을 고르고, 같으면 먼저 오는 날, 지난 날은 고르지 않는다', () => {
  const peak = (...days: string[]) => loadOf(due(...days), '2026-12-23').peak
  assert.deepEqual(peak('2026-12-27', '2026-12-27', '2027-01-01', '2027-01-01', '2027-01-01'), { day: '2027-01-01', count: 3 })
  assert.deepEqual(peak('2026-12-31', '2026-12-27', '2026-12-31', '2026-12-27'), { day: '2026-12-27', count: 2 })
  assert.deepEqual(peak('2026-12-23', '2026-12-23'), { day: '2026-12-23', count: 2 }, '오늘도 고른다')
  assert.equal(peak('2026-12-20', '2026-12-20', '2026-12-20'), undefined)
})

test('달력에 적는 시각: 제출은 그날 끝까지, 발표는 모르면 적지 않는다', () => {
  const at = (kind: 'final' | 'mid' | 'talk', time = '') => timeOf({ kind, day: '2026-12-27', time, evidence: '' })
  assert.deepEqual([at('final'), at('mid'), at('talk'), at('talk', '10:00')], ['23:59', '23:59', '', '10:00'])
})
