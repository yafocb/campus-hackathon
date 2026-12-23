import type { Auction } from '../core/auction'
import { addDays, todayText } from '../core/dates'
import { canTake } from '../core/help'
import { SAMPLE_BRIEF, sampleResult } from '../core/sample'
import type { WorldId } from '../core/worlds'
import { growthOf, placeItem } from './growth'
import {
  acceptTask, agreeRelief, answerHelp, askHelp, assignAll, finishProject, handIn, newProject, offerHelp, propose, readBrief, sendBackTask,
  startProject, submitTask, takeTask, vote, type Upload,
} from './project'
import { allDone, batch, canHandOver, canLookAs, goHome, locked, lookAs, me, profileOf, quest, reviewers, state, votersIn, waitingFor } from './store'
import type { ChatMessage } from './types'

/**
 * 시연용. 실제 서비스에서는 이 파일과 화면의 "시연 도구"만 빼면 된다.
 * 숫자를 지어내지 않고, 실제 기능을 순서대로 눌러서 만든 상태다.
 */
const DAY = 86_400_000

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

/** days일 전에 있었던 일처럼 만든다. 목표일, 늦은 날수, 기록 시각이 모두 그때 기준으로 계산된다 */
const ago = <T>(days: number, act: () => T): T => {
  const real = Date.now
  const at = real() - days * DAY
  Date.now = () => at
  try {
    return act()
  } finally {
    Date.now = real
  }
}

const sample = (title: string): Upload =>
  title === '발표하기'
    ? { memo: '수업에서 발표를 마쳤어요' }
    : { file: new File([sampleResult(title)], `${title}.txt`, { type: 'text/plain' }) }

/* ---------------- 가상 팀원 움직이기 ---------------- */

/**
 * 가상 팀원을 한 걸음 움직인다. 제안에는 찬성하고, 확인할 것은 확인하고, 도움 요청과 빈 작업에 나서고, 자기 작업을 하나씩 올린다.
 * 늦은 지 며칠이 지난 작업은 담당자가 사라진 것으로 보고 움직이지 않는다. withMe면 내 몫까지 모두 한다.
 * 움직인 것이 없으면 false.
 */
const step = (withMe: boolean): boolean => {
  const { tasks, works, result } = state.plan
  const crew = () => state.members.filter((m) => canLookAs(m) && (withMe || !m.isMe)).map((m) => m.id)
  let actors = crew()
  const burden = (id: string) => tasks.reduce((a, t) => a + (works[t.id]?.doer === id ? result!.points[t.id] : 0), 0)
  const lightest = (ids: string[]): string | undefined => [...ids].sort((a, b) => burden(a) - burden(b))[0]
  let moved = false
  const act = (id: string, fn: () => void) => {
    as(id, fn)
    moved = true
  }

  for (const m of quest().motions.filter((x) => !x.end)) {
    const voter = votersIn(m).find((id) => actors.includes(id) && !(id in m.votes))
    if (voter) act(voter, () => vote(m.id, true))
  }
  // 방금 통과된 제안으로 팀원이 바뀌었을 수 있다
  actors = crew()
  for (const { id } of tasks) {
    const w = works[id]
    if (!w) continue
    const by = w.status === 'submitted' && reviewers(id).find((x) => actors.includes(x))
    if (by) act(by, () => acceptTask(id))
    if (w.status === 'todo' && !w.doer) {
      const taker = lightest(actors.filter((x) => canTake(w, x)))
      if (taker) act(taker, () => takeTask(id))
    }
    if (withMe || !w.help) continue
    const { offers, declined } = w.help
    if (offers.length) {
      if (actors.includes(w.doer)) act(w.doer, () => answerHelp(id, offers[0], true))
      continue
    }
    const helper = lightest(actors.filter((x) => x !== w.doer && !declined.includes(x)))
    if (helper) act(helper, () => offerHelp(id))
  }
  for (const id of actors) {
    const t = state.plan.tasks.find((x) => {
      const w = works[x.id]
      return w?.doer === id && w.status === 'todo' && !waitingFor(x.id).length && (withMe || (!w.help && !canHandOver(x.id)))
    })
    if (t) act(id, () => submitTask(t.id, sample(t.title)))
  }
  const { handed } = quest()
  const checker = !withMe && handed && actors.find((id) => id !== handed.by)
  if (checker) act(checker, () => finishProject(''))
  return moved
}

export const demoDay = (): boolean => batch(() => !locked() && step(false))

export const demoFinish = () =>
  batch(() => {
    for (let i = 0; i < 200 && !locked() && !allDone() && step(true); i++);
  })

/** 가상 팀원이 몫 감면에 답한다 */
export const demoRelief = (id: string) => {
  for (const m of state.members) if (!m.isMe && canLookAs(m)) as(m.id, () => agreeRelief(id))
}

/* ---------------- 처음 열었을 때의 대시보드 ---------------- */

interface Setting {
  /** 오늘부터 며칠 떨어져 있는지. start는 며칠 전에 시작했는지 */
  start?: number
  due?: number
  time?: string
  talk?: number
  world?: WorldId
}

/** 배정까지 마치고 시작한 프로젝트를 만든다 */
export const makeProject = (name: string, brief: string, { start = 0, due = 14, time = '23:59', talk, world = 'cafe' }: Setting = {}) => {
  const day = (n: number) => addDays(todayText(), n)
  const dates = [{ kind: 'final' as const, day: day(due), time, evidence: '' }, ...(talk === undefined ? [] : [{ kind: 'talk' as const, day: day(talk), time: '10:00', evidence: '' }])]
  ago(start, () => {
    newProject()
    state.project.name = name
    state.project.world = world
    readBrief(brief)
    state.project.dates = dates
    const { plan } = state
    // 모두가 피한 PPT와 발표는 1.2배에 손든 사람이 맡았다
    const auction = (title: string, winner: string): Auction[] =>
      plan.tasks.filter((t) => t.title === title).map((t) => ({ taskId: t.id, mult: 1.2, winner, by: 'hand' }))
    plan.auctions = [...auction('PPT 디자인', 'm3'), ...auction('발표하기', 'm4')]
    assignAll()
    startProject()
  })
}

const idOf = (title: string) => state.plan.tasks.find((t) => t.title === title)!.id
const doerOf = (title: string) => state.plan.works[idOf(title)].doer

const upload = (title: string) => as(doerOf(title), () => submitTask(idOf(title), sample(title)))

/** days일 전에 올리고, 반나절 뒤에 확인까지 끝냈다 */
const complete = (days: number, title: string) => {
  ago(days, () => upload(title))
  ago(days - 0.5, () => as(reviewers(idOf(title))[0], () => acceptTask(idOf(title))))
}

/** hours시간 전에 한 말 */
const said = (hours: number, authorId: string, text: string): ChatMessage => ({ id: `c${hours}`, authorId, text, at: Date.now() - (hours / 24) * DAY })

/** 직접 만든 프로젝트와 헷갈리지 않게 예시라고 표시해 둔다. 대시보드가 이 표시를 보고 알려 준다 */
const makeExample = (...args: Parameters<typeof makeProject>) => {
  makeProject(...args)
  quest().demo = true
}

/** 완료한 프로젝트 하나, 마감이 가까운 것 하나, 한창 진행 중인 것 하나 */
export const seedDemo = () =>
  batch(() => {
    makeExample('교양 홍보 영상', '3분짜리 학교 홍보 영상을 만듭니다. 발표자료 8장으로 결과를 5분간 발표합니다.', { start: 33, due: -12, world: 'fantasy' })
    for (let d = 32; !allDone(); d--) ago(d, () => step(true))
    ago(12.4, () => as('m4', () => handIn('학교 과제 게시판')))
    ago(12, () => finishProject('첫 팀플 완주'))

    makeExample('캡스톤 중간발표', '학교 주변 식당 정보를 보여 주는 웹 서비스 시제품을 만듭니다. 발표자료 10장을 만들고 10분간 발표합니다.', { start: 9, due: 4, time: '18:00', world: 'cyber' })
    complete(7, '화면 흐름 설계')
    complete(3, '화면 만들기')
    complete(1, '기능·데이터 만들기')
    const test = idOf('테스트와 오류 수정')
    ago(0.3, () => upload('테스트와 오류 수정'))
    ago(0.1, () => as(reviewers(test)[0], () => sendBackTask(test, ['찾은 오류 목록'], '휴대폰 화면에서도 확인해 주세요')))
    state.chat = [{ id: 'c1', authorId: 'm4', text: '시연은 제 노트북으로 할게요. 그 전에 한 번 맞춰 봐요', at: Date.now() - DAY / 8 }]

    makeExample('지역 축제 활성화 제안', SAMPLE_BRIEF, { start: 6, due: 10, time: '18:00', talk: 13, world: 'modern' })
    complete(5, '자료 조사 1')
    complete(4.5, '설문 문항 만들기')
    complete(3, '자료 조사 2')
    complete(2, '조사 내용 정리')
    ago(1, () => upload('설문 돌리고 모으기'))
    ago(0.4, () => as(doerOf('PPT 디자인'), () => askHelp(idOf('PPT 디자인'), '차트 디자인이 자신 없어요')))
    ago(0.3, () => askHelp(idOf('보고서 초안'), '조사한 부분을 써 줄 분이 필요해요'))
    ago(0.2, () => as('m2', () => offerHelp(idOf('보고서 초안'))))
    ago(0.1, () => as('m2', () => propose({ kind: 'due', day: addDays(todayText(), 9), time: '18:00' }, '하루 먼저 내고 발표 연습을 하면 좋겠어요')))
    const [, month, day] = addDays(todayText(), 11).split('-').map(Number)
    // 할 일이 드러난 말, 정한 말, 이미 있는 작업 이야기, 잡담을 섞어 둔다. 토론에서 할 일 뽑기를 눌러 볼 때 쓴다
    state.chat = [
      said(30, 'm2', '작업실 들어왔어요. 저는 먼저 레퍼런스부터 모을게요'),
      said(29, 'm3', '결과물은 자료실에 올려두면 각자 받아가는 걸로 🙆'),
      said(23, 'm4', '설문 30명 넘게 모였어요! 생각보다 빨리 찼네요'),
      said(22.8, 'm2', '오 고생하셨어요. 축제 사무국에 전화해서 작년 방문객 수도 받아 두면 분석할 때 비교하기 좋을 것 같아요'),
      said(22.6, 'm3', '맞아요 그 숫자 있으면 그래프가 확 살아요'),
      said(8, 'm3', 'PPT 색은 축제 포스터에 맞춰서 파란색 계열로 통일하면 어때요?'),
      said(7.9, 'm4', '좋아요 파란색으로 가요'),
      said(5, 'm2', '보고서에 넣을 현장 사진이 한 장도 없네요. 주말에 누가 가서 몇 장 찍어 와야 할 것 같아요'),
      said(4.9, 'm4', '사진은 저작권 때문에 직접 찍는 게 낫긴 해요'),
      said(2, 'm4', `그리고 리허설은 ${month}월 ${day}일 저녁에 하기로 해요. 그날 쓸 빈 강의실도 예약해야 돼요`),
      said(1.8, 'm3', '넵 저 그날 돼요. 근데 오늘 학식 뭐 나와요 ㅋㅋ'),
    ]

    placeItem('desk', 2, 0)
    placeItem('plant', 1, 0)
    placeItem(`trophy:${profileOf(me().id).trophies[0].id}`, 3, 0)
    for (const m of state.people) {
      profileOf(m.id).seen = growthOf(m.id).level
      // 예시 트로피는 이미 받아 둔 것이라 획득 장면을 띄우지 않는다
      for (const t of profileOf(m.id).trophies) t.revealed = true
    }
    goHome()
  })
