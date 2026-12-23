import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emoteUntil, EMOTE_MS } from '../src/net/roomNet'

// 받은 감정표현의 사라질 시각은 반드시 벽시계(Date.now)로 적어야 한다.
// 이름표(tags.ts)·포즈(space.ts)·로컬 emotes 표(growth.ts)가 모두 Date.now로 견주기 때문이다.
// performance.now로 적으면 값이 훨씬 작아(페이지 열린 뒤 ms) 받자마자 "이미 지남"이 되어 화면에 안 뜬다.
test('emoteUntil: 주어진 때 + EMOTE_MS', () => {
  assert.equal(emoteUntil(1000), 1000 + EMOTE_MS)
  assert.equal(emoteUntil(0), EMOTE_MS)
})

test('emoteUntil(): 벽시계(Date.now) 값이다 — performance.now면 실패한다', () => {
  const now = Date.now()
  const u = emoteUntil()
  // Date.now 근방이어야 한다. performance.now()+EMOTE_MS였다면 1e9보다 작아 이 단언에서 실패한다.
  assert.ok(u > now - 50, 'emoteUntil()이 Date.now 근방이 아니다(벽시계가 아니면 화면에 안 뜬다)')
  assert.ok(u <= now + EMOTE_MS + 50)
})
