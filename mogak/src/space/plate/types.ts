/** 그림 룸: 그림 한 장 위에 바닥·가구·좌석·시설물 자리를 적어 놓은 방. 좌표는 모두 그림 픽셀이다. */
export type Pt = readonly [number, number]

/** 시설물이 여는 기능. ui/facilities 의 화면과 하나씩 짝을 이룬다. */
export type StationKind = 'board' | 'notice' | 'meeting' | 'archive' | 'stage' | 'rest' | 'exit'

export interface Seat {
  id: string
  name: string
  /** 앉았을 때 발이 놓이는 바닥 자리 */
  at: Pt
  /** 의자 방향. front 는 화면을 보고, back 은 화면을 등지고 앉는다 */
  face: 'front' | 'back'
  /** 앉기 전에 서는 자리 (일어나면 여기로 돌아온다) */
  from: Pt
  /** desk 는 업무 자리, lounge 는 쉬는 자리 */
  use: 'desk' | 'lounge'
  /** 앉으면 책상 위에 나타나는 노트북 */
  laptop?: string
}

export interface Station {
  id: string
  kind: StationKind
  name: string
  /** E 안내에 쓰는 동사 */
  verb: string
  icon: string
  /** 서서 쓰는 자리. 여러 곳이면 가장 가까운 곳을 본다 */
  at: readonly Pt[]
  /** 이 거리 안에 들어와야 쓸 수 있다 (바닥 거리, 그림 픽셀) */
  reach: number
  /** 이름표 자리 */
  label: Pt
}

/** 캐릭터를 가리는 물건. cut 은 보이는 윤곽, base 는 바닥에 닿는 앞쪽 선 */
export interface Cover {
  id: string
  cut: readonly Pt[]
  base: readonly Pt[]
  /** 윤곽 안쪽에 뚫린 자리 */
  holes?: readonly (readonly Pt[])[]
  /** 잎처럼 윤곽이 복잡하면 초록색만 골라 가린다. 화분 몸통은 pot 으로 따로 적는다 */
  leafy?: { pot: readonly Pt[] }
  /** gold: 금빛 테만, glow: 빛나는 만큼만 가린다 (홀로그램) */
  key?: 'gold' | 'glow'
}

export interface PlateDef {
  id: string
  image: string
  /** 그림 전체 크기와, 바닥이 있는 원래 높이 */
  size: { w: number; h: number; floor: number }
  /** 캐릭터 한 픽셀의 크기: 먼 곳과 가까운 곳 */
  scale: { far: Pt; near: Pt }
  /** 걸을 수 있는 바닥과, 그 안에서 못 지나가는 자리 */
  floor: readonly Pt[]
  solids: readonly (readonly Pt[])[]
  covers: readonly Cover[]
  seats: readonly Seat[]
  stations: readonly Station[]
  spawn: Pt
  /** 가상 팀원이 쉬러 가는 자리 */
  strolls: readonly Pt[]
  laptops?: { image: string; base: readonly Pt[]; parts: Record<string, { x: number; y: number; w: number; h: number; at: Pt }> }
  /** 기본 시점에서 꼭 보여야 하는 세로 범위 */
  show: Pt
  /** 걷는 속도의 배율. 자리가 멀리 흩어진 방에서만 정한다 */
  pace?: number
  /** 기본 시점을 얼마나 당겨 볼지 (1이면 방 너비에 맞춘다) */
  zoom?: number
  back: string
}
