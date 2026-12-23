// 실행: npx tsx --test tests/team.test.ts
// 팀 작업실에서 "누구를 그릴지" 정하는 순수 계산(pickTeamPeers)을 본다. 접속·목록 맞춤·여러 기기·모르는 id.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pickTeamPeers, type PeerRow } from '../src/net/pickPeers'

const row = (id: string, uid: string | undefined, lastMoveAt = 0): PeerRow => ({ id, uid, lastMoveAt })

test('진짜 팀원 목록에 있는 uid만 그린다', () => {
  const team = new Set(['u-aaa', 'u-bbb'])
  const got = pickTeamPeers([row('c1', 'u-aaa'), row('c2', 'u-bbb')], team, 'u-me')
  assert.deepEqual([...got.entries()].sort(), [['c1', 'u-aaa'], ['c2', 'u-bbb']])
})

test('목록에 없는 id로 붙은 연결은 그리지 않는다 (규칙 위반·방금 들어와 아직 안 맞춰진 것 모두)', () => {
  const team = new Set(['u-aaa'])
  const got = pickTeamPeers([row('c1', 'u-aaa'), row('c2', 'u-stranger')], team, 'u-me')
  assert.deepEqual([...got.entries()], [['c1', 'u-aaa']])
})

test('목록이 맞춰지면(그 사람을 담으면) 그때 나타난다', () => {
  const before = pickTeamPeers([row('c2', 'u-new')], new Set(['u-aaa']), 'u-me')
  assert.equal(before.size, 0) // 아직 목록에 없어 안 보임
  const after = pickTeamPeers([row('c2', 'u-new')], new Set(['u-aaa', 'u-new']), 'u-me')
  assert.deepEqual([...after.entries()], [['c2', 'u-new']]) // 목록이 담은 순간 보임
})

test('uid가 없는 연결은 그리지 않는다 (섬에서 잘못 흘러온 것 등)', () => {
  const got = pickTeamPeers([row('c1', undefined), row('c2', 'u-aaa')], new Set(['u-aaa']), 'u-me')
  assert.deepEqual([...got.entries()], [['c2', 'u-aaa']])
})

test('내 uid는 뺀다 — 내 다른 기기가 내 화면에 따로 나오지 않는다', () => {
  const team = new Set(['u-me', 'u-aaa'])
  const got = pickTeamPeers([row('phone', 'u-me'), row('c1', 'u-aaa')], team, 'u-me')
  assert.deepEqual([...got.entries()], [['c1', 'u-aaa']]) // 내 폰(u-me)은 안 그림
})

test('한 사람이 여러 기기로 붙으면 마지막에 움직인 하나만 — 다른 사람에게는 한 명', () => {
  const team = new Set(['u-aaa'])
  const got = pickTeamPeers([row('pc', 'u-aaa', 100), row('phone', 'u-aaa', 300)], team, 'u-me')
  assert.equal(got.size, 1)
  assert.equal(got.get('phone'), 'u-aaa') // 더 최근에 움직인 phone을 보여 준다
  assert.equal(got.get('pc'), undefined)
})

test('여러 기기 중복을 묶은 뒤에도 다른 팀원은 그대로 그린다', () => {
  const team = new Set(['u-aaa', 'u-bbb'])
  const got = pickTeamPeers(
    [row('pc', 'u-aaa', 100), row('phone', 'u-aaa', 300), row('c-b', 'u-bbb', 50)],
    team,
    'u-me',
  )
  assert.equal(got.size, 2)
  assert.equal(got.get('phone'), 'u-aaa')
  assert.equal(got.get('c-b'), 'u-bbb')
})
