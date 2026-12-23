import { ROLES } from '../state/roles'
import type { RoleKey } from '../state/types'

/**
 * 장단점을 직접 쓰는 대신 팀플 상황을 고르게 한다.
 * 결과는 '무엇을 맡을지'에만 쓰고, 일의 양을 줄이는 데는 쓰지 않는다.
 */
export const QUIZ: { ask: string; options: { text: string; role: RoleKey }[] }[] = [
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

export interface QuizInput {
  /** 문항마다 고른 보기 번호. 안 고르면 null */
  answers: (number | null)[]
  /** 해 본 일 */
  did: RoleKey[]
  /** 하고 싶은 일 */
  wants: RoleKey[]
}

/** 기존 Member의 skill · taste(0~5)와 같은 모양으로 돌려준다 */
export const scoreQuiz = ({ answers, did, wants }: QuizInput) => {
  const skill = {} as Record<RoleKey, number>
  const taste = {} as Record<RoleKey, number>
  for (const { key } of ROLES) {
    const picked = QUIZ.filter((q, i) => {
      const a = answers[i]
      return a != null && q.options[a]?.role === key
    }).length
    skill[key] = Math.min(5, 1 + picked + (did.includes(key) ? 2 : 0))
    taste[key] = wants.includes(key) ? 5 : 2
  }
  return { skill, taste }
}
