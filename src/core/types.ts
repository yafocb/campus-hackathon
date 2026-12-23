import type { Member, RoleKey } from '../state/types'

/** 안내문에서 뽑은 작업 하나. 대주제 > 소주제 > 작업을 펼쳐서 들고 있는다. */
export interface PlanTask {
  id: string
  topic: string
  sub: string
  title: string
  role: RoleKey
  /** 표준 시간. 사람이 아니라 작업에 붙는 값이다 */
  hours: number
  /** 먼저 끝나야 하는 작업 id */
  after: string[]
  /** 이어받는 사람이 확인할 완료 조건 */
  doneWhen: string[]
  /** 안내문의 근거 문장. 비어 있으면 안내문에 없는 추정 작업이다 */
  evidence: string
}

/** 배정에 쓰는 팀원 정보. 기존 Member를 그대로 넣을 수 있다. */
export type Person = Pick<Member, 'id' | 'name' | 'skill' | 'taste' | 'hours'> & {
  /** 몫 감면 신청. 팀이 승인해야 반영된다 */
  relief?: { percent: number; approved: boolean }
}
