/*
 * 어두운 날씨에서 살려 줄 '불빛 자리' 자료. 좌표는 모두 지도 원본 해상도(NAT 1536×1024) 기준이다.
 * 1280×800 ?weather=off 화면에서 실제 창문·등불·포털 위를 재서(ref/lights.json) .atlas transform으로
 * NAT 좌표로 되돌렸다. campusMotion.ts·feat/mogak-campus의 campusSea와 같은 공간/이름을 쓰므로
 * (민트 포털 ≈ 356,294 ↔ campusMotion 354,292) 나중에 그 바다·불빛 층과 좌표가 어긋나지 않는다.
 *
 * 날씨 층은 .atlas 안에 들어가 지도와 함께 움직이고 커진다. 그래서 좌표는 NAT 고정값이면 되고,
 * 매 프레임 transform을 읽을 필요가 없다. NAT→버퍼는 engine.ts에서 BW/NAT_W 배로 바꾼다.
 */

/** 지도 원본 해상도 (public/campus/atlas.webp) */
export const NAT_W = 1536
export const NAT_H = 1024

/** 효과 버퍼 해상도. 1버퍼px ≈ 지도 픽셀아트 1텍셀 ≈ 화면 2px (1280×800 기준) */
export const BW = 640
export const BH = 427

export type LightColor = 'amber' | 'mint' | 'gold' | 'green'
/** 불빛 색 (0~1 선형). amber=등불·창문, mint=왼쪽 포털, gold=오른쪽 포털, green=반딧불 */
export const LIGHT_RGB: Record<LightColor, [number, number, number]> = {
  amber: [1.0, 0.74, 0.32],
  mint: [0.36, 1.0, 0.74],
  gold: [1.0, 0.76, 0.28],
  green: [0.74, 1.0, 0.42],
}

export interface Light {
  x: number
  y: number
  col: LightColor
  /** 빛 반경 (NAT px) */
  r: number
  /** 세기 0~1 */
  s: number
  /** 밝기 주기 위상 0~1 (은은한 일렁임) */
  phase: number
  /** 땅·다리 바닥에 빛이 고이는 자리면 true */
  ground?: boolean
  /** 포털이면 true (가운데는 비워 원래 소용돌이가 보이게 한다) */
  portal?: boolean
}

/** 창문·등불·간판(호박색), 포털·바닥 고리(민트/금). NAT 좌표·반경. ref/lights.json에서 환산 */
export const LIGHTS: Light[] = [
  // 내 방 섬
  { x: 395, y: 151, col: 'amber', r: 55, s: 0.7, phase: 0.70 }, // 다락 창
  { x: 266, y: 245, col: 'amber', r: 74, s: 0.85, phase: 0.10 }, // 왼쪽 창
  { x: 500, y: 241, col: 'amber', r: 74, s: 0.85, phase: 0.55 }, // 오른쪽 창
  { x: 311, y: 264, col: 'amber', r: 84, s: 0.95, phase: 0.30, ground: true }, // 현관 등 왼쪽
  { x: 404, y: 264, col: 'amber', r: 84, s: 0.95, phase: 0.85, ground: true }, // 현관 등 오른쪽
  { x: 563, y: 216, col: 'amber', r: 110, s: 1.0, phase: 0.45, ground: true }, // 가로등
  // 팀 작업실 섬
  { x: 1006, y: 237, col: 'amber', r: 84, s: 0.85, phase: 0.90 }, // 작업실 왼쪽 창
  { x: 1388, y: 240, col: 'amber', r: 84, s: 0.85, phase: 0.25 }, // 작업실 오른쪽 창
  { x: 1140, y: 255, col: 'amber', r: 89, s: 0.95, phase: 0.05, ground: true }, // 작업실 등 왼쪽
  { x: 1255, y: 255, col: 'amber', r: 89, s: 0.95, phase: 0.60, ground: true }, // 작업실 등 오른쪽
  { x: 875, y: 283, col: 'amber', r: 110, s: 1.0, phase: 0.35, ground: true }, // 작업실 가로등 왼쪽
  { x: 1435, y: 294, col: 'amber', r: 110, s: 1.0, phase: 0.80, ground: true }, // 작업실 가로등 오른쪽
  // 다리·광장 등불
  { x: 372, y: 535, col: 'amber', r: 115, s: 1.0, phase: 0.40, ground: true }, // 왼쪽 다리 등 1
  { x: 470, y: 529, col: 'amber', r: 115, s: 1.0, phase: 0.65, ground: true }, // 왼쪽 다리 등 2
  { x: 1050, y: 529, col: 'amber', r: 115, s: 1.0, phase: 0.20, ground: true }, // 오른쪽 다리 등 1
  { x: 1148, y: 535, col: 'amber', r: 115, s: 1.0, phase: 0.75, ground: true }, // 오른쪽 다리 등 2
  // 포털·바닥 고리·간판
  { x: 356, y: 294, col: 'mint', r: 142, s: 0.95, phase: 0.0, portal: true }, // 민트 포털
  { x: 356, y: 355, col: 'mint', r: 101, s: 0.9, phase: 0.30, ground: true }, // 민트 바닥 고리
  { x: 356, y: 221, col: 'mint', r: 41, s: 0.6, phase: 0.55 }, // 집 간판
  { x: 1196, y: 294, col: 'gold', r: 146, s: 0.95, phase: 0.50, portal: true }, // 금빛 포털
  { x: 1196, y: 355, col: 'gold', r: 101, s: 0.9, phase: 0.80, ground: true }, // 금빛 바닥 고리
  { x: 1198, y: 182, col: 'gold', r: 65, s: 0.75, phase: 0.15 }, // 문서 간판
]

/** 원래 그림에서 '빛나는 픽셀'이 있는 네모 (NAT x0,y0,x1,y1). 이 안의 밝은 픽셀은 전혀 어두워지지 않게 둔다 */
export const EMIT_BOXES: [number, number, number, number][] = [
  [376, 127, 415, 170], [248, 228, 289, 261], [481, 224, 521, 257], [299, 247, 324, 281], [392, 247, 418, 281],
  [551, 199, 575, 233], [977, 218, 1036, 255], [1361, 221, 1417, 255], [1128, 235, 1153, 273], [1243, 235, 1268, 273],
  [863, 266, 888, 300], [1423, 277, 1447, 311], [359, 513, 386, 556], [457, 506, 485, 552], [1037, 506, 1064, 552],
  [1135, 513, 1163, 556], [1169, 154, 1229, 209],
]

/** 포털 소용돌이 타원 (NAT). 가운데는 비우고 원래 소용돌이가 드러나게 한다 */
export const PORTAL_ELLIPSES: { cx: number; cy: number; rx: number; ry: number }[] = [
  { cx: 356, cy: 295, rx: 37, ry: 56 }, { cx: 1196, cy: 295, rx: 37, ry: 56 },
]
/** 포털 앞 바닥 고리 타원 (NAT) */
export const RING_ELLIPSES: { cx: number; cy: number; rx: number; ry: number }[] = [
  { cx: 356, cy: 351, rx: 41, ry: 16 }, { cx: 1196, cy: 351, rx: 41, ry: 16 },
]

/** 반딧불이 떠다닐 섬 풀밭 (NAT). 바다·건물·포털 위에는 두지 않는다 */
export const GRASS_RECTS: [number, number, number, number][] = [
  [96, 300, 560, 400], // 내 방 섬 아래 풀밭·텃밭
  [60, 170, 230, 320], // 내 방 섬 왼쪽 나무·덤불
  [470, 230, 640, 360], // 내 방 섬 오른쪽 풀밭
  [930, 300, 1180, 400], // 작업실 섬 왼쪽 풀밭
  [1270, 260, 1500, 400], // 작업실 섬 오른쪽 나무·풀밭
  [400, 540, 690, 740], // 광장 왼쪽 풀밭
  [870, 540, 1150, 740], // 광장 오른쪽 풀밭
]

/** 비 파문·햇살 반짝임이 생기는 수면 자리 (NAT) */
export const WATER_POINTS: { x: number; y: number }[] = [
  { x: 672, y: 671 }, { x: 816, y: 743 }, { x: 624, y: 528 }, { x: 912, y: 552 }, { x: 744, y: 360 },
  { x: 150, y: 576 }, { x: 80, y: 720 }, { x: 1416, y: 564 }, { x: 1488, y: 720 }, { x: 480, y: 516 },
  { x: 1080, y: 528 }, { x: 840, y: 792 }, { x: 360, y: 672 }, { x: 1176, y: 672 }, { x: 200, y: 470 },
  { x: 1340, y: 450 },
]

/** 다리·물가 근처, 등불이 비치는 수면 (NAT). 호박색 흔들림 반사 */
export const WATER_LIGHTS: { x: number; y: number }[] = [
  { x: 372, y: 575 }, { x: 470, y: 568 }, { x: 1050, y: 568 }, { x: 1148, y: 575 },
  { x: 320, y: 560 }, { x: 510, y: 548 }, { x: 1010, y: 548 }, { x: 1200, y: 560 },
]

/** 비 갠 햇살 무지개 (NAT). 두 섬 사이 바다 위에 걸린 반원 */
export const RAINBOW = { cx: 731, cy: 455, r: 352 }
