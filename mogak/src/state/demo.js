import { addDays, dayKey } from '../domain/dates.js'
import { SAMPLE_BRIEF } from '../domain/sample.js'
import { planDays } from '../domain/schedule.js'
import { extras, spreadChanges } from './extras.ts'
import {
  answerOffer,
  assignRoles,
  batch,
  blockersOf,
  confirmResult,
  dueDay,
  finishProject,
  goHome,
  isLocked,
  levelOf,
  lookAs,
  me,
  newProject,
  offerToHelp,
  profileOf,
  putItem,
  quest,
  readBrief,
  requestFix,
  requestHelp,
  reviewersFor,
  setDueDay,
  startProject,
  state,
  submitResult,
} from './store.js'

export const DAY_MS = 864e5

export const demoFile = (n) => new File([`시연용 결과물입니다: ${n}`], `${n}.txt`, { type: 'text/plain' })

export const actAs = (n, e) => {
  const t = me().id
  lookAs(n)
  try {
    e()
  } finally {
    lookAs(t)
  }
}

export const stepDemo = (n) => {
  const { tasks: e, works: t, result: i } = state.plan
  const s = state.members.filter((f) => n || !f.isMe).map((f) => f.id)
  const r = (f) => e.reduce((l, c) => l + (t[c.id].doer === f ? i.points[c.id] : 0), 0)
  let a = false
  const o = (f, l) => {
    actAs(f, l)
    a = true
  }
  for (const f of e) {
    const l = t[f.id]
    const c = l.status === 'submitted' && reviewersFor(f.id).find((v) => s.includes(v))
    if (c) {
      o(c, () => confirmResult(f.id))
    }
    if (n || !l.help) continue
    const { offers: h, declined: p } = l.help
    if (h.length) {
      if (s.includes(l.doer)) {
        o(l.doer, () => answerOffer(f.id, h[0], true))
      }
      continue
    }
    const [d] = s.filter((v) => v !== l.doer && !p.includes(v)).sort((v, A) => r(v) - r(A))
    if (d) {
      o(d, () => offerToHelp(f.id))
    }
  }
  for (const f of s) {
    const l = e.find((c) => {
      const h = t[c.id]
      return h.doer === f && h.status === 'todo' && (n || !h.help) && !blockersOf(c.id).length
    })
    if (l) {
      o(f, () => submitResult(l.id, demoFile(l.title)))
    }
  }
  return a
}

export const demoStep = () => batch(() => !isLocked() && stepDemo(false))

export const demoFinish = () =>
  batch(() => {
    for (let n = 0; n < 200 && !isLocked() && stepDemo(true); n++);
  })

export const seedQuest = (n, e, t = 0, i = 14, s = 'cafe') => {
  newProject()
  state.project.name = n
  state.project.world = s
  readBrief(e)
  setDueDay(addDays(dayKey(), i))
  const { plan: r } = state
  const a = (o, f) =>
    r.tasks.filter((l) => l.title === o).map((l) => ({ taskId: l.id, mult: 1.2, winner: f, by: 'hand' }))
  r.auctions = [...a('PPT 디자인', 'm3'), ...a('발표하기', 'm4')]
  assignRoles()
  startProject()
  quest().startedAt = Date.now() + t * DAY_MS
  r.days = planDays(r.tasks, r.result.owner, addDays(dayKey(), t), dueDay())
}

export const taskByTitle = (n) => state.plan.tasks.find((e) => e.title === n)

export const doerOf = (n) => state.plan.works[taskByTitle(n).id].doer

export const demoSubmit = (n) => actAs(doerOf(n), () => submitResult(taskByTitle(n).id, demoFile(n)))

export const demoDone = (...n) => {
  for (const e of n) {
    demoSubmit(e)
    actAs(reviewersFor(taskByTitle(e).id)[0], () => confirmResult(taskByTitle(e).id))
  }
}

export const spreadLog = (n) => {
  const { log: e, startedAt: t } = quest()
  const i = t
  const s = Date.now() - n
  e.forEach((r, a) => (r.at = i + ((s - i) * a) / Math.max(1, e.length - 1)))
  spreadChanges(i, s)
}

/** 안내판과 회의 테이블이 비어 보이지 않게 넣어 두는 시연용 기록 */
export const seedFacilities = () => {
  const e = extras()
  const ago = (h) => Date.now() - h * 36e5
  e.notices = [
    { id: 'n1', text: '설문 결과는 원본 파일까지 자료실에 올려 주세요', by: 'm4', at: ago(5) },
    { id: 'n2', text: '보고서 글꼴은 본문 11포인트로 맞춰요', by: 'm2', at: ago(28) },
  ]
  e.agenda = [
    { id: 'a1', text: '설문 응답이 모자랄 때 어떻게 할지', by: 'm2', at: ago(4), done: false },
    { id: 'a2', text: '발표 순서 정하기', by: 'm4', at: ago(4), done: false },
  ]
  e.minutes = [
    {
      id: 'k1',
      at: ago(52),
      by: 'm4',
      text: '축제 기간과 예산은 안내문에 있는 범위 안에서 제안하기로 했어요.',
      agenda: ['주제 좁히기', '설문 대상 정하기'],
      decisions: ['설문은 재학생과 상인 두 그룹으로 나눠요'],
    },
  ]
}

export const seedDemo = () =>
  batch(() => {
    seedQuest(
      '교양 홍보 영상',
      '3분짜리 학교 홍보 영상을 만듭니다. 발표자료 8장으로 결과를 5분간 발표합니다.',
      -33,
      -12,
      'fantasy',
    )
    for (let e = 0; e < 200 && stepDemo(true); e++);
    finishProject('첫 팀플 완주')
    quest().finishedAt = Date.now() - 12 * DAY_MS
    quest().chat = []
    spreadLog(12 * DAY_MS)
    for (const e of state.members)
      for (const t of profileOf(e.id).trophies) {
        t.at = Date.now() - 12 * DAY_MS
      }
    seedQuest(
      '캡스톤 중간발표',
      '학교 주변 식당 정보를 보여 주는 웹 서비스 시제품을 만듭니다. 발표자료 10장을 만들고 10분간 발표합니다.',
      -9,
      4,
      'cyber',
    )
    demoDone('화면 흐름 설계', '기능·데이터 만들기', '화면 만들기')
    const n = taskByTitle('테스트와 오류 수정')
    demoSubmit(n.title)
    actAs(reviewersFor(n.id)[0], () => requestFix(n.id, '휴대폰 화면에서도 확인해 주세요'))
    quest().chat = [
      {
        id: 'c1',
        authorId: 'm4',
        text: '시연은 제 노트북으로 할게요. 그 전에 한 번 맞춰 봐요',
        at: Date.now() - 3 * 36e5,
      },
    ]
    spreadLog(3 * 36e5)
    seedQuest('지역 축제 활성화 제안', SAMPLE_BRIEF, -5, 11, 'modern')
    demoDone('자료 조사 1', '설문 문항 만들기', '자료 조사 2', '조사 내용 정리')
    demoSubmit('설문 돌리고 모으기')
    actAs(doerOf('PPT 디자인'), () => requestHelp(taskByTitle('PPT 디자인').id, '차트 디자인이 자신 없어요'))
    requestHelp(taskByTitle('보고서 초안').id, '조사한 부분을 써 줄 분이 필요해요')
    actAs('m2', () => offerToHelp(taskByTitle('보고서 초안').id))
    spreadLog(25 * 6e4)
    seedFacilities()
    putItem('desk', 1, 1)
    putItem('plant', 5, 0)
    putItem(`trophy:${profileOf(me().id).trophies[0].id}`, 3, 1)
    for (const e of state.members) {
      profileOf(e.id).seen = levelOf(e.id).level
    }
    goHome()
  })
