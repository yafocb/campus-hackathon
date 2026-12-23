// 실행: npx tsx --test tests/*.test.ts
// 주소와 뒤로 가기, 다시 그린 뒤의 초점, 누른 결과를 알리는 말. 브라우저 없이 계산으로 정해지는 부분만 본다.
import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import { MAKING, moveTo, readHash, writeHash, type Route } from '../src/core/route'
import { SAMPLE_BRIEF } from '../src/core/sample'
import { demoDay, makeProject } from '../src/state/demo'
import { acceptTask, answerHelp, askHelp, closeHelp, offerHelp, propose, submitTask, vote, withdrawHelp } from '../src/state/project'
import { allTasks, batch, lookAs, quest, reviewers, state, turn } from '../src/state/store'
import { takeTold, tell } from '../src/state/told'
import { findNext, findSame, landing, type Print, type View } from '../src/ui/focus'
import { newsText } from '../src/ui/news'
import { spotFor } from '../src/ui/toast'

/* ---------------- 주소 ---------------- */

test('주소: 적은 것을 다시 읽으면 같은 화면이다', () => {
  const routes: Route[] = [
    { screen: 'home' },
    { screen: 'campus' },
    { screen: 'project', quest: 'q1a2b3', page: 'team' },
    { screen: 'workspace', place: 'office', panel: 'tasks', page: 'all' },
    { screen: 'workspace', place: 'room', panel: '', page: '' },
    ...MAKING.map((screen) => ({ screen, step: 0 })),
    { screen: 'brief', step: 3 },
  ]
  for (const r of routes) assert.deepEqual(readHash(writeHash(r)), r)
  assert.equal(writeHash({ screen: 'home' }), '#/')
  assert.equal(writeHash({ screen: 'project', quest: 'q1', page: 'board' }), '#/p/q1/board')
  assert.equal(writeHash({ screen: 'survey', step: 4 }), '#/new/survey/4')
  assert.equal(writeHash({ screen: 'workspace', place: 'office', panel: '' }), '#/space/office')
})

test('주소: 모르거나 깨진 주소는 대시보드로 읽는다', () => {
  for (const hash of ['', '#', '#/', '#main', '#/p', '#/p/', '#/new/없는단계', '#/space/지하', '#/%E0%A4%A', '#/p/%E0%A4%A'])
    assert.deepEqual(readHash(hash), { screen: 'home' }, hash)
  assert.deepEqual(readHash('#/new/brief/셋'), { screen: 'brief', step: 0 })
  assert.deepEqual(readHash('#/new/brief/-2'), { screen: 'brief', step: 0 })
  assert.deepEqual(readHash(writeHash({ screen: 'project', quest: '가 나/다', page: 'mine' })), { screen: 'project', quest: '가 나/다', page: 'mine' })
})

test('뒤로 가기: 새 화면은 쌓고, 같은 화면을 다시 그린 것은 쌓지 않는다', () => {
  assert.equal(moveTo([], '#/'), 'replace')
  assert.equal(moveTo(['#/'], '#/'), 'stay')
  assert.equal(moveTo(['#/'], '#/p/q1/board'), 'push')
  assert.equal(moveTo(['#/', '#/p/q1/board'], '#/p/q1/mine'), 'push')
  // 대시보드 버튼은 새로 간 것이다. 뒤로 가면 보던 프로젝트로 돌아온다
  assert.equal(moveTo(['#/', '#/p/q1/board'], '#/'), 'push')
})

test('뒤로 가기: 3D의 창은 한 겹이다. 닫으면 왔던 자리로 돌아가고 바꾸면 고쳐 쓴다', () => {
  const room = ['#/', '#/space/office']
  assert.equal(moveTo(room, '#/space/office/tasks'), 'push')
  assert.equal(moveTo([...room, '#/space/office/tasks'], '#/space/office/team'), 'replace')
  assert.equal(moveTo([...room, '#/space/office/team'], '#/space/office'), -1)
  // 창이 열린 채로 새로고침해서 앞자리가 없으면 그 자리를 고친다
  assert.equal(moveTo(['#/space/office/team'], '#/space/office'), 'replace')
  assert.equal(moveTo([...room, '#/space/office/team'], '#/space/room'), 'push')
})

test('뒤로 가기: 만드는 화면에서 이전을 누르면 왔던 쪽으로 돌아간다', () => {
  const made = ['#/', '#/new/landing', '#/new/brief/1', '#/new/brief/2']
  assert.equal(moveTo(made, '#/new/brief/3'), 'push')
  assert.equal(moveTo(made, '#/new/brief/1'), -1)
  assert.equal(moveTo(made, '#/new/brief/7'), 'push', '묶음을 골라 건너뛴 것은 새로 쌓는다')
  assert.equal(moveTo([...made, '#/new/survey/1'], '#/new/brief/2'), -1)
})

test('뒤로 가기: 시작한 프로젝트의 만들기 단계와 지운 프로젝트는 걷어 낸다', () => {
  const alive = (a: string) => !a.startsWith('#/new') && !a.startsWith('#/p/gone')
  const made = ['#/', '#/new/landing', '#/new/brief/1', '#/new/assign']
  assert.equal(moveTo(made, '#/p/q1/mine', alive), -3, '먼저 대시보드까지 돌아가고')
  assert.equal(moveTo(['#/'], '#/p/q1/mine', alive), 'push', '그 위에 새 프로젝트를 쌓는다')
  assert.equal(moveTo(['#/', '#/p/gone/board', '#/p/gone/team'], '#/', alive), -2)
  // 앞에 남은 화면이 없으면 앱을 나가지 않고 맨 앞자리를 고친다
  assert.equal(moveTo(['#/new/landing', '#/new/assign'], '#/p/q1/mine', alive), -1)
  assert.equal(moveTo(['#/new/landing'], '#/p/q1/mine', alive), 'replace')
})

/* ---------------- 초점 ---------------- */

const print = (p: Partial<Print>): Print => ({ id: '', kind: 'BUTTON', key: p.kind ?? 'BUTTON', text: '', group: '', row: '', at: -1, ...p })
const vote1 = (row: string, id: string, at: number) => print({ kind: 'BUTTON vote yes', key: `BUTTON vote yes = ${id} 1`, text: '찬성', group: '지금 답해 주세요', row, at })
const no = (row: string, id: string, at: number) => print({ kind: 'BUTTON vote', key: `BUTTON vote = ${id}`, text: '반대', group: '지금 답해 주세요', row, at })
const help = (row: string, at: number) => print({ kind: 'BUTTON offer', key: `BUTTON offer = ${row}`, text: '내가 도울게요', group: '지금 답해 주세요', row, at })

test('초점: 다시 그려도 같은 버튼을 찾는다. 글자나 자리가 조금 바뀌어도', () => {
  const tab = print({ kind: 'BUTTON page', key: 'BUTTON page = mine', text: '내 할 일 2' })
  assert.equal(findSame(tab, [print({ text: '내 할 일' }), { ...tab, text: '내 할 일' }]), 1)
  assert.equal(findSame(print({ id: 'due' }), [print({ id: 'home' }), print({ id: 'due' })]), 1)
  // 줄마다 똑같은 버튼은 줄 제목으로 가리고, 제목까지 같으면 가까운 줄로 간다
  const fold = (row: string, at: number, group = '할 일') => print({ kind: 'BUTTON act', key: 'BUTTON act = fold', text: row, row, at, group })
  const list = [fold('자료 조사', 0), fold('발표 원고', 1), fold('발표 원고', 2), fold('발표 원고', 0, '끝낸 일')]
  assert.equal(findSame(fold('발표 원고', 2), list), 2)
  assert.equal(findSame(fold('발표 원고', 0, '끝낸 일'), list), 3)
  assert.equal(findSame(fold('보고서', 0), list), -1)
  // 이름표가 없는 것은 글자까지 같아야 같은 것이다
  assert.equal(findSame(print({ text: '보내기' }), [print({ text: '올리기' })]), -1)
})

test('초점: 답한 줄이 목록에서 빠지면 그 자리를 이어받은 줄로 간다', () => {
  const was = no('제출일 바꾸기', 'v1', 1)
  assert.equal(findNext(was, [help('보고서', 0), vote1('작업 지우기', 'v2', 1), no('작업 지우기', 'v2', 1), help('PPT', 2)]), 2, '다음 줄에 같은 버튼이 있으면 그것')
  assert.equal(findNext(was, [help('보고서', 0), help('PPT', 1)]), 1, '없으면 그 줄의 첫 버튼')
  assert.equal(findNext(was, [help('보고서', 0)]), 0, '맨 끝줄이었으면 앞줄')
  assert.equal(findNext(was, [{ ...help('보고서', 0), group: '내 할 일' }]), -1, '목록이 비면 다른 목록으로 건너뛰지 않는다')
})

test('초점: 확인하고 나면 버튼은 사라져도 그 작업 줄에 머문다', () => {
  const row = { row: '설문 돌리고 모으기', group: '확인해 주세요', at: 1 }
  const ok = print({ kind: 'BUTTON act', key: 'BUTTON act = ok', text: '확인했어요', ...row })
  const title = print({ kind: 'BUTTON act', key: 'BUTTON act = fold', text: '설문 돌리고 모으기', ...row })
  assert.equal(findNext(ok, [{ ...title, row: '자료 조사', at: 0 }, title]), 1)
  assert.equal(findNext(print({ text: '바꾸기' }), [title]), -1, '줄 안에 있던 것이 아니면 묶음의 제목으로 보낸다')
})

test('초점: 화면이 바뀌면 제목으로, 3D에서는 창을 여닫을 때만 옮긴다', () => {
  const at = (v: Partial<View>): View => ({ screen: 'home', quest: 'q1', page: 'board', panel: null, ...v })
  assert.equal(landing(null, at({})), null, '처음 열었을 때는 맨 위에서 시작한다')
  assert.equal(landing(at({}), at({ quest: 'q2' })), null)
  assert.equal(landing(at({}), at({ screen: 'project' }))?.[0], 'h1')
  assert.deepEqual(landing(at({ screen: 'project' }), at({ screen: 'project', page: 'team' })), ['.tabs [aria-selected=true]'])
  assert.deepEqual(landing(at({ screen: 'project' }), at({ screen: 'workspace' })), [], '3D 화면의 초점은 건드리지 않는다')
  assert.equal(landing(at({ screen: 'workspace' }), at({ screen: 'workspace' })), null)
  assert.equal(landing(at({ screen: 'workspace' }), at({ screen: 'workspace', panel: 'chat' }))?.at(-1), '.window h2')
  assert.deepEqual(landing(at({ screen: 'workspace', panel: 'chat' }), at({ screen: 'workspace' })), ['.dock [data-tab=chat]'])
})

/* ---------------- 누른 결과 ---------------- */

const task = (title: string) => allTasks().find((t) => t.title === title)!
/** 그 사람이 한 일로 알릴 말 */
const said = (id: string, fn: () => void): string => {
  lookAs(id)
  takeTold()
  fn()
  return takeTold()
}

beforeEach(() => {
  mock.timers.reset()
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T18:00:00+09:00') })
  lookAs('m1')
  makeProject('지역 축제', SAMPLE_BRIEF)
  takeTold()
})

test('알림: 내가 방금 한 일만 적는다', () => {
  const t = allTasks().find((x) => turn(x.id).kind === 'doer')!
  assert.equal(said(t.ownerId!, () => submitTask(t.id, { memo: '다 했어요' })), '결과물을 올렸어요')
  assert.equal(said(reviewers(t.id)[0], () => acceptTask(t.id)), '결과물을 확인했어요')

  const mine = task('보고서 초안')
  const other = state.members.find((m) => m.id !== mine.ownerId)!
  assert.equal(said(mine.ownerId!, () => askHelp(mine.id)), '도움을 요청했어요')
  assert.equal(said(other.id, () => offerHelp(mine.id)), '돕겠다고 했어요')
  assert.equal(said(other.id, () => withdrawHelp(mine.id)), '돕겠다는 말을 취소했어요', '기록에 남지 않는 일도 알린다')
  offerHelp(mine.id)
  assert.equal(said(mine.ownerId!, () => answerHelp(mine.id, other.id, false)), '거절했어요. 도움 요청은 그대로 열려 있어요')
  assert.equal(said(mine.ownerId!, () => closeHelp(mine.id)), '도움 요청을 취소했어요')
  assert.throws(() => said(other.id, () => closeHelp(mine.id)))
  assert.equal(takeTold(), '', '규칙에 막힌 일은 했다고 하지 않는다')
})

test('알림: 시연용으로 한꺼번에 움직인 일과 저절로 정해진 제안은 알리지 않는다', () => {
  assert.equal(said('m1', () => assert.equal(demoDay(), true)), '')
  assert.equal(said('m1', () => batch(() => tell('한꺼번에 한 일'))), '')
  // 내가 낸 제안의 기한이 지나, 다른 일을 누를 때 함께 정해졌다
  const mine = task('보고서 초안')
  lookAs(mine.ownerId!)
  propose({ kind: 'due', day: '2027-01-20', time: '18:00' }, '시간이 더 필요해요')
  mock.timers.tick(3 * 86_400_000)
  assert.equal(said(mine.ownerId!, () => askHelp(mine.id)), '도움을 요청했어요')
  assert.ok(quest().log.at(-1)!.what.startsWith('낸 제안이'), '기록에는 남는다')
})

test('알림: 내 답으로 바로 정해졌으면 결과까지 알린다', () => {
  assert.equal(newsText(said('m2', () => propose({ kind: 'remove', taskId: task('일정·회의록 관리').id }, '필요 없어요'))), '제안했어요')
  const { id } = quest().motions[0]
  assert.equal(said('m3', () => vote(id, true)), '찬성했어요')
  assert.equal(said('m4', () => vote(id, true)), '찬성했어요 · 제안이 통과됐어요')
})

test('알림: 이유나 내용은 떼고, 움직인 진척도를 붙인다', () => {
  assert.equal(newsText('결과물을 확인했어요', '30%', '35%'), '결과물을 확인했어요 · 진척도 30% → 35%')
  assert.equal(newsText('결과물을 올렸어요', '30%', '30%'), '결과물을 올렸어요')
  assert.equal(newsText('다시 부탁했어요: 출처를 적어 주세요', '30%', '30%'), '다시 부탁했어요')
  assert.equal(newsText('프로젝트를 시작했어요', undefined, '0%'), '프로젝트를 시작했어요')
})

test('알림 자리: 아래 가운데가 기본이고, 버튼이 있으면 덮지 않는 가까운 자리로 비킨다', () => {
  const phone = { width: 390, height: 844 }
  const size = { width: 200, height: 48 }
  assert.deepEqual(spotFor(size, phone, []), { lift: 20, shift: 0 })
  // 아래쪽 메뉴가 화면을 다 차지하면 그 위로 올라간다
  const dock = { left: 8, top: 760, width: 374, height: 76 }
  const { lift } = spotFor(size, phone, [dock])
  assert.ok(844 - lift <= dock.top, `메뉴 위: ${lift}`)
  // 조금만 옆으로 비키면 되는 버튼 때문에 위로 튀어 오르지 않는다
  const side = spotFor(size, { width: 1280, height: 860 }, [{ left: 700, top: 800, width: 90, height: 36 }])
  assert.equal(side.lift, 20)
  assert.ok(side.shift < 0)
  // 어디에도 빈자리가 없으면 그래도 화면 안에 띄운다
  const full = spotFor(size, phone, [{ left: 0, top: 0, width: 390, height: 844 }])
  assert.ok(full.lift >= 20 && full.lift + size.height <= 844)
})
