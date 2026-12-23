import type { Deadline } from '../core/dates'
import type { Profile } from '../core/growth'
import type { Plan } from '../core/plan'
import type { QuizInput } from '../core/quiz'
import type { Motion } from '../core/vote'
import type { WorldId } from '../core/worlds'

/** 역할 카테고리. AI 역할 분담과 설문 문항이 모두 이 키를 공유한다. */
export type RoleKey =
  | 'planning'   // 기획/리서치
  | 'design'     // 디자인/UI
  | 'frontend'   // 프론트엔드
  | 'backend'    // 백엔드/데이터
  | 'deck'       // PPT/문서
  | 'present'    // 발표
  | 'pm'         // 일정/커뮤니케이션

export interface RoleMeta {
  key: RoleKey
  label: string
  emoji: string
  /** 모두가 기피하는 업무인지. 배정될 때 기여도 가산점이 붙는다. */
  dreaded: boolean
  color: string
}

export interface Member {
  id: string
  name: string
  avatarColor: string
  /** 역할별 자신감 0~5 (설문 결과) */
  skill: Record<RoleKey, number>
  /** 역할별 선호도 0~5 (하고 싶은 정도) */
  taste: Record<RoleKey, number>
  /** 주당 가용 시간 */
  hours: number
  /** 절대 하기 싫은 역할들 */
  avoid: RoleKey[]
  strengths: string
  weaknesses: string
  /** 배정 결과 */
  role?: RoleKey
  /** 기피 업무를 떠안아서 받은 가산점 */
  bonus: number
  /** 작업실 안에서의 상태 메시지 */
  status: string
  /** 지금 이 화면을 보는 사람인지 */
  isMe?: boolean
  /** 역량 테스트에서 고른 답 */
  quiz?: QuizInput
  /** 몫 감면 신청과 동의한 팀원. 나머지 모두의 몫이 늘어나는 일이라 전원이 동의해야 반영된다 */
  relief?: { percent: number; yes: string[] }
}

export interface Task {
  id: string
  title: string
  done: boolean
  /** 담당자 id. 맡을 사람을 찾는 중이면 비어 있다 */
  ownerId?: string
  hours: number
}

export interface SubTopic {
  id: string
  title: string
  role: RoleKey
  tasks: Task[]
}

export interface Topic {
  id: string
  title: string
  subs: SubTopic[]
}

export interface ChatMessage {
  id: string
  authorId: string
  text: string
  at: number
}

export interface Project {
  name: string
  inviteCode: string
  /** 최종 제출, 중간 일정, 발표 */
  dates: Deadline[]
  topics: Topic[]
  /** 작업실의 세계관 */
  world?: WorldId
}

/** 활동 기록 한 줄. "환님이 결과물을 올렸어요 · 자료 조사 1". 지우거나 줄이지 않는다 */
export interface Activity {
  at: number
  who: string
  what: string
  task?: string
}

/** 프로젝트 하나에 딸린 모든 것 */
export interface Quest {
  id: string
  /** 처음 온 사람이 둘러보게 채워 둔 예시 (demo.ts) */
  demo?: true
  /** ai: 역량 테스트부터, game: 테스트 없이 기피 업무 게임부터 */
  mode: 'ai' | 'game'
  /** 함께하는 사람의 id. 프로젝트마다 다르다 */
  team: string[]
  /** 나간 팀원과 나간 때. 끝낸 일과 기록은 남지만 투표, 확인, 1인 몫에서는 빠진다 */
  gone?: { id: string; at: number }[]
  project: Project
  /** 안내문에서 뽑은 할 일과 배정 결과 */
  plan: Plan
  chat: ChatMessage[]
  /** 팀에 물어본 제안과 결과 */
  motions: Motion[]
  log: Activity[]
  /** 배정에 동의하고 시작한 때. 없으면 아직 만드는 중 */
  startedAt?: number
  /** 최종 결과물을 실제로 냈다고 알린 사람. 다른 팀원이 확인해야 프로젝트를 마친다 */
  handed?: { by: string; at: number; where: string }
  finishedAt?: number
  /** 초대 코드로 함께 쓰는 프로젝트. seats는 가상 팀원의 자리에 들어온 사람(옛 id → 새 id), files는 서버에도 올려 둔 결과물 */
  shared?: { seats: Record<string, string>; files: string[] }
}

/**
 * login은 닉네임 로그인(관문), home은 대시보드(메인), project는 프로젝트 하나를 관리하는 화면,
 * campus는 홈 섬(캠퍼스 지도)에서 포털로 공간을 고르는 화면, workspace는 3D 공간
 */
export type Screen = 'login' | 'home' | 'project' | 'landing' | 'brief' | 'survey' | 'game' | 'assign' | 'campus' | 'workspace'

/** mode부터 chat까지와 members는 지금 연 프로젝트의 것을 그대로 가리킨다 */
export interface AppState extends Pick<Quest, 'mode' | 'project' | 'plan' | 'chat'> {
  screen: Screen
  /** 프로젝트 화면에서 보는 탭 */
  page: 'board' | 'mine' | 'all' | 'team' | 'files' | 'chat'
  /** 3D 공간에서 있는 곳과, 방에 있을 때 그 방의 주인 */
  place: 'office' | 'room'
  host: string
  quests: Quest[]
  current: string
  /** 이 브라우저가 아는 모든 사람. members는 그중 지금 프로젝트의 팀원 */
  people: Member[]
  readonly members: Member[]
  /** 레벨, 캐릭터, 트로피, 방. 프로젝트가 바뀌어도 사람을 따라간다 */
  profiles: Record<string, Profile>
  /** 3D 공간에서 연 창. 아래쪽 메뉴로 여닫는다 */
  panel: 'space' | 'tasks' | 'team' | 'chat' | 'look' | 'room' | 'trophy' | null
  /** 3D 공간을 보는 거리. 0 기본, 1 가까이, 2 전체 */
  view: number
}
