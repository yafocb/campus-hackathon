import { todayText } from '../core/brief'
import { SAMPLE_BRIEF } from '../core/sample'
import { addDays, targetDays } from '../core/schedule'
import type { WorldId } from '../core/worlds'
import type { Auction } from '../core/auction'
import {
  acceptTask, answerHelp, askHelp, assignAll, batch, dueDay, finishProject, goHome, growthOf, locked, lookAs, me, newProject,
  offerHelp, placeItem, profileOf, quest, readBrief, reviewers, sendBackTask, setDue, startProject, state, submitTask, waitingFor,
} from './store'

/**
 * 시연용. 실제 서비스에서는 이 파일과 화면의 "시연 도구"만 빼면 된다.
 * 숫자를 지어내지 않고, 실제 기능을 순서대로 눌러서 만든 상태다.
 */
const DAY = 86_400_000

const sampleFile = (title: string) => new File([`시연용 결과물입니다: ${title}`], `${title}.txt`, { type: 'text/plain' })

/** 다른 팀원의 자리에서 하고 제자리로 돌아온다 */
const as = (id: string, act: () => void) => {
  const was = me().id
  lookAs(id)
  try {
    act()
  } finally {
    lookAs(was)
  }
}

/* ---------------- 가상 팀원 움직이기 ---------------- */

/**
 * 가상 팀원을 한 걸음 움직인다. 확인할 것은 확인하고, 도움 요청에 나서고, 앞 작업이 끝난 자기 작업을 하나씩 올린다.
 * withMe면 내 몫까지 한다. 움직인 것이 없으면 false.
 */
const step = (withMe: boolean): boolean => {
  const { tasks, works, result } = state.plan
  const actors = state.members.filter((m) => withMe || !m.isMe).map((m) => m.id)
  const burden = (id: string) => tasks.reduce((a, t) => a + (works[t.id].doer === id ? result!.points[t.id] : 0), 0)
  let moved = false
  const act = (id: string, fn: () => void) => {
    as(id, fn)
    moved = true
  }
  for (const t of tasks) {
    const w = works[t.id]
    const by = w.status === 'submitted' && reviewers(t.id).find((id) => actors.includes(id))
    if (by) act(by, () => acceptTask(t.id))
    if (withMe || !w.help) continue
    const { offers, declined } = w.help
    if (offers.length) {
      if (actors.includes(w.doer)) act(w.doer, () => answerHelp(t.id, offers[0], true))
      continue
    }
    // 맡은 점수가 가장 적은 사람이 나선다
    const [helper] = actors.filter((id) => id !== w.doer && !declined.includes(id)).sort((a, b) => burden(a) - burden(b))
    if (helper) act(helper, () => offerHelp(t.id))
  }
  for (const id of actors) {
    const t = tasks.find((x) => {
      const w = works[x.id]
      return w.doer === id && w.status === 'todo' && (withMe || !w.help) && !waitingFor(x.id).length
    })
    if (t) act(id, () => submitTask(t.id, sampleFile(t.title)))
  }
  return moved
}

export const demoDay = (): boolean => batch(() => !locked() && step(false))

export const demoFinish = () =>
  batch(() => {
    for (let i = 0; i < 200 && !locked() && step(true); i++);
  })

/* ---------------- 처음 열었을 때의 대시보드 ---------------- */

/** 배정까지 마치고 시작한 프로젝트를 만든다. start와 due는 오늘부터 며칠 떨어져 있는지 */
export const makeProject = (name: string, brief: string, start = 0, due = 14, world: WorldId = 'cafe') => {
  newProject()
  state.project.name = name
  state.project.world = world
  readBrief(brief)
  setDue(addDays(todayText(), due))
  const { plan } = state
  // 모두가 피한 PPT와 발표는 1.2배에 손든 사람이 맡았다
  const auction = (title: string, winner: string): Auction[] =>
    plan.tasks.filter((t) => t.title === title).map((t) => ({ taskId: t.id, mult: 1.2, winner, by: 'hand' }))
  plan.auctions = [...auction('PPT 디자인', 'm3'), ...auction('발표하기', 'm4')]
  assignAll()
  startProject()
  quest().startedAt = Date.now() + start * DAY
  plan.days = targetDays(plan.tasks, plan.result!.owner, addDays(todayText(), start), dueDay())
}

const taskOf = (title: string) => state.plan.tasks.find((t) => t.title === title)!
const doerOf = (title: string) => state.plan.works[taskOf(title).id].doer

const upload = (title: string) => as(doerOf(title), () => submitTask(taskOf(title).id, sampleFile(title)))

const complete = (...titles: string[]) => {
  for (const title of titles) {
    upload(title)
    as(reviewers(taskOf(title).id)[0], () => acceptTask(taskOf(title).id))
  }
}

/** 활동 시각을 시작한 날부터 last(밀리초 전)까지 고르게 편다 */
const spreadLog = (last: number) => {
  const { log, startedAt } = quest()
  const from = startedAt!
  const to = Date.now() - last
  log.forEach((a, i) => (a.at = from + ((to - from) * i) / Math.max(1, log.length - 1)))
}

/** 완료한 프로젝트 하나, 마감이 가까운 것 하나, 한창 진행 중인 것 하나 */
export const seedDemo = () =>
  batch(() => {
    makeProject('교양 홍보 영상', '3분짜리 학교 홍보 영상을 만듭니다. 발표자료 8장으로 결과를 5분간 발표합니다.', -33, -12, 'fantasy')
    for (let i = 0; i < 200 && step(true); i++);
    finishProject('첫 팀플 완주')
    quest().finishedAt = Date.now() - 12 * DAY
    quest().chat = []
    spreadLog(12 * DAY)
    for (const m of state.members) for (const t of profileOf(m.id).trophies) t.at = Date.now() - 12 * DAY

    makeProject('캡스톤 중간발표', '학교 주변 식당 정보를 보여 주는 웹 서비스 시제품을 만듭니다. 발표자료 10장을 만들고 10분간 발표합니다.', -9, 4, 'cyber')
    complete('화면 흐름 설계', '기능·데이터 만들기', '화면 만들기')
    const test = taskOf('테스트와 오류 수정')
    upload(test.title)
    as(reviewers(test.id)[0], () => sendBackTask(test.id, '휴대폰 화면에서도 확인해 주세요'))
    quest().chat = [{ id: 'c1', authorId: 'm4', text: '시연은 제 노트북으로 할게요. 그 전에 한 번 맞춰 봐요', at: Date.now() - 3 * 3_600_000 }]
    spreadLog(3 * 3_600_000)

    makeProject('지역 축제 활성화 제안', SAMPLE_BRIEF, -5, 11, 'modern')
    complete('자료 조사 1', '설문 문항 만들기', '자료 조사 2', '조사 내용 정리')
    upload('설문 돌리고 모으기')
    as(doerOf('PPT 디자인'), () => askHelp(taskOf('PPT 디자인').id, '차트 디자인이 자신 없어요'))
    askHelp(taskOf('보고서 초안').id, '조사한 부분을 써 줄 분이 필요해요')
    as('m2', () => offerHelp(taskOf('보고서 초안').id))
    spreadLog(25 * 60_000)

    placeItem('desk', 1, 1)
    placeItem('plant', 5, 0)
    placeItem(`trophy:${profileOf(me().id).trophies[0].id}`, 3, 1)
    for (const m of state.members) profileOf(m.id).seen = growthOf(m.id).level
    goHome()
  })
