/**
 * 장소마다 무엇을 어디에 놓는지 적은 배치표. 그리는 일은 tiles.ts가 한다.
 *
 * - 그림 이름: 'fantasy-6'은 src/assets/tiles, 'fa-05'·'my-lamp'는 src/assets/furniture 의 파일이다.
 *   (fa 판타지, mo 현대, st 스팀, cy 사이버, sp 우주, my 개인 공간)
 * - 좌표: 방 한가운데가 (0, 0). x는 오른쪽, z는 앞쪽(화면 아래)이 +다. z는 그림 맨 아래가 닿는 자리다.
 * - 크기: SIZE 표 하나로 정한다. 모든 가구가 사람 키에 맞는 같은 비율이 된다. 벽처럼 큰 것만 w로 따로 적는다.
 * - 방향: 왼쪽 가구는 오른쪽을, 오른쪽 가구는 왼쪽을 보도록 tiles.ts가 알아서 뒤집는다.
 * - 이음: 벽과 난간에 붙는 물건은 lean으로 벽의 기울기에 맞춰 편다. 그래야 옆 물건과 한 줄로 이어진다.
 */

/** 바닥 모양. 네 모서리를 비스듬히 자른 팔각형이다. back/front는 잘라내는 [가로, 세로] */
export interface Shape {
  w: number
  d: number
  back: [number, number]
  front: [number, number]
}

/** 팀 작업실 바닥 */
export const HALL: Shape = { w: 40, d: 25, back: [9, 3.1], front: [9, 3.1] }

/** 역할 7개가 앉는 책상 자리. 한가운데를 둥글게 둘러싼다. 뒤 가운데는 큰 책상, 앞 가운데는 포탈이다 */
export const SEATS: [number, number][] = [
  [-8.5, 6], [-10.6, 0.1], [-8.5, -5.8], [0, -8.2], [8.5, -5.8], [10.6, 0.1], [8.5, 6],
]

/** 섬으로 나가는 포탈 자리 (작업실은 앞 가운데) */
export const HALL_EXIT: [number, number] = [0, 10.2]

/** 작업실 가구는 내 방보다 사람이 크게 보이는 만큼 키운다 */
export const OFFICE_SCALE = 1.5

/** 그림의 가로 길이. 내 방 기준이고, 사람 키가 2일 때의 크기다 */
export const SIZE: Record<string, number> = {
  'fantasy-2': 2.94, 'fantasy-3': 2.68, 'fantasy-4': 2.89, 'fantasy-5': 2.29, 'fantasy-6': 2.31, 'fantasy-7': 0.99, 'fantasy-8': 2.5, 'fantasy-9': 1.99, 'fantasy-10': 0.84, 'fantasy-11': 2.49, 'fantasy-12': 1.5, 'fantasy-13': 0.94, 'fantasy-14': 0.93, 'fantasy-15': 1,
  'fa-01': 2.34, 'fa-02': 1.71, 'fa-03': 1.73, 'fa-04': 1.48, 'fa-05': 2.1, 'fa-06': 1.85, 'fa-07': 2.11, 'fa-08': 1.34, 'fa-09': 1.98, 'fa-10': 2.88, 'fa-11': 2.56, 'fa-12': 2.56, 'fa-13': 1.76, 'fa-14': 1.64, 'fa-15': 2.13, 'fa-16': 1.71,
  'modern-2': 2.48, 'modern-3': 2.38, 'modern-4': 3.18, 'modern-5': 3.39, 'modern-6': 0.95, 'modern-7': 1.99, 'modern-8': 2.57, 'modern-9': 2.51, 'modern-10': 2.11, 'modern-11': 2.03, 'modern-12': 2.09, 'modern-13': 0.98, 'modern-14': 1.8, 'modern-15': 0.98,
  'mo-01': 2.21, 'mo-02': 2.3, 'mo-03': 1.05, 'mo-04': 1.22, 'mo-05': 1.92, 'mo-06': 1.06, 'mo-07': 0.99, 'mo-08': 1.76, 'mo-09': 1.46, 'mo-10': 2.67, 'mo-11': 1.76, 'mo-12': 0.94, 'mo-13': 1.77, 'mo-14': 2, 'mo-15': 2, 'mo-16': 2.29,
  'steam-2': 3.74, 'steam-3': 1.12, 'steam-4': 1.9, 'steam-5': 2.38, 'steam-6': 2.18, 'steam-7': 2.08, 'steam-8': 2.48, 'steam-9': 2.14, 'steam-10': 0.85, 'steam-11': 2.39, 'steam-12': 1.5, 'steam-13': 1.39, 'steam-14': 0.8, 'steam-15': 1.29,
  'st-01': 2.17, 'st-02': 2.02, 'st-03': 1.52, 'st-04': 0.97, 'st-05': 1.78, 'st-06': 1.94, 'st-07': 1.95, 'st-08': 1.09, 'st-09': 1.43, 'st-10': 2.51, 'st-11': 1.93, 'st-12': 2.66, 'st-13': 1.96, 'st-14': 2.13, 'st-15': 2, 'st-16': 1.92,
  'cyber-2': 2.49, 'cyber-3': 2.18, 'cyber-4': 3.09, 'cyber-5': 1.74, 'cyber-6': 2.58, 'cyber-7': 2.18, 'cyber-8': 2.7, 'cyber-9': 2.29, 'cyber-10': 1.19, 'cyber-11': 2.49, 'cyber-12': 1.89, 'cyber-13': 1.64, 'cyber-14': 0.95, 'cyber-15': 1.79,
  'cy-01': 2.22, 'cy-02': 2.29, 'cy-03': 1.45, 'cy-04': 1, 'cy-05': 1.83, 'cy-06': 1.98, 'cy-07': 1.64, 'cy-08': 1.06, 'cy-09': 1.14, 'cy-10': 2.77, 'cy-11': 1.96, 'cy-12': 2.6, 'cy-13': 2.24, 'cy-14': 2.08, 'cy-15': 2.2, 'cy-16': 2.38,
  'sf-2': 2.73, 'sf-3': 2.19, 'sf-4': 3.14, 'sf-5': 2.23, 'sf-6': 2.55, 'sf-7': 1.14, 'sf-8': 2.91, 'sf-9': 2.06, 'sf-10': 1.19, 'sf-11': 1.95, 'sf-12': 0.94, 'sf-13': 1.38, 'sf-14': 1.28, 'sf-15': 1.23,
  'sp-01': 2.4, 'sp-02': 2.03, 'sp-03': 1.51, 'sp-04': 2.15, 'sp-05': 1.82, 'sp-06': 1.87, 'sp-07': 1.93, 'sp-08': 1.17, 'sp-09': 1.21, 'sp-10': 2.69, 'sp-11': 2.48, 'sp-12': 1.29, 'sp-13': 1.87, 'sp-14': 2.11, 'sp-15': 2.02, 'sp-16': 2.29,
  'my-turntable': 1.05, 'my-crate': 1.6, 'my-speaker': 0.98, 'my-amp': 0.86, 'my-phones': 0.62, 'my-chair': 1.6, 'my-tea': 1.05, 'my-lamp': 0.95, 'my-desk': 1.95, 'my-shelf': 1.95, 'my-bed': 2.5, 'my-plant': 1.35, 'my-fridge': 1.25, 'my-pouf': 0.95, 'my-guitar': 1, 'my-computer': 1.65,
}

/** 앞면이 오른쪽을 보게 그려진 그림. 나머지는 왼쪽을 보거나 앞뒤가 없다 */
export const FACES_RIGHT = new Set([
  'modern-2', 'modern-3', 'modern-4', 'modern-7', 'modern-10', 'modern-11', 'modern-12', 'modern-13', 'modern-14', 'modern-15',
  'steam-7', 'steam-9', 'steam-11', 'steam-12', 'cyber-2', 'cyber-3', 'cyber-4', 'cyber-5', 'cyber-6', 'cyber-9', 'cyber-11', 'cyber-12', 'cyber-13', 'cyber-15',
  'sf-2', 'sf-3', 'sf-4', 'sf-6', 'sf-9', 'sf-13', 'sf-14', 'sf-15', 'sp-10',
  'my-turntable', 'my-crate', 'my-speaker', 'my-amp', 'my-phones', 'my-chair', 'my-desk', 'my-shelf', 'my-bed', 'my-fridge', 'my-guitar', 'my-computer',
])

/** 벽이나 난간에 붙이는 그림의 앞면 바닥선 기울기(오른쪽으로 올라가면 +). 이만큼 펴고 눕혀서 벽과 한 줄로 맞춘다 */
export const SLOPE: Record<string, number> = {
  'fantasy-2': -0.132, 'fantasy-4': -0.132, 'fantasy-6': -0.132, 'fantasy-11': -0.21,
  'fa-05': -0.09, 'fa-06': -0.07, 'fa-07': -0.05,
  'modern-2': 0.225, 'modern-4': 0.225, 'modern-7': 0.33,
  'mo-02': -0.09, 'mo-05': -0.09, 'mo-06': -0.13, 'mo-14': -0.05,
  'steam-2': -0.145, 'steam-7': 0.34,
  'st-02': -0.11, 'st-05': -0.08, 'st-06': -0.05, 'st-07': -0.05, 'st-15': -0.05, 'st-16': -0.06,
  'cyber-2': 0.25, 'cyber-3': 0.37, 'cyber-4': 0.25, 'cyber-5': 0.3, 'cyber-6': 0.24, 'cyber-13': 0.26,
  'cy-06': -0.12, 'cy-10': -0.12, 'cy-13': -0.06,
  'sf-2': 0.24, 'sf-3': 0.28, 'sf-4': 0.24,
  'sp-05': -0.21, 'sp-06': -0.19, 'sp-07': -0.18, 'sp-13': -0.1,
  'my-shelf': 0.22, 'my-crate': 0.18, 'my-fridge': 0.17,
}

export interface Item {
  art: string
  x: number
  z: number
  /** 가로 길이를 따로 정할 때 */
  w?: number
  /** 바닥에서 띄우는 높이 */
  y?: number
  /** 벽에 붙일 때 앞면 바닥선을 이 기울기로 맞춘다. 곧은 벽은 0 */
  lean?: number
  /** 저절로 정한 방향을 뒤집는다 */
  turn?: boolean
  /** 둘레를 비추는 등 */
  lamp?: boolean
  /** 막지 않는다(지나갈 수 있다) */
  soft?: boolean
}

type More = Omit<Item, 'art' | 'x' | 'z'>
const at = (art: string, x: number, z: number, more: More = {}): Item => ({ art, x, z, ...more })
/** 좌우 대칭으로 두 개 */
const pair = (art: string, x: number, z: number, more: More = {}): Item[] => [at(art, -x, z, more), at(art, x, z, more)]

/** 바닥에 까는 둥근 깔개 [x, z, 가로, 세로] */
export type Rug = [number, number, number, number]

interface Layout {
  /** 뒷벽 높이. 창이 있으면 바깥 풍경이 보인다 */
  wall: number
  window?: boolean
  rugs?: Rug[]
}

type Piece = string | [art: string, w: number]

/**
 * 방 모양에 맞춰 물건을 빈틈없이 잇는 자. 물건 끝이 서로 맞물리게(lap) 겹쳐 이음매를 없앤다.
 * scale은 SIZE에 곱하는 크기다.
 */
export const ruler = ({ w, d, back, front }: Shape, scale: number) => {
  const [half, end] = [w / 2, d / 2]
  /** 비스듬한 벽이 화면에서 기우는 정도. 앞 가장자리도 같은 기울기로 깎는다 */
  const lean = (back[1] / back[0]) * Math.sin((40 * Math.PI) / 180)
  const size = (p: Piece): [string, number] => (typeof p === 'string' ? [p, SIZE[p] * scale] : p)

  return {
    /** 꺾인 뒷벽을 따라 안쪽 모서리에서 바깥으로 잇는다. side: 왼쪽 -1, 오른쪽 1. from: 시작하는 x */
    wing: (side: number, pieces: Piece[], from: number, lap = 0.12): Item[] => {
      let edge = from
      return pieces.map((p) => {
        const [art, w] = size(p)
        const x = edge + w / 2
        edge += w * (1 - lap)
        return at(art, side * x, ((x - half + back[0]) / back[0]) * back[1] - end + 0.7 * scale, { w, lean: -side * lean })
      })
    },
    /** 곧은 뒷벽을 따라 가운데 쪽 x1에서 모서리 쪽 x2까지 좌우 대칭으로 채운다. 폭은 칸에 맞게 조금 늘고 준다 */
    wall: (art: string, w: number, x1: number, x2: number, z: number, lap = 0.1): Item[] => {
      const step = w * (1 - lap)
      const n = Math.max(1, Math.round((x2 - x1) / step))
      return Array.from({ length: n }, (_, i) => pair(art, x1 + ((i + 0.5) * (x2 - x1)) / n, z - i * 0.01, { w: (w * (x2 - x1)) / n / step, lean: 0 })).flat()
    },
    /** 앞 가장자리를 따라 난간이나 화단을 두른다. 바깥 모서리에서 포탈 길 앞(gate)까지, 좌우 대칭. 여러 개를 주면 번갈아 놓는다 */
    fence: (pieces: [art: string, w: number][], lap: number, gate: number): Item[] => {
      const step = (pieces.reduce((a, [, w]) => a + w, 0) / pieces.length) * (1 - lap)
      const items: Item[] = []
      const lay = (len: number, put: (t: number) => [x: number, z: number, lean: number]) => {
        const n = Math.max(1, Math.round(len / step))
        for (let i = 0; i < n; i++) {
          const [art, w] = pieces[(items.length / 2) % pieces.length]
          const [x, z, slope] = put((i + 0.5) / n)
          for (const s of [-1, 1]) items.push(at(art, s * x, z - 0.12, { w: (w * len) / n / step, lean: s * slope }))
        }
      }
      lay(front[0], (t) => [half - t * front[0], end - front[1] + t * front[1], lean])
      lay(half - front[0] - gate, (t) => [half - front[0] - t * (half - front[0] - gate), end, 0])
      return items
    },
  }
}

const hall = ruler(HALL, OFFICE_SCALE)

/** 팀 작업실 배치. 가운데를 책상이 둘러싸고, 네 귀퉁이는 저마다 쓰임이 있는 자리다. 뒤는 벽, 앞은 난간과 포탈이다 */
export const OFFICE: Record<string, Layout & { desk: string; lead: string; items: Item[] }> = {
  // 별의 길드 도서관
  fantasy: {
    wall: 5.8, desk: 'fantasy-9', lead: 'fa-01',
    rugs: [[-15.9, -2.7, 7.6, 6.4], [15.9, -2.7, 7.6, 6.4]],
    items: [
      at('fantasy-8', 0, 1.5, { w: 6, soft: true }),
      at('fantasy-2', 0, -11.5, { w: 5.6, lean: 0 }), ...pair('fantasy-6', 4.4, -11.55, { w: 3.8, lean: 0 }), ...pair('fantasy-6', 7.8, -11.6, { w: 3.8, lean: 0 }), ...pair('fantasy-3', 11.3, -10.5, { w: 4.6 }),
      // 왼쪽 벽: 기록 보관장
      ...hall.wing(-1, [['fa-06', 2.6], ['fa-07', 2.95], ['fa-06', 2.6]], 12.6),
      // 오른쪽 벽: 약초와 연금술
      ...hall.wing(1, ['fa-05', 'fantasy-11'], 13.1),
      // 독서 쉼터
      at('fa-08', -15.6, -5, { lamp: true }), at('fa-11', -17.5, -3), at('fa-04', -13.7, -2.7, { turn: true }), at('my-tea', -15.5, -1.2, { w: 1.7 }), at('fantasy-15', -17.7, -0.7, { w: 1.2 }),
      // 숲속 낮잠 자리
      at('fa-10', -17, 5), at('fa-09', -13.6, 4.6, { w: 2.4, lamp: true }), at('fantasy-12', -14.4, 6.6, { w: 2 }),
      // 연금술 자리
      at('fa-02', 13.6, -3.6), at('fa-14', 18.1, -3.4), at('fa-16', 15.9, -1.5), at('fantasy-14', 17.9, -0.9, { w: 1.3 }),
      // 직조 공방
      at('fa-15', 17.4, 4.8), at('fa-13', 14, 4.8), at('fantasy-10', 15.8, 6.5, { w: 1.2 }), at('fantasy-15', 17.6, 7.1, { w: 1.1 }),
      ...hall.fence([['fantasy-12', 2.5], ['fa-09', 1.7]], 0.1, 3.4), ...pair('fantasy-13', 3, 11.6, { lamp: true }),
    ],
  },
  // 벚꽃 캠퍼스 광장
  modern: {
    wall: 1.6, desk: 'modern-11', lead: 'mo-01',
    rugs: [],
    items: [
      at('modern-8', 0, 1.5, { w: 5.2, soft: true }),
      at('modern-4', 0, -11.1, { w: 7, lean: 0 }), ...pair('modern-2', 5.7, -11.5, { w: 5.6, lean: 0 }), ...pair('modern-5', 11.2, -10, { w: 6.4 }), ...pair('modern-6', 4.4, -8.8, { lamp: true }),
      // 왼쪽 담: 집중 학습석
      ...hall.wing(-1, ['mo-02', 'mo-02'], 13, 0.04),
      // 오른쪽 담: 사물함과 3D 프린터
      ...hall.wing(1, ['mo-05', 'mo-14', 'mo-06'], 12.8, 0.08),
      // 파라솔 테라스
      at('modern-9', -17.6, -2.4), at('modern-9', -13.9, -3.4), at('modern-7', -15.6, -0.4, { w: 2.6 }),
      // 잔디 라운지
      at('mo-08', -18.7, 3, { lamp: true }), at('mo-10', -17, 5), at('mo-11', -13.4, 4.6, { turn: true }), at('mo-12', -15, 6.6),
      // 야외 작업장
      at('mo-15', 13.9, -3.4), at('mo-16', 17.6, -3), at('mo-13', 15.8, -0.6), at('mo-09', 18.8, -0.2),
      // 안내판 앞 쉼터
      at('modern-14', 17.4, 3.4, { w: 3.2 }), at('modern-10', 16.9, 5.8), at('modern-13', 14, 5.2),
      ...hall.fence([['modern-7', 2.7]], 0.1, 3.4), ...pair('modern-6', 3, 11.4, { lamp: true }), at('modern-12', -8.4, 10.6), at('modern-12', -5.9, 10.9),
    ],
  },
  // 시계탑 비행선 공방
  steam: {
    wall: 5.8, desk: 'steam-9', lead: 'st-01',
    rugs: [[-15.9, -2.7, 7.6, 6.4], [15.9, -2.7, 7.6, 6.4]],
    items: [
      at('steam-8', 0, 1.5, { w: 5.4, soft: true }),
      at('steam-2', 0, -11.4, { w: 7.8, lean: 0 }), ...pair('steam-3', 4.7, -11.3, { w: 1.8 }), ...pair('steam-5', 7.7, -10.9, { w: 4 }), ...pair('steam-3', 10.8, -11.1, { w: 1.8 }),
      // 왼쪽 벽: 설계 자료실
      ...hall.wing(-1, ['st-06', 'st-07', 'st-05'], 11.9),
      // 오른쪽 벽: 증기 설비
      ...hall.wing(1, ['st-15', 'st-16', 'st-02'], 11.9),
      // 선장 라운지
      at('st-08', -15.6, -4.9, { lamp: true }), at('st-10', -17.5, -3), at('st-03', -13.6, -2.7, { turn: true }), at('my-tea', -15.5, -1.1, { w: 1.7 }),
      // 승무원 침실
      at('st-12', -17.2, 5), at('st-11', -13.6, 5.2, { turn: true }), at('steam-15', -15.3, 7),
      // 인쇄와 선반 공방
      at('st-13', 13.9, -3.4), at('st-14', 17.6, -3), at('steam-13', 15.7, -0.8),
      // 정비대
      at('steam-11', 17.2, 4.8), at('st-09', 13.9, 4.4, { lamp: true }), at('steam-10', 15.3, 6.3, { w: 1.2 }),
      ...hall.fence([['steam-7', 2.8]], 0.2, 3.4), ...pair('steam-14', 2.8, 11.6, { lamp: true }),
    ],
  },
  // 옥상 데이터 클럽
  cyber: {
    wall: 4.8, window: true, desk: 'cyber-9', lead: 'cy-01',
    rugs: [[-15.9, -2.7, 7.6, 6.4], [15.9, -2.7, 7.6, 6.4]],
    items: [
      at('cyber-8', 0, 1.5, { w: 6, soft: true }),
      at('cyber-4', 0, -11.3, { w: 6.8, lean: 0 }), ...pair('cyber-2', 5.4, -11.6, { w: 4.6, lean: 0 }), ...pair('cyber-5', 8.8, -11.3, { w: 2.8, lean: 0 }), ...pair('cyber-5', 11.1, -11.1, { w: 2.8 }),
      // 왼쪽 벽: 수면 캡슐과 택배함
      ...hall.wing(-1, ['cy-10', 'cy-06'], 12.4),
      // 오른쪽 벽: 오락기와 자판기
      ...hall.wing(1, ['cyber-13', ['cy-13', 3], ['cy-13', 3]], 12),
      // 클럽 라운지
      at('cy-09', -15.6, -4.9, { lamp: true }), at('cyber-11', -17.5, -3), at('cy-11', -13.5, -2.7, { turn: true }), at('cyber-15', -15.5, -0.9),
      // 달빛 그네
      at('cy-12', -16.9, 5), at('cy-03', -13.6, 5.2, { turn: true }), at('my-plant', -18.9, 6, { w: 1.9 }),
      // 심야 국수 바
      at('cy-16', 16.2, -3.6, { w: 4.2 }), at('cy-04', 14.6, -1.9), at('cy-04', 16.2, -1.6), at('cy-04', 17.8, -1.3),
      // 드론과 의수 정비소
      at('cy-14', 13.9, 4.6), at('cy-15', 17.4, 4.8), at('cy-07', 15.6, 6.6),
      ...hall.fence([['cyber-3', 2.8]], 0.12, 3.4), ...pair('cy-08', 3, 11.5, { lamp: true }),
    ],
  },
  // 궤도 위성 정비소
  sf: {
    wall: 5.6, window: true, desk: 'sf-9', lead: 'sp-01',
    rugs: [[-15.9, -2.7, 7.6, 6.4], [15.9, -2.7, 7.6, 6.4]],
    items: [
      at('sf-8', 0, 1.5, { w: 6.4, soft: true }),
      at('sf-4', 0, -11.2, { w: 6.8, lean: 0 }), ...pair('sf-2', 6, -11.6, { w: 5.8, lean: 0 }), ...pair('sf-7', 10.4, -11, { w: 2.3 }),
      // 왼쪽 벽: 우주복 보관실
      ...hall.wing(-1, ['sp-05', 'sp-07', 'sp-06'], 11.8),
      // 오른쪽 벽: 수경 재배
      ...hall.wing(1, ['sp-13', 'sp-13', 'sp-13'], 11.8, 0.1),
      // 승무원 휴게실
      at('sp-09', -15.4, -5, { lamp: true }), at('sp-11', -17.4, -2.8), at('sp-12', -13.7, -2.4), at('sf-13', -15.3, -0.8, { w: 1.9 }),
      // 회복과 훈련
      at('sp-10', -17, 5), at('sp-04', -13.6, 6),
      // 분석실
      at('sp-02', 13.9, -3.4), at('sp-15', 17.6, -3), at('sf-12', 15.8, -0.8, { w: 1.4 }),
      // 정비 구역
      at('sf-6', 17.2, 4.4), at('sf-11', 13.9, 5.2), at('sf-15', 15.7, 6.6, { w: 1.7 }), at('sf-14', 18.6, 6.4),
      ...hall.fence([['sf-3', 2.8]], 0.08, 3.4), ...pair('sp-08', 2.9, 11.4, { lamp: true }), ...pair('sp-08', 2.9, 9.2, { lamp: true, soft: true }),
    ],
  },
  // 캠퍼스 새벽 카페
  cafe: {
    wall: 5.4, window: true, desk: 'modern-11', lead: 'my-desk',
    rugs: [[-15.9, -2.7, 7.6, 6.4], [15.9, -2.7, 7.6, 6.4]],
    items: [
      at('my-crate', 0, 1.3, { w: 3.6, soft: true }), at('my-turntable', 0, 1.31, { w: 2.1, y: 2.35, soft: true }), at('my-speaker', -2.8, 1.5, { w: 1.7, soft: true }), at('my-speaker', 2.8, 1.5, { w: 1.7, soft: true }),
      // 창가: 책장과 음반장
      ...pair('my-shelf', 9.6, -11.3, { w: 3.6, lean: 0 }), ...pair('my-crate', 6.4, -11.4, { w: 2.9, lean: 0 }), ...pair('my-crate', 3.8, -11.4, { w: 2.9, lean: 0 }),
      // 왼쪽 벽: 책장과 냉장고
      ...hall.wing(-1, [['my-shelf', 3.4], ['my-shelf', 3.4], 'my-fridge'], 11.6, 0.1),
      // 오른쪽 벽: 집중 학습석
      ...hall.wing(1, ['mo-02', 'mo-02'], 11.9, 0.04), at('my-plant', 19, -8.6, { w: 2.2 }),
      // 창가 쉼터
      at('my-lamp', -15.5, -4.8, { lamp: true }), at('my-chair', -17.5, -2.9), at('my-chair', -13.5, -2.9, { turn: true }), at('my-tea', -15.5, -1.4, { w: 1.7 }), at('my-pouf', -17.3, -0.3), at('my-pouf', -13.8, -0.3),
      // 낮잠 자리
      at('my-bed', -16.9, 5), at('my-plant', -13.9, 4.2), at('my-tea', -14, 6, { w: 1.4 }),
      // 음악 감상 자리
      at('my-crate', 16, -3.6), at('my-speaker', 14.1, -3.7), at('my-speaker', 17.9, -3.5), at('my-guitar', 19, -2.2), at('my-pouf', 15.2, -0.8), at('my-pouf', 17, -0.6),
      // 레트로 컴퓨터 자리
      at('my-computer', 17, 4.6), at('mo-10', 14.6, 6.8), at('my-lamp', 19, 5, { lamp: true }),
      ...hall.fence([['modern-7', 2.7], ['my-plant', 1.9]], 0.06, 3.4), ...pair('my-lamp', 3, 11.4, { lamp: true }),
    ],
  },
}
/** 칸 하나의 크기 (내 방 꾸미기 격자) */
export const CELL = 1.9

/** 내 방 바닥. 격자 둘레에 벽 쪽 가구와 포탈이 놓일 자리를 더한다 */
export const roomShape = (size: { w: number; d: number }): Shape => ({ w: size.w * CELL + 9.8, d: size.d * CELL + 5.8, back: [4.5, 1.55], front: [4.5, 1.55] })

/**
 * 내 방 배치. h는 방 너비의 반, b는 뒷벽, f는 앞쪽 끝의 z다. 방이 넓어지면 따라 벌어진다.
 * 뒤 왼쪽은 침대, 앞 왼쪽은 쉼터, 뒤 오른쪽은 수납장, 오른쪽은 취미 자리, 앞 오른쪽은 포탈이다.
 * own은 직접 배치하는 가구(desk, shelf…)를 이 장소에서 무슨 그림으로 보일지 정한다.
 */
export const ROOM: Record<string, Layout & { items: (h: number, b: number, f: number, r: ReturnType<typeof ruler>) => Item[]; own: Record<string, string> }> = {
  fantasy: {
    wall: 3.8, own: { desk: 'fa-01', shelf: 'fa-06', lamp: 'fa-08', chair: 'fa-04', sofa: 'fa-11', plant: 'my-plant', arcade: 'cy-13' },
    items: (h, b, f, r) => [
      at('fantasy-2', 0, b + 0.72, { w: 3.7, lean: 0 }), ...r.wall('fantasy-6', 2.4, 1.75, h - 4.7, b + 0.7), ...r.wing(1, ['fa-05', 'fa-07'], h - 4.2),
      at('fa-10', 2.4 - h, b + 3.7), at('fa-09', 4.3 - h, b + 3.2, { w: 1.5, lamp: true }),
      at('fa-03', 1.6 - h, 1.7), at('fa-12', 3.7 - h, 3.2, { w: 2.3, turn: true }), at('my-tea', 2.3 - h, 3.3), at('fantasy-15', 1.3 - h, 3.1, { w: 0.8 }),
      at('fa-13', h - 1.5, 0), at('fantasy-10', h - 2.9, 0.4), at('fantasy-12', 1 - h, f - 1.3), at('fantasy-13', 4.6 - h, f - 0.4, { lamp: true }), at('fantasy-13', h - 4.6, f - 0.4, { lamp: true }),
    ],
  },
  modern: {
    wall: 1.2, own: { desk: 'mo-01', shelf: 'mo-05', lamp: 'mo-08', chair: 'mo-04', sofa: 'mo-10', plant: 'my-plant', arcade: 'cy-13' },
    items: (h, b, f, r) => [
      at('modern-4', 0, b + 0.9, { w: 4.5, lean: 0 }), ...r.wall('modern-2', 3.4, 2.1, h - 5.1, b + 0.65), ...pair('modern-5', h - 3.5, b + 1.7, { w: 4 }), ...r.wing(1, ['mo-14'], h - 2.2),
      at('mo-02', 1.4 - h, b + 3.4), at('modern-7', 3.3 - h, b + 3.2, { w: 1.7 }),
      at('mo-11', 1.4 - h, 1.9), at('modern-9', 3.7 - h, 2.8), at('mo-12', 1.5 - h, 3.2),
      at('modern-10', h - 1.6, 0.4), at('modern-13', h - 3.1, 0.3, { w: 0.8 }), at('modern-12', 3.7 - h, f - 0.8), at('modern-7', 1.5 - h, f - 1.4, { w: 1.9 }), at('modern-6', h - 4.6, f - 0.4, { lamp: true }),
    ],
  },
  steam: {
    wall: 3.8, own: { desk: 'st-01', shelf: 'st-06', lamp: 'st-08', chair: 'st-03', sofa: 'st-10', plant: 'my-plant', arcade: 'cy-13' },
    items: (h, b, f, r) => [
      at('steam-2', 0, b + 0.8, { w: 4.8, lean: 0 }), ...pair('steam-3', 2.9, b + 0.8), ...pair('steam-5', (h - 2) / 2, b + 1, { w: 2.5 }), ...pair('steam-3', h - 5, b + 0.8), ...r.wing(1, ['st-06', 'st-05'], h - 4.2),
      at('st-12', 2.4 - h, b + 3.6), at('st-08', 4.2 - h, b + 3.3, { lamp: true }),
      at('st-11', 1.7 - h, 2), at('my-tea', 3.1 - h, 2.6), at('steam-10', 4.2 - h, 2.2), at('steam-15', 1.7 - h, 3.9),
      at('st-13', h - 1.7, 0.1), at('steam-13', h - 3.3, 0.5, { w: 1.1 }), at('steam-14', 4.6 - h, f - 0.4, { lamp: true }), at('steam-14', h - 4.6, f - 0.4, { lamp: true }),
    ],
  },
  cyber: {
    wall: 3.8, window: true, own: { desk: 'cy-01', shelf: 'cy-05', lamp: 'cy-08', chair: 'cy-03', sofa: 'cyber-11', plant: 'my-plant', arcade: 'cy-13' },
    items: (h, b, f, r) => [
      ...pair('cyber-2', h - 7.2, b + 0.75, { w: 2.9, lean: 0 }), ...pair('cyber-5', h - 5.2, b + 0.9, { w: 1.7, lean: 0 }), ...r.wing(1, ['cyber-13', ['cy-05', 1.75]], h - 4),
      at('cy-10', 2.3 - h, b + 3.6), at('cy-09', 4.1 - h, b + 3.2, { lamp: true }),
      at('cy-12', 1.8 - h, 2.2), at('cyber-15', 3.7 - h, 3.2, { w: 1.6 }),
      at('cy-13', h - 1.5, 0.1), at('cy-04', h - 3, 0.7), at('my-plant', 1.2 - h, f - 1.7), at('cyber-14', 4.6 - h, f - 0.4, { lamp: true }), at('cyber-14', h - 4.6, f - 0.4, { lamp: true }),
    ],
  },
  sf: {
    wall: 3.8, window: true, own: { desk: 'sp-01', shelf: 'sp-07', lamp: 'sp-09', chair: 'sp-03', sofa: 'sp-11', plant: 'my-plant', arcade: 'cy-13' },
    items: (h, b, f, r) => [
      at('sf-4', 0, b + 0.85, { w: 4, lean: 0 }), ...r.wall('sf-2', 3.4, 1.9, h - 5.2, b + 0.7), ...pair('sf-7', h - 4.8, b + 1), ...r.wing(1, ['sp-05', 'sp-13'], h - 4),
      at('sp-10', 2.1 - h, b + 3.7), at('sp-09', 4 - h, b + 3.3, { lamp: true }),
      at('sp-04', 1.7 - h, 2.1), at('sp-12', 3.7 - h, 2.6), at('sf-13', 2.6 - h, 3.9, { w: 1.3 }),
      at('sf-11', h - 1.6, 0), at('sf-15', h - 3.1, 0.6), at('sf-12', 4.6 - h, f - 0.4, { lamp: true }), at('sf-12', h - 4.6, f - 0.4, { lamp: true }),
    ],
  },
  cafe: {
    wall: 3.8, window: true, own: { desk: 'my-desk', shelf: 'my-shelf', lamp: 'my-lamp', chair: 'my-chair', sofa: 'mo-10', plant: 'my-plant', arcade: 'cy-13' },
    items: (h, b, f, r) => [
      ...pair('my-crate', 0.88, b + 0.7, { w: 1.9, lean: 0 }), at('my-turntable', -0.8, b + 0.71, { y: 1.2, soft: true }), at('my-amp', 0.8, b + 0.71, { y: 1.2, soft: true }), ...pair('my-speaker', 2.4, b + 0.8, { w: 1.15 }), ...pair('my-shelf', h - 5.6, b + 0.7, { w: 2.3, lean: 0 }), ...r.wing(1, ['my-shelf', 'my-fridge'], h - 4.2, 0.1),
      at('my-bed', 2.2 - h, b + 3.7), at('my-lamp', 3.9 - h, b + 3.1, { lamp: true }),
      at('my-chair', 1.6 - h, 1.9), at('my-tea', 2.9 - h, 2.6), at('my-pouf', 4.1 - h, 2.3), at('my-plant', 1.1 - h, f - 1.7),
      at('my-computer', h - 1.5, 0), at('my-guitar', h - 3, 0.3), at('my-phones', h - 1.2, 0.9), ...pair('modern-7', h - 4.7, f - 0.4, { w: 1.8 }),
    ],
  },
}

