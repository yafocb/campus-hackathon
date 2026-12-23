export type WorldId = 'fantasy' | 'modern' | 'steam' | 'cyber' | 'sf' | 'cafe'

export interface World {
  id: WorldId
  name: string
  place: string
  mood: string
  /** 공간을 채우는 색과 버튼·진행 막대에 쓰는 색 */
  main: string
  point: string
  /** 시안 "환경 컬러 팔레트"의 8색. 순서도 시안과 같다 */
  colors: string[]
}

/** 세계관 6종. 색은 디자인 시안의 값을 그대로 쓴다 */
export const WORLDS: World[] = [
  {
    id: 'fantasy', name: '중세 판타지', place: '별의 길드 도서관', mood: '신비로운 · 고풍스러운 · 따뜻한', main: '#773B2B', point: '#B665EC',
    // 자줏빛 음영, 참나무, 석재 중간톤, 장밋빛 석재, 길드 깃발, 마법 수정, 황금 천구의, 촛불 중심
    colors: ['#301637', '#773B2B', '#CC8D7E', '#EDBAAD', '#324948', '#B665EC', '#FBB033', '#FEF2BE'],
  },
  {
    id: 'modern', name: '현대', place: '벚꽃 캠퍼스 광장', mood: '청량한 · 화사한 · 평화로운', main: '#FFE0AA', point: '#F981B7',
    // 보랏빛 음영, 붉은 벽돌, 그늘진 포장, 햇빛 든 포장, 잎사귀, 벚꽃, 민트 배너, 파라솔
    colors: ['#483B55', '#C15240', '#FCBD88', '#FFE0AA', '#5D7C29', '#F981B7', '#97CCA1', '#FCF0D0'],
  },
  {
    id: 'steam', name: '스팀펑크', place: '시계탑 비행선 공방', mood: '빈티지한 · 기계적인 · 묵직한', main: '#81402F', point: '#CF823B',
    // 철제 음영, 적동 배관, 목재 바닥, 황동 테두리, 청록 철판, 비행선 천, 가스등, 창의 역광
    colors: ['#28212C', '#81402F', '#A66A55', '#CF823B', '#305255', '#A44335', '#F7A938', '#FDEEAC'],
  },
  {
    id: 'cyber', name: '사이버펑크', place: '옥상 데이터 클럽', mood: '몽환적인 · 강렬한 · 도시적인', main: '#110F26', point: '#29EAFB',
    // 야간 하늘, 서버 외장, 광택 타일, 반사광, 원경 간판, 이동 유도선, 홀로그램, 발광 중심
    colors: ['#110F26', '#2B2047', '#362657', '#753C93', '#0D72C8', '#FB1AB4', '#29EAFB', '#DAF9FD'],
  },
  {
    id: 'sf', name: 'SF펑크', place: '궤도 위성 정비소', mood: '미래적인 · 깨끗한 · 산업적인', main: '#E9DCDF', point: '#FB7A0F',
    // 우주 음영, 강철 프레임, 패널 그늘, 세라믹 바닥, 행성빛, 안전 난간, 상태 표시등, 작업 조명
    colors: ['#2C2F47', '#5F5B83', '#B4A5B9', '#E9DCDF', '#3663B5', '#FB7A0F', '#D7E118', '#FEF4DB'],
  },
  {
    id: 'cafe', name: '새벽 카페', place: '캠퍼스 새벽 카페', mood: '아늑한 · 차분한 · 몰입감 있는', main: '#0B0F26', point: '#FEA53F',
    // 도시 밤하늘, 벽돌 음영, 월넛 바닥, 테이블 상판, 남색 패브릭, 차분한 청록, 펜던트 조명, 창문 불빛
    colors: ['#0B0F26', '#362434', '#7C392A', '#BB5E32', '#3E3E5E', '#557E73', '#FEA53F', '#FFEBA5'],
  },
]

export const DEFAULT_WORLD: WorldId = 'cafe'

export const worldOf = (id: WorldId = DEFAULT_WORLD): World => WORLDS.find((w) => w.id === id) ?? WORLDS[5]
