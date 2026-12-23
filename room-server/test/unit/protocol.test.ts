// 실행: npm test  (node --import tsx --test test/unit/*.test.ts)
// 메시지 형식 검사 함수들이 이상한 입력을 제대로 걸러내는지 본다. 서버와 앱이 같이 쓰는 코드다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { byteLength, cleanLook, cleanMove, cleanNick, cleanUid, INVITE_RE, isEmote, LIMITS, PROTOCOL_VERSION } from '../../../room-client/protocol.ts'

test('버전 번호가 있다', () => {
  assert.equal(typeof PROTOCOL_VERSION, 'number')
})

test('닉네임: 길이와 제어 문자', () => {
  assert.equal(cleanNick('김환'), '김환')
  assert.equal(cleanNick('  김환  '), '김환') // 양끝 공백 제거
  assert.equal(cleanNick('a\u0000b\u0007c'), 'abc') // 제어 문자 제거
  assert.equal(cleanNick(''), null)
  assert.equal(cleanNick('   '), null)
  assert.equal(cleanNick('\u0000\u0001'), null) // 제어 문자뿐이면 빈 값
  assert.equal(cleanNick('a'.repeat(LIMITS.NICK_MAX)), 'a'.repeat(LIMITS.NICK_MAX))
  assert.equal(cleanNick('a'.repeat(LIMITS.NICK_MAX + 1)), null) // 너무 김
  assert.equal(cleanNick(123), null)
  assert.equal(cleanNick(null), null)
})

test('겉모습: suit는 필수, color/badge/doll은 선택', () => {
  assert.deepEqual(cleanLook({ suit: 'varsity' }), { suit: 'varsity' })
  assert.deepEqual(cleanLook({ suit: 'elf', color: 'sky', badge: 'star' }), { suit: 'elf', color: 'sky', badge: 'star' })
  assert.deepEqual(cleanLook({ suit: 'elf', doll: ['top-01', 'hair-02'] }), { suit: 'elf', doll: ['top-01', 'hair-02'] })
  assert.equal(cleanLook({}), null) // suit 없음
  assert.equal(cleanLook({ suit: '' }), null)
  assert.equal(cleanLook({ suit: 'A B' }), null) // 허용하지 않는 글자(공백)
  assert.equal(cleanLook({ suit: '<script>' }), null)
  assert.equal(cleanLook({ suit: 'x'.repeat(LIMITS.ID_MAX + 1) }), null) // id 너무 김
  assert.equal(cleanLook({ suit: 'elf', doll: new Array(LIMITS.DOLL_MAX + 1).fill('a') }), null) // 파츠 너무 많음
  assert.equal(cleanLook({ suit: 'elf', doll: ['ok', 'has space'] }), null)
  assert.equal(cleanLook('varsity'), null)
})

test('이동: 유한한 숫자와 동작 이름만', () => {
  assert.deepEqual(cleanMove({ x: 1, y: 2, dir: 0.5, a: 'walk' }), { x: 1, y: 2, dir: 0.5, a: 'walk' })
  assert.deepEqual(cleanMove({ x: -3, y: 4, dir: -1, a: 'idle' }), { x: -3, y: 4, dir: -1, a: 'idle' })
  assert.equal(cleanMove({ x: Infinity, y: 0, dir: 0, a: 'walk' }), null)
  assert.equal(cleanMove({ x: NaN, y: 0, dir: 0, a: 'walk' }), null)
  assert.equal(cleanMove({ x: LIMITS.COORD_MAX + 1, y: 0, dir: 0, a: 'walk' }), null) // 범위 밖
  assert.equal(cleanMove({ x: 0, y: 0, dir: LIMITS.DIR_MAX + 1, a: 'walk' }), null)
  assert.equal(cleanMove({ x: 0, y: 0, dir: 0, a: 'fly' }), null) // 없는 동작
  assert.equal(cleanMove({ x: '0', y: 0, dir: 0, a: 'walk' }), null)
  assert.equal(cleanMove(null), null)
})

test('감정표현: main의 네 가지만', () => {
  assert.ok(isEmote('👋'))
  assert.ok(isEmote('☕'))
  assert.equal(isEmote('🔥'), false)
  assert.equal(isEmote('wave'), false)
})

test('초대 코드 형식: main이 만드는 6자리', () => {
  assert.ok(INVITE_RE.test('ABCD23'))
  assert.equal(INVITE_RE.test('ABC012'), false) // 0,1 은 쓰지 않는다
  assert.equal(INVITE_RE.test('abcd23'), false) // 소문자 아님
  assert.equal(INVITE_RE.test('ABCDE'), false) // 5자리
})

test('팀원 id(uid): 팀 방 선택 칸. 없거나 형식이 틀리면 undefined(입장은 막지 않는다)', () => {
  assert.equal(cleanUid('u-0a1b2c3d4e5f'), 'u-0a1b2c3d4e5f') // 진짜 팀원 id 형태
  assert.equal(cleanUid('m1'), 'm1') // 가상 팀원 id도 글자 규칙 안에 든다
  assert.equal(cleanUid(undefined), undefined) // 섬에서는 아예 안 보낸다
  assert.equal(cleanUid(null), undefined)
  assert.equal(cleanUid(''), undefined)
  assert.equal(cleanUid('<script>'), undefined) // 허용하지 않는 글자
  assert.equal(cleanUid('has space'), undefined)
  assert.equal(cleanUid('x'.repeat(LIMITS.ID_MAX + 1)), undefined) // 너무 김
  assert.equal(cleanUid(123), undefined)
})

test('바이트 길이는 UTF-8 기준', () => {
  assert.equal(byteLength('abc'), 3)
  assert.equal(byteLength('가'), 3) // 한글 한 글자 3바이트
})
