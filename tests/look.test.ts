// 실행: npx tsx --test tests/*.test.ts
// 보이는 모습: 밝은 화면과 글자 대비, 둘러보기용 예시 표시, 퍼센트의 근거로 적는 시간.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { hoursOf } from '../src/core/progress'
import { SAMPLE_BRIEF } from '../src/core/sample'
import { demoDay, makeProject, seedDemo } from '../src/state/demo'
import { pickTheme, themeFor, themePicked } from '../src/state/prefs'
import { dropExamples, newProject, readBrief, removeProject, startEmpty } from '../src/state/project'
import { lookAs, openProject, overallProgress, quest, startedQuests, state } from '../src/state/store'
import { clearText, closeNote, noteText } from '../src/ui/demoNote'

beforeEach(() => {
  lookAs('m1')
  startEmpty()
})

/* ---------------- 밝은 화면 ---------------- */

test('밝은 화면: 고르기 전에는 어둡고, 고르면 기억하며, 3D 공간과 지도는 늘 어둡다', () => {
  assert.equal(themePicked(), 'dark')
  pickTheme('light')
  for (const screen of ['login', 'home', 'project', 'landing', 'brief', 'survey', 'game', 'assign'] as const) assert.equal(themeFor(screen), 'light', screen)
  for (const screen of ['campus', 'workspace'] as const) assert.equal(themeFor(screen), 'dark', screen)
  pickTheme('dark')
  assert.equal(themeFor('home'), 'dark')
})

type Rgb = [number, number, number]
type Tokens = Record<string, string>

const css = (name: string) => readFileSync(new URL(`../src/ui/${name}.css`, import.meta.url), 'utf8')
const tokensIn = (text: string, head: string): Tokens => {
  const at = text.indexOf(`${head} {`)
  assert.ok(at >= 0, `${head} 자리를 찾지 못함`)
  return Object.fromEntries([...text.slice(at, text.indexOf('}', at)).matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
}
const DARK = tokensIn(css('theme'), ':root')
const LIGHT: Tokens = { ...DARK, ...tokensIn(css('light'), ":root[data-theme='light']") }

/** 비치는 색은 바탕과 섞어서 읽는다 */
const colorOf = (value: string, under: Rgb = [0, 0, 0]): Rgb => {
  const hex = value.match(/^#([\da-f]{6})$/i)?.[1]
  if (hex) return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
  const [r, g, b, a] = value.match(/^rgba\(([^)]+)\)$/)![1].split(',').map(Number)
  return [r, g, b].map((v, i) => v * a + under[i] * (1 - a)) as Rgb
}
const light = (c: Rgb) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: Rgb, b: Rgb) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05)

test('색: 어두운 화면에 쓰는 색마다 밝은 화면의 값도 정해 두었다', () => {
  const own = tokensIn(css('light'), ":root[data-theme='light']")
  for (const [name, value] of Object.entries(DARK)) if (/^(#|rgba)/.test(value)) assert.ok(own[name], `light.css에 --${name}이 없다`)
  for (const name of Object.keys(own)) assert.ok(DARK[name], `theme.css에 --${name}이 없다`)
})

test('색: 글자는 두 화면 모두에서, 놓일 수 있는 바탕마다 4.5:1을 넘는다', () => {
  for (const [look, t] of [['어두운 화면', DARK], ['밝은 화면', LIGHT]] as const) {
    const panel = colorOf(t.panel)
    const check = (text: string, back: string, under = panel) =>
      assert.ok(contrast(colorOf(t[text]), colorOf(t[back], under)) >= 4.5, `${look}: --${back} 위의 --${text} ${contrast(colorOf(t[text]), colorOf(t[back], under)).toFixed(2)}`)
    for (const text of ['text', 'muted', 'cream', 'mint', 'amber', 'rose', 'blue', 'violet']) for (const back of ['bg', 'panel', 'row', 'well', 'tint', 'mint-soft', 'amber-soft']) check(text, back)
    for (const name of ['mint', 'amber', 'rose', 'blue', 'violet']) check(`on-${name}`, name)
    check('amber-text', 'amber-soft')
    check('rose-text', 'rose-soft')
    check('hint', 'field')
    check('cream', 'btn')
    check('cream', 'btn-hover')
    check('on-mint', 'primary-hover')
    check('cream', 'raised-on')
    check('text', 'raised')
  }
})

test('색: 진척도 칸은 두 화면 모두에서 글자와 상태 기호가 읽힌다', () => {
  const cells = (text: string, head: string) => Object.fromEntries([...text.matchAll(new RegExp(`^${head}\\.ph-(\\w+) \\{([^}]+)\\}`, 'gm'))].map((m) => [m[1], tokensIn(`x {${m[2]}}`, 'x')]))
  const dark = cells(css('progress'), '')
  const bright = cells(css('light'), "\\[data-theme='light'\\] ")
  for (const [look, t, over] of [['어두운 화면', DARK, {}], ['밝은 화면', LIGHT, bright]] as const)
    for (const name of ['done', 'review', 'late', 'now', 'open', 'next']) {
      const own: Tokens = { ...dark[name], ...(over as Record<string, Tokens>)[name] }
      const read = (value: string) => colorOf(value.startsWith('var') ? t[value.slice(6, -1)] : value)
      assert.ok(contrast(colorOf(t.text), read(own.cell)) >= 4.5, `${look} ${name} 칸의 글자`)
      if (name === 'next') assert.ok(contrast(read(own.c), read(own.cell)) >= 3, `${look} ${name} 칸의 빈 네모`)
      else assert.ok(contrast(read(own.on), read(own.c)) >= 4.5, `${look} ${name} 기호`)
    }
})

test('글꼴: 픽셀 글꼴은 가운뎃점처럼 잘못 그려진 부호를 맡지 않는다', () => {
  const file = readFileSync(new URL('../src/assets/pixelroborobo.css', import.meta.url), 'utf8')
  const ranges = file.match(/unicode-range: ([^;]+);/)![1].split(', ').map((r) => r.slice(2).split('-').map((x) => parseInt(x, 16)))
  const has = (c: string) => ranges.some(([from, to = from]) => c.codePointAt(0)! >= from && c.codePointAt(0)! <= to)
  for (const c of '·+*`★‘’“”"\'') assert.equal(has(c), false, c)
  for (const c of '가힣ㅇAz09 !?%,.-/:()~') assert.equal(has(c), true, c)
})

/* ---------------- 둘러보기용 예시 ---------------- */

test('예시: 처음 채운 세 개에만 표시가 붙고, 직접 만든 프로젝트에는 붙지 않는다', () => {
  makeProject('직접 만든 과제', SAMPLE_BRIEF)
  assert.equal(quest().demo, undefined)
  assert.equal(noteText(), '')
  seedDemo()
  assert.deepEqual(startedQuests().filter((q) => q.demo).map((q) => q.project.name), ['교양 홍보 영상', '캡스톤 중간발표', '지역 축제 활성화 제안'])
  assert.match(noteText(), /‘예시’가 붙은 프로젝트/)
})

test('예시 안내: 닫으면 하나를 지워도 다시 뜨지 않고, 예시를 새로 채우면 다시 알린다', () => {
  seedDemo()
  assert.match(noteText(), /지금 보이는 프로젝트는 둘러보기용 예시예요/)
  closeNote()
  assert.equal(noteText(), '')
  openProject(startedQuests().find((q) => q.finishedAt)!.id)
  removeProject()
  assert.equal(startedQuests().length, 2)
  assert.equal(noteText(), '')
  startEmpty()
  assert.equal(noteText(), '')
  seedDemo()
  assert.notEqual(noteText(), '')
})

test('예시 지우기: 직접 만든 프로젝트가 있으면 예시만 지운다', () => {
  seedDemo()
  assert.doesNotMatch(clearText(), /직접 만든/)
  newProject()
  assert.doesNotMatch(clearText(), /직접 만든/, '아직 아무것도 적지 않은 것은 세지 않는다')
  readBrief(SAMPLE_BRIEF)
  assert.match(clearText(), /예시 프로젝트 3개를 지울까요\? 직접 만든 프로젝트 1개와 .* 그대로 남아요/)
  const mine = quest().id
  dropExamples()
  assert.deepEqual(state.quests.map((q) => q.id), [mine])
  assert.equal(quest().id, mine)
  assert.equal(noteText(), '')
})

test('예시: 표시가 없던 예전 저장 내용도 그대로 열린다', () => {
  seedDemo()
  state.quests = JSON.parse(JSON.stringify(state.quests, (key, value) => (key === 'demo' ? undefined : value)))
  assert.equal(startedQuests().length, 3)
  assert.equal(noteText(), '')
})

/* ---------------- 퍼센트의 근거 ---------------- */

test('퍼센트의 근거: 함께 적는 두 시간을 나누면 퍼센트가 된다', () => {
  seedDemo()
  for (const q of startedQuests()) {
    const { done, all } = hoursOf(q.plan.tasks, q.plan.works)
    assert.equal(done / all, overallProgress(q), q.project.name)
  }
  makeProject('지역 축제', SAMPLE_BRIEF)
  assert.deepEqual(hoursOf(quest().plan.tasks, quest().plan.works), { done: 0, all: 43 })
  while (demoDay()) {
    const { done, all } = hoursOf(quest().plan.tasks, quest().plan.works)
    assert.equal(done / all, overallProgress())
  }
})
