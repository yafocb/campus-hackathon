import { newProfile, type Profile } from '../core/growth'
import type { Member, Project, RoleKey } from './types'
import { emptyScore, ROLES } from './roles'

const score = (v: Partial<Record<RoleKey, number>>) => ({ ...emptyScore(), ...v })

/** 데모용 팀원. 실제 서비스에서는 초대 코드로 들어온 사람들의 설문 결과가 들어온다. */
export const mockMembers = (): Member[] => [
  {
    id: 'm1',
    name: '나',
    avatarColor: '#7cf3c4',
    skill: score({ frontend: 4, design: 3, planning: 2, deck: 1, present: 1, backend: 2, pm: 3 }),
    taste: score({ frontend: 5, design: 3, planning: 2, deck: 1, present: 0, backend: 2, pm: 2 }),
    hours: 14,
    avoid: ['present'],
    strengths: '화면 구현이 빠르고 UI 감각이 있음',
    weaknesses: '사람들 앞에서 말하는 건 많이 떨림',
    bonus: 0,
    status: '작업실 입장',
    isMe: true,
  },
  {
    id: 'm2',
    name: '도윤',
    avatarColor: '#8ab4ff',
    skill: score({ planning: 4, backend: 4, pm: 3, deck: 2, present: 2, frontend: 2, design: 1 }),
    taste: score({ planning: 4, backend: 4, pm: 2, deck: 1, present: 1, frontend: 2, design: 1 }),
    hours: 18,
    avoid: [],
    strengths: '구조 설계랑 자료 조사에 강함',
    weaknesses: '디자인 감각은 자신 없음',
    bonus: 0,
    status: 'API 스펙 정리 중',
  },
  {
    id: 'm3',
    name: '하린',
    avatarColor: '#c89bff',
    skill: score({ design: 5, deck: 4, planning: 3, frontend: 2, present: 3, backend: 1, pm: 2 }),
    taste: score({ design: 5, deck: 3, planning: 2, frontend: 2, present: 2, backend: 0, pm: 1 }),
    hours: 10,
    avoid: ['backend'],
    strengths: '시각 자료 만드는 속도가 빠름',
    weaknesses: '코드 쪽은 거의 처음',
    bonus: 0,
    status: '와이어프레임 그리는 중',
  },
  {
    id: 'm4',
    name: '서우',
    avatarColor: '#ffb86b',
    skill: score({ pm: 5, present: 4, planning: 4, backend: 3, frontend: 3, deck: 3, design: 2 }),
    taste: score({ pm: 4, present: 3, planning: 4, backend: 3, frontend: 2, deck: 2, design: 1 }),
    hours: 16,
    avoid: [],
    strengths: '전체 그림 잡고 일정 조율을 잘함',
    weaknesses: '디테일 작업은 금방 지루해함',
    bonus: 0,
    status: '진척도 점검 중',
  },
]

/** 데모용 팀원의 예전 이름. 전에 저장한 기록이나 함께 쓰던 프로젝트를 열면 지금 이름으로 바꿔 준다 */
const OLD_NAMES: Record<string, string> = { m2: '환', m3: '지원', m4: '알라노' }
export const freshNames = (people: { id: string; name: string }[]): void => {
  const now = mockMembers()
  for (const p of people) if (OLD_NAMES[p.id] === p.name) p.name = now.find((m) => m.id === p.id)!.name
}

/** 데모용 팀원의 방. 놀러 갔을 때 비어 있지 않게 */
export const mockProfiles = (): Record<string, Profile> => ({
  m2: { ...newProfile(), room: [{ id: 'desk', x: 2, z: 1, turn: 0 }] },
  m3: { ...newProfile(), wear: { color: 'peach' }, room: [{ id: 'plant', x: 0, z: 0, turn: 0 }, { id: 'desk', x: 4, z: 1, turn: 1 }] },
  m4: { ...newProfile(), room: [{ id: 'plant', x: 5, z: 0, turn: 0 }] },
})

/** 이름만 적어 더한 가상 팀원. 무엇이든 보통만큼 한다고 본다 */
const COLORS = ['#ff9db5', '#9fe06e', '#f5d76e']
export const newMember = (id: string, name: string, order: number): Member => ({
  id,
  name,
  avatarColor: COLORS[order % COLORS.length],
  skill: score(Object.fromEntries(ROLES.map((r) => [r.key, 3]))),
  taste: score(Object.fromEntries(ROLES.map((r) => [r.key, r.dreaded ? 1 : 3]))),
  hours: 10,
  avoid: [],
  strengths: '',
  weaknesses: '',
  bonus: 0,
  status: '',
})

export const newProjectInfo = (): Project => ({
  name: '캡스톤 팀 프로젝트',
  inviteCode: Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join(''),
  dates: [],
  topics: [],
})
