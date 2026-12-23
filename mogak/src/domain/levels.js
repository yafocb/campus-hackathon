export const XP_PER_POINT = 10

export const TROPHY_XP = 50

export const LEVEL_XP = [0, 30, 100, 220, 400, 650, 980, 1400, 1920, 2550]

export const levelFrom = (n) => {
  const e = Math.max(1, LEVEL_XP.filter((s) => n >= s).length)
  const t = LEVEL_XP[e - 1]
  const i = LEVEL_XP[e] ?? null
  return { level: e, next: i, ratio: i === null ? 1 : (n - t) / (i - t) }
}

export const UNLOCKS = [
  { id: 'varsity', kind: 'suit', name: '야구 점퍼', level: 1 },
  { id: 'mechanic', kind: 'suit', name: '멜빵 작업복', level: 1 },
  { id: 'hoodie', kind: 'suit', name: '토끼 후드', level: 1 },
  { id: 'pilot', kind: 'suit', name: '비행사 코트', level: 1 },
  { id: 'elf', kind: 'suit', name: '숲지기 망토', level: 2 },
  { id: 'witch', kind: 'suit', name: '마법사 로브', level: 3 },
  { id: 'neon', kind: 'suit', name: '네온 재킷', level: 5 },
  { id: 'cat', kind: 'suit', name: '고양이 우비', level: 6 },
  { id: 'astro', kind: 'suit', name: '우주복', level: 7 },
  { id: 'cyborg', kind: 'suit', name: '로봇 팔', level: 9 },
  { id: 'sky', kind: 'color', name: '하늘색', level: 1 },
  { id: 'peach', kind: 'color', name: '살구색', level: 1 },
  { id: 'desk', kind: 'furniture', name: '책상', level: 1 },
  { id: 'plant', kind: 'furniture', name: '화분', level: 1 },
  { id: 'emote', kind: 'power', name: '감정 표현', level: 2 },
  { id: 'chair', kind: 'furniture', name: '의자', level: 2 },
  { id: 'run', kind: 'power', name: '달리기', level: 3 },
  { id: 'shelf', kind: 'furniture', name: '책장', level: 3 },
  { id: 'violet', kind: 'color', name: '보라색', level: 4 },
  { id: 'bigroom', kind: 'power', name: '넓은 방', level: 4 },
  { id: 'sofa', kind: 'furniture', name: '소파', level: 4 },
  { id: 'visit', kind: 'power', name: '팀원 방 구경', level: 5 },
  { id: 'tank', kind: 'furniture', name: '어항', level: 5 },
  { id: 'star', kind: 'badge', name: '⭐ 별', level: 6 },
  { id: 'arcade', kind: 'furniture', name: '게임기', level: 6 },
  { id: 'lamp', kind: 'furniture', name: '스탠드 조명', level: 7 },
  { id: 'gold', kind: 'color', name: '금색', level: 8 },
  { id: 'piano', kind: 'furniture', name: '피아노', level: 8 },
  { id: 'gradcap', kind: 'badge', name: '🎓 학사모', level: 9 },
  { id: 'crown', kind: 'badge', name: '👑 왕관', level: 10 },
  { id: 'stand', kind: 'furniture', name: '트로피 받침대', level: 1, trophies: 1 },
  { id: 'carpet', kind: 'furniture', name: '레드카펫', level: 1, trophies: 3 },
]

export const SUIT_ORDER = ['elf', 'varsity', 'mechanic', 'witch', 'hoodie', 'pilot', 'neon', 'cat', 'astro', 'cyborg']

export const DEFAULT_SUITS = ['varsity', 'mechanic', 'hoodie', 'pilot']

export const unlockById = (n) => UNLOCKS.find((e) => e.id === n)

export const isUnlocked = (n, e, t) => e >= n.level && t >= (n.trophies ?? 0)

export const unlockRule = (n) => (n.trophies ? `트로피 ${n.trophies}개` : `레벨 ${n.level}`)

export const unlockedBetween = (n, e) => UNLOCKS.filter((t) => !t.trophies && t.level > n && t.level <= e)

export const TROPHY_RULE = { people: 3, tasks: 5, share: 0.5 }

export const TROPHY_TITLE_MAX = 16

export const trophyChecks = (n) => [
  { text: `팀원 ${TROPHY_RULE.people}명 이상`, ok: n.people >= TROPHY_RULE.people },
  { text: `작업 ${TROPHY_RULE.tasks}개 이상`, ok: n.tasks >= TROPHY_RULE.tasks },
  { text: '모든 작업이 확인까지 끝남', ok: n.progress > 1 - 1e-9 },
  { text: `내 몫의 ${TROPHY_RULE.share * 100}% 이상을 직접 끝냄`, ok: n.finished >= n.assigned * TROPHY_RULE.share },
]

export const newProfile = () => ({ xp: 0, wear: {}, trophies: [], room: [], seen: 1 })
