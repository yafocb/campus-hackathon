import type { RoleKey } from '../state/types'

/**
 * 작업별 표준 시간표 (팀이 정한 가상 데이터).
 * 규칙이든 AI든 여기서 종류만 고르고, 시간은 지어내지 않는다.
 */
export interface Standard {
  topic: string
  sub: string
  title: string
  role: RoleKey
  hours: number
  /** 안내문에 분량이 있을 때: 시간 = 분량 × per */
  per?: number
  after: string[]
  /** n은 안내문의 분량, limit은 그 뒤에 붙은 말 (이내, 이상, 안팎). 없으면 "분량" */
  doneWhen: (n?: number, limit?: string) => string[]
}

const beforeWriting = ['research_sum', 'survey_read', 'interview_run', 'data']

export const STANDARD = {
  research_a: {
    topic: '조사', sub: '자료 조사', title: '자료 조사 1', role: 'planning', hours: 4, after: [],
    doneWhen: (n) => [`열리는 출처 ${n ? Math.ceil(n / 2) : 3}개 이상`, '출처마다 요약 3줄', '본인 의견 한 문단'],
  },
  research_b: {
    topic: '조사', sub: '자료 조사', title: '자료 조사 2', role: 'planning', hours: 4, after: [],
    doneWhen: (n) => [`열리는 출처 ${n ? Math.ceil(n / 2) : 3}개 이상`, '출처마다 요약 3줄', '본인 의견 한 문단'],
  },
  research_sum: {
    topic: '조사', sub: '자료 조사', title: '조사 내용 정리', role: 'planning', hours: 2, after: ['research_a', 'research_b'],
    doneWhen: () => ['겹치는 내용 합치기', '결과물에 쓸 순서로 정리', '출처 목록'],
  },
  survey_make: {
    topic: '설문', sub: '설문 진행', title: '설문 문항 만들기', role: 'planning', hours: 3, after: [],
    doneWhen: () => ['문항 10개 안팎', '무엇을 알아내려는지 한 줄', '팀원 한 명이 미리 응답해 보기'],
  },
  survey_run: {
    topic: '설문', sub: '설문 진행', title: '설문 돌리고 모으기', role: 'pm', hours: 2, after: ['survey_make'],
    doneWhen: (n) => [`응답 ${n ?? 30}명 이상`, '이름과 연락처를 지운 응답 파일', '이상한 응답 표시'],
  },
  survey_read: {
    topic: '설문', sub: '설문 결과', title: '설문 결과 분석', role: 'backend', hours: 5, after: ['survey_run'],
    doneWhen: () => ['표나 그래프 3개 이상', '눈에 띄는 결과 3줄', '계산한 파일'],
  },
  interview_make: {
    topic: '인터뷰', sub: '인터뷰 진행', title: '인터뷰 질문 만들기', role: 'planning', hours: 2, after: [],
    doneWhen: () => ['질문 5개 이상', '대상과 일정', '개인정보 없이 기록하는 방법'],
  },
  interview_run: {
    topic: '인터뷰', sub: '인터뷰 진행', title: '인터뷰하고 정리하기', role: 'pm', hours: 4, after: ['interview_make'],
    doneWhen: (n) => [`${n ?? 3}명 이상 진행`, '사람마다 요약', '인용할 말 표시'],
  },
  data: {
    topic: '분석', sub: '데이터 분석', title: '데이터 분석', role: 'backend', hours: 5, after: [],
    doneWhen: () => ['표나 그래프 3개 이상', '데이터 출처', '계산한 파일'],
  },
  app_plan: {
    topic: '개발', sub: '설계', title: '화면 흐름 설계', role: 'design', hours: 4, after: ['research_sum'],
    doneWhen: () => ['화면 목록', '화면마다 버튼과 이동', '팀원 확인'],
  },
  app_front: {
    topic: '개발', sub: '구현', title: '화면 만들기', role: 'frontend', hours: 6, after: ['app_plan'],
    doneWhen: () => ['설계한 화면이 모두 열림', '휴대폰에서도 보임', '실행 방법'],
  },
  app_back: {
    topic: '개발', sub: '구현', title: '기능·데이터 만들기', role: 'backend', hours: 6, after: ['app_plan'],
    doneWhen: () => ['핵심 기능 작동', '잘못된 입력 처리', '실행 방법'],
  },
  app_test: {
    topic: '개발', sub: '구현', title: '테스트와 오류 수정', role: 'frontend', hours: 3, after: ['app_front', 'app_back'],
    doneWhen: () => ['처음부터 끝까지 한 번 작동', '찾은 오류 목록', '고친 내용'],
  },
  video_plan: {
    topic: '영상', sub: '영상 제작', title: '영상 대본', role: 'planning', hours: 3, after: ['research_sum'],
    doneWhen: (n, limit = '분량') => [`${n ?? 3}분 ${limit}`, '장면 순서', '필요한 소품과 장소'],
  },
  video_shoot: {
    topic: '영상', sub: '영상 제작', title: '촬영', role: 'pm', hours: 4, after: ['video_plan'],
    doneWhen: () => ['대본의 장면 모두 촬영', '원본 파일', '다시 찍을 장면 표시'],
  },
  video_edit: {
    topic: '영상', sub: '영상 제작', title: '영상 편집', role: 'design', hours: 6, after: ['video_shoot'],
    doneWhen: () => ['제출 길이에 맞춤', '자막', '음악과 이미지 출처'],
  },
  poster: {
    topic: '디자인', sub: '시각물', title: '포스터 만들기', role: 'design', hours: 5, after: ['research_sum'],
    doneWhen: () => ['제출 크기에 맞춤', '글자가 멀리서도 읽힘', '이미지 출처'],
  },
  report_draft: {
    topic: '보고서', sub: '보고서 작성', title: '보고서 초안', role: 'deck', hours: 6, per: 0.6, after: beforeWriting,
    doneWhen: (n, limit = '분량') => [`${n ?? 10}쪽 ${limit}`, '목차대로 빠짐없이', '인용한 곳에 출처'],
  },
  report_final: {
    topic: '보고서', sub: '보고서 작성', title: '보고서 통합·교정', role: 'deck', hours: 3, after: ['report_draft'],
    doneWhen: () => ['용어와 말투 통일', '맞춤법 확인', '제출 형식에 맞춘 파일'],
  },
  script: {
    topic: '발표', sub: '발표 준비', title: '발표 원고', role: 'present', hours: 3,
    after: ['report_draft', 'app_test', 'video_edit', ...beforeWriting],
    doneWhen: (n, limit = '분량') => [`말로 ${n ?? 10}분 ${limit}`, '첫 문장과 마지막 문장', '예상 질문 3개'],
  },
  slides: {
    topic: '발표', sub: '발표 준비', title: 'PPT 디자인', role: 'deck', hours: 6, per: 0.4, after: ['script'],
    doneWhen: (n, limit = '분량') => [n ? `${n}장 ${limit}` : '원고 내용이 모두 들어감', '글꼴과 색 통일', '이미지 출처'],
  },
  talk: {
    topic: '발표', sub: '발표', title: '발표하기', role: 'present', hours: 3, after: ['slides'],
    doneWhen: (n) => [`${n ?? 10}분 안에 끝내는 연습 2번`, '질문 답변 준비', '발표 파일 확인'],
  },
  pm: {
    topic: '운영', sub: '팀 운영', title: '일정·회의록 관리', role: 'pm', hours: 2, after: [],
    doneWhen: () => ['회의마다 결정한 내용', '작업별 마감일', '늦어진 작업 표시'],
  },
} satisfies Record<string, Standard>

export type Kind = keyof typeof STANDARD

export const isKind = (v: unknown): v is Kind => typeof v === 'string' && Object.hasOwn(STANDARD, v)

export const hoursFor = (kind: Kind, n?: number): number => {
  const s: Standard = STANDARD[kind]
  return s.per && n ? Math.min(12, Math.max(2, Math.round(n * s.per))) : s.hours
}
