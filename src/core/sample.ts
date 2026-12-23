import type { RoleKey } from '../state/types'

/** 시연용 가상 데이터. 실제 과제나 사람이 아니다. */
export const SAMPLE_BRIEF = `[팀 과제] 우리 지역 축제 활성화 방안 제안
· 4인 1조로 지역 축제 한 곳을 골라 활성화 방안을 제안합니다.
· 국내외 비슷한 축제 사례를 6개 이상 조사하고 출처를 적습니다.
· 방문 경험이 있는 사람 30명 이상을 대상으로 설문을 하고 결과를 분석합니다.
· 결과는 보고서 10쪽 안팎으로 작성합니다.
· 발표자료는 15장 이내로 만들고, 마지막 수업에서 10분간 발표합니다.
· 제출 마감: 2027년 1월 8일 23시 59분
· 평가: 조사 30, 분석 30, 보고서 20, 발표 20`

export interface SamplePerson {
  name: string
  hours: number
  answers: number[]
  did: RoleKey[]
  wants: RoleKey[]
  /** 거부권을 쓸 작업 이름 */
  veto: string
}

export const SAMPLE_PEOPLE: SamplePerson[] = [
  { name: '팀원 A', hours: 10, answers: [0, 3, 2, 3, 1], did: ['planning'], wants: ['planning'], veto: '발표하기' },
  { name: '팀원 B', hours: 10, answers: [1, 1, 3, 1, 3], did: ['deck', 'pm'], wants: ['pm'], veto: 'PPT 디자인' },
  { name: '팀원 C', hours: 10, answers: [2, 1, 0, 1, 2], did: ['design'], wants: ['design'], veto: '발표하기' },
  { name: '팀원 D', hours: 10, answers: [3, 0, 1, 2, 1], did: ['backend'], wants: ['backend'], veto: 'PPT 디자인' },
]
