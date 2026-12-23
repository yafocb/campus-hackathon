export const WORLDS = [
  {
    id: 'fantasy',
    name: '중세 판타지',
    place: '별의 길드 도서관',
    mood: '신비로운 · 고풍스러운 · 따뜻한',
    main: '#773B2B',
    point: '#B665EC',
    colors: ['#301637', '#773B2B', '#CC8D7E', '#EDBAAD', '#324948', '#B665EC', '#FBB033', '#FEF2BE'],
  },
  {
    id: 'modern',
    name: '현대',
    place: '벚꽃 캠퍼스 광장',
    mood: '청량한 · 화사한 · 평화로운',
    main: '#FFE0AA',
    point: '#F981B7',
    colors: ['#483B55', '#C15240', '#FCBD88', '#FFE0AA', '#5D7C29', '#F981B7', '#97CCA1', '#FCF0D0'],
  },
  {
    id: 'steam',
    name: '스팀펑크',
    place: '시계탑 비행선 공방',
    mood: '빈티지한 · 기계적인 · 묵직한',
    main: '#81402F',
    point: '#CF823B',
    colors: ['#28212C', '#81402F', '#A66A55', '#CF823B', '#305255', '#A44335', '#F7A938', '#FDEEAC'],
  },
  {
    id: 'cyber',
    name: '사이버펑크',
    place: '옥상 데이터 클럽',
    mood: '몽환적인 · 강렬한 · 도시적인',
    main: '#110F26',
    point: '#29EAFB',
    colors: ['#110F26', '#2B2047', '#362657', '#753C93', '#0D72C8', '#FB1AB4', '#29EAFB', '#DAF9FD'],
  },
  {
    id: 'sf',
    name: 'SF펑크',
    place: '궤도 위성 정비소',
    mood: '미래적인 · 깨끗한 · 산업적인',
    main: '#E9DCDF',
    point: '#FB7A0F',
    colors: ['#2C2F47', '#5F5B83', '#B4A5B9', '#E9DCDF', '#3663B5', '#FB7A0F', '#D7E118', '#FEF4DB'],
  },
  {
    id: 'cafe',
    name: '새벽 카페',
    place: '캠퍼스 새벽 카페',
    mood: '아늑한 · 차분한 · 몰입감 있는',
    main: '#0B0F26',
    point: '#FEA53F',
    colors: ['#0B0F26', '#362434', '#7C392A', '#BB5E32', '#3E3E5E', '#557E73', '#FEA53F', '#FFEBA5'],
  },
]

export const DEFAULT_WORLD = 'cafe'

export const worldOf = (n = DEFAULT_WORLD) => WORLDS.find((e) => e.id === n) ?? WORLDS[5]
