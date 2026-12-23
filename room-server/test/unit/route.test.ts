import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { realmOf } from '../../src/origin.ts'
import { parseRoute, roomName } from '../../src/route.ts'
import type { Env } from '../../src/env.ts'

// 실제 배포와 같은 설정값 (wrangler.jsonc의 vars)
const env = {
  ALLOWED_ORIGINS: 'https://campus-hackathon-wine.vercel.app',
  PREVIEW_ORIGIN_RE: '^https://campus-hackathon-[a-z0-9-]+-campus-hackathon\\.vercel\\.app$',
  ISLAND_CAP: '30',
  TEAM_CAP: '7',
  MAX_ISLANDS: '50',
} as unknown as Env

const PROD = 'https://campus-hackathon-wine.vercel.app'
const PREVIEW = 'https://campus-hackathon-abc123-campus-hackathon.vercel.app'

test('realmOf: 실제 사이트만 prod', () => {
  assert.equal(realmOf(PROD, env), 'prod')
})

test('realmOf: localhost은 포트와 상관없이 test', () => {
  assert.equal(realmOf('http://localhost:5173', env), 'test')
  assert.equal(realmOf('http://localhost:4321', env), 'test')
  assert.equal(realmOf('http://127.0.0.1:5173', env), 'test')
  assert.equal(realmOf('http://[::1]:5173', env), 'test')
})

test('realmOf: Vercel 프리뷰는 test', () => {
  assert.equal(realmOf(PREVIEW, env), 'test')
})

test('realmOf: 허용하지 않은 주소와 빈 Origin은 null', () => {
  assert.equal(realmOf('https://evil.example.com', env), null)
  assert.equal(realmOf('https://campus-hackathon-wine.vercel.app.evil.com', env), null)
  assert.equal(realmOf(null, env), null)
  assert.equal(realmOf('', env), null)
  assert.equal(realmOf('not a url', env), null)
})

test('방 이름: 실제 사이트(prod)는 지금까지 쓰던 이름 그대로', () => {
  assert.equal(roomName(parseRoute('/island', env)!, 'prod'), 'island-v2-1')
  assert.equal(roomName(parseRoute('/island/3', env)!, 'prod'), 'island-v2-3')
  assert.equal(roomName(parseRoute('/team/ABC234', env)!, 'prod'), 'team-v2-ABC234')
})

test('방 이름: 같은 경로라도 prod와 test는 다른 방 → 서로 안 보인다', () => {
  for (const path of ['/island', '/island/2', '/team/ABC234']) {
    const route = parseRoute(path, env)!
    assert.notEqual(roomName(route, 'prod'), roomName(route, 'test'), `${path}에서 prod/test가 같은 방이면 안 된다`)
  }
})

test('방 이름: 같은 구역·같은 경로는 같은 방 → 서로 보인다', () => {
  // 실제 사이트 두 창
  assert.equal(roomName(parseRoute('/island', env)!, 'prod'), roomName(parseRoute('/island', env)!, 'prod'))
  // localhost 두 창
  assert.equal(roomName(parseRoute('/island', env)!, 'test'), roomName(parseRoute('/island', env)!, 'test'))
  // localhost와 프리뷰는 둘 다 test 구역이라 같은 시험용 방에서 만난다
  assert.equal(realmOf('http://localhost:5173', env), realmOf(PREVIEW, env))
})

test('parseRoute: 잘못된 경로는 null', () => {
  assert.equal(parseRoute('/', env), null)
  assert.equal(parseRoute('/island/0', env), null)
  assert.equal(parseRoute('/island/51', env), null) // MAX_ISLANDS=50
  assert.equal(parseRoute('/island/1/2', env), null)
  assert.equal(parseRoute('/team/abc', env), null) // 소문자/길이 안 맞음
  assert.equal(parseRoute('/team/ABCDEF/x', env), null)
  assert.equal(parseRoute('/nope', env), null)
})
