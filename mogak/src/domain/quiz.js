import { ROLES } from './roles.js'

export const QUIZ = [
  {
    ask: '첫 회의가 끝났어요. 집에 가서 제일 먼저 하는 일은?',
    options: [
      { text: '비슷한 사례를 찾아본다', role: 'planning' },
      { text: '회의 내용을 정리해 단톡방에 올린다', role: 'pm' },
      { text: '완성된 모습을 그려 본다', role: 'design' },
      { text: '필요한 도구나 데이터를 만져 본다', role: 'backend' },
    ],
  },
  {
    ask: '자료가 뒤죽박죽 쌓여 있어요. 나는?',
    options: [
      { text: '표로 정리하고 숫자부터 맞춘다', role: 'backend' },
      { text: '읽기 좋게 문서로 묶는다', role: 'deck' },
      { text: '누가 무엇을 찾았는지부터 나눈다', role: 'pm' },
      { text: '빠진 자료를 더 찾는다', role: 'planning' },
    ],
  },
  {
    ask: '친구가 발표 자료를 봐 달래요. 가장 먼저 보이는 건?',
    options: [
      { text: '색, 글꼴, 배치', role: 'design' },
      { text: '말하는 흐름과 첫 문장', role: 'present' },
      { text: '근거와 출처', role: 'planning' },
      { text: '빠진 내용과 맞춤법', role: 'deck' },
    ],
  },
  {
    ask: '마감 전날 밤, 맡으면 마음이 편한 일은?',
    options: [
      { text: '사람들 앞에서 말하기', role: 'present' },
      { text: '문서와 PPT 마지막 손질', role: 'deck' },
      { text: '화면이나 기능 오류 고치기', role: 'frontend' },
      { text: '남은 일 점검하고 연락하기', role: 'pm' },
    ],
  },
  {
    ask: '새 앱을 만든다면 맡고 싶은 부분은?',
    options: [
      { text: '눌러 보는 화면', role: 'frontend' },
      { text: '뒤에서 돌아가는 기능', role: 'backend' },
      { text: '보기 좋은 디자인', role: 'design' },
      { text: '사람들에게 소개하기', role: 'present' },
    ],
  },
]

export const scoreQuiz = ({ answers: n, did: e, wants: t }) => {
  const i = {}
  const s = {}
  for (const { key: r } of ROLES) {
    const a = QUIZ.filter((o, f) => {
      const l = n[f]
      return l != null && o.options[l]?.role === r
    }).length
    i[r] = Math.min(5, 1 + a + (e.includes(r) ? 2 : 0))
    s[r] = t.includes(r) ? 5 : 2
  }
  return { skill: i, taste: s }
}
