import type { Profile } from '../core/growth'
import type { Plan } from '../core/plan'
import type { QuizInput } from '../core/quiz'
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
  /** 몫 감면 신청. 팀이 승인해야 반영된다 */
  relief?: { percent: number; approved: boolean }
}

export interface Task {
  id: string
  title: string
  done: boolean
  /** 담당자 id */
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

export interface Deliverable {
  id: string
  name: string
  byId: string
  size: string
  at: number
}

export interface Project {
  name: string
  goal: string
  inviteCode: string
  /** 마감일 (ISO) */
  dueAt: string
  topics: Topic[]
  /** 작업실의 세계관 */
  world?: WorldId
}

/** 최근 활동 한 줄. "환님이 결과물을 올렸어요 · 자료 조사 1" */
export interface Activity {
  at: number
  who: string
  what: string
  task?: string
}

/** 프로젝트 하나에 딸린 모든 것 */
export interface Quest {
  id: string
  /** ai: 역량 테스트부터, game: 테스트 없이 기피 업무 게임부터 */
  mode: 'ai' | 'game'
  project: Project
  /** 안내문에서 뽑은 할 일과 배정 결과 */
  plan: Plan
  chat: ChatMessage[]
  files: Deliverable[]
  log: Activity[]
  /** 배정에 동의하고 시작한 때. 없으면 아직 만드는 중 */
  startedAt?: number
  finishedAt?: number
}

/**
 * login은 닉네임 로그인(관문), home은 대시보드(메인), project는 프로젝트 하나를 관리하는 화면,
 * campus는 홈 섬(캠퍼스 지도)에서 포털로 공간을 고르는 화면, workspace는 3D 공간
 */
export type Screen = 'login' | 'home' | 'project' | 'landing' | 'brief' | 'survey' | 'game' | 'assign' | 'campus' | 'workspace'

/** mode부터 files까지는 지금 연 프로젝트의 것을 그대로 가리킨다 */
export interface AppState extends Pick<Quest, 'mode' | 'project' | 'plan' | 'chat' | 'files'> {
  screen: Screen
  /** 프로젝트 화면에서 보는 탭 */
  page: 'mine' | 'all' | 'team' | 'files' | 'chat'
  /** 3D 공간에서 있는 곳과, 방에 있을 때 그 방의 주인 */
  place: 'office' | 'room'
  host: string
  quests: Quest[]
  current: string
  members: Member[]
  /** 레벨, 캐릭터, 트로피, 방. 프로젝트가 바뀌어도 사람을 따라간다 */
  profiles: Record<string, Profile>
  /** 3D 공간에서 연 창. 아래쪽 메뉴로 여닫는다 */
  panel: 'space' | 'tasks' | 'team' | 'chat' | 'look' | 'room' | 'trophy' | null
  /** 3D 공간을 보는 거리. 0 기본, 1 가까이, 2 전체 */
  view: number
}
