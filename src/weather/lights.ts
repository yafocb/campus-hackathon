/*
 * 어두운 날씨에서 살려 줄 '불빛 자리'. 좌표는 지도 원본 해상도(NAT 1536×1024) 기준이며,
 * CSS .atlas(850×567)와 campusMotion.ts·feat/mogak-campus의 campusSea.json과 같은 공간/이름을 쓴다.
 * (campusSea는 다른 작업자가 .atlas 안쪽에 넣는 바다·불빛 층이다. 여기서는 좌표만 맞춰 쓰고 병합하지 않는다.)
 *
 * 날씨 층은 화면(viewport) 좌표라, 지도의 이동·확대에 맞추려면 .atlas의 transform으로 NAT→화면을 매핑한다.
 */

/** 지도 원본 해상도 */
export const NAT_W = 1536
export const NAT_H = 1024
/** CSS .atlas 크기 (좌표 공간) */
const WORLD_W = 850
const WORLD_H = 567

export type LightColor = 'amber' | 'mint' | 'gold' | 'green'
export const LIGHT_RGB: Record<LightColor, [number, number, number]> = {
  amber: [255, 201, 120],
  mint: [150, 255, 214],
  gold: [255, 193, 108],
  green: [196, 255, 130],
}

export interface Light {
  /** NAT 좌표 */
  x: number
  y: number
  col: LightColor
  /** 빛 반경 (CSS px 기준) */
  r: number
  /** 밝기 주기 위상 (0~1) */
  phase: number
  /** 땅/다리 바닥에 빛이 고이는 자리면 true */
  ground?: boolean
}

/** 등불·창문·간판 (호박색), 포털 (민트/금). campusMotion LANTERNS + campusSea personal/project와 같은 자리 */
export const LIGHTS: Light[] = [
  // 내 방 섬 등불·창문 (호박색)
  { x: 305, y: 405, col: 'amber', r: 15, phase: 0.0, ground: true }, // 문 왼쪽 기둥 등
  { x: 408, y: 405, col: 'amber', r: 15, phase: 0.2, ground: true }, // 문 오른쪽 기둥 등
  { x: 520, y: 298, col: 'amber', r: 13, phase: 0.5, ground: true }, // 오른쪽 가로등
  { x: 264, y: 220, col: 'amber', r: 14, phase: 0.3 }, // 내 방 간판/창 (campusSea personal)
  { x: 360, y: 150, col: 'amber', r: 12, phase: 0.7 }, // 내 방 지붕 창
  { x: 430, y: 205, col: 'amber', r: 11, phase: 0.1 }, // 내 방 오른쪽 창
  // 팀 작업실 섬 등불·창문·간판 (호박색)
  { x: 1148, y: 418, col: 'amber', r: 15, phase: 0.15, ground: true }, // 문 왼쪽 기둥 등
  { x: 1250, y: 418, col: 'amber', r: 15, phase: 0.35, ground: true }, // 문 오른쪽 기둥 등
  { x: 968, y: 495, col: 'amber', r: 13, phase: 0.6, ground: true }, // 왼쪽 가로등
  { x: 1505, y: 505, col: 'amber', r: 13, phase: 0.8, ground: true }, // 오른쪽 가로등
  { x: 1101, y: 218, col: 'amber', r: 14, phase: 0.45 }, // 작업실 간판 (campusSea project)
  { x: 980, y: 175, col: 'amber', r: 12, phase: 0.9 }, // 작업실 왼쪽 창
  { x: 1240, y: 185, col: 'amber', r: 12, phase: 0.25 }, // 작업실 오른쪽 창
  { x: 1130, y: 150, col: 'amber', r: 11, phase: 0.55 }, // 작업실 가운데 창
  // 다리·광장 등불 (호박색)
  { x: 373, y: 530, col: 'amber', r: 13, phase: 0.4, ground: true },
  { x: 470, y: 537, col: 'amber', r: 13, phase: 0.6, ground: true },
  { x: 1053, y: 533, col: 'amber', r: 13, phase: 0.2, ground: true },
  { x: 1150, y: 540, col: 'amber', r: 13, phase: 0.75, ground: true },
  { x: 700, y: 837, col: 'amber', r: 13, phase: 0.5, ground: true },
  { x: 813, y: 837, col: 'amber', r: 13, phase: 0.85, ground: true },
  // 포털과 바닥 고리 (민트·금)
  { x: 354, y: 292, col: 'mint', r: 22, phase: 0.0 },
  { x: 350, y: 357, col: 'mint', r: 20, phase: 0.3, ground: true }, // 바닥 고리
  { x: 1191, y: 290, col: 'gold', r: 22, phase: 0.5 },
  { x: 1190, y: 358, col: 'gold', r: 20, phase: 0.8, ground: true }, // 바닥 고리
]

/** 다리·물가 근처 수면에 빛이 반사되는 자리 (campusSea halo/glint와 같은 자리). 호박색 */
export const WATER_LIGHTS: { x: number; y: number }[] = [
  { x: 330, y: 500 }, { x: 427, y: 494 }, { x: 1008, y: 495 }, { x: 1105, y: 502 },
  { x: 291, y: 492 }, { x: 472, y: 472 }, { x: 983, y: 469 }, { x: 1164, y: 494 },
  { x: 700, y: 880 }, { x: 813, y: 880 },
]

/** 비 파문이 생기는 수면 자리 (campusSea drift와 같은 자리) */
export const WATER_POINTS: { x: number; y: number }[] = [
  { x: 222, y: 487 }, { x: 643, y: 299 }, { x: 683, y: 478 }, { x: 1210, y: 499 }, { x: 1375, y: 540 },
  { x: 165, y: 581 }, { x: 730, y: 232 }, { x: 134, y: 610 }, { x: 1240, y: 605 }, { x: 508, y: 431 },
  { x: 708, y: 431 }, { x: 158, y: 793 }, { x: 1260, y: 814 },
]

/** 반딧불이 떠다닐 섬 풀밭 영역 (NAT). 바다 위에는 두지 않는다 */
export const GRASS_RECTS: [number, number, number, number][] = [
  [120, 250, 420, 430], // 내 방 섬 풀밭
  [120, 420, 520, 580], // 내 방 섬 아래 풀밭
  [880, 300, 980, 470], // 작업실 섬 왼쪽 풀밭
  [1280, 300, 1430, 480], // 작업실 섬 오른쪽 풀밭
  [560, 430, 900, 600], // 광장(가운데 섬) 풀밭
]

export interface NatMap {
  /** NAT 좌표 → 버퍼 좌표 */
  toBuf: (nx: number, ny: number) => [number, number]
  /** CSS px → 버퍼 px 배율 (반경 변환용) */
  k: number
}

/** .atlas의 transform(평행이동·확대)을 읽어 NAT→버퍼 매핑을 만든다. 없으면 null */
export const readMap = (atlas: HTMLElement | null, scalePx: number): NatMap | null => {
  if (!atlas) return null
  const t = atlas.style.transform
  const tr = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(t)
  const sc = /scale\(([-\d.]+)\)/.exec(t)
  if (!tr || !sc) return null
  const offX = parseFloat(tr[1])
  const offY = parseFloat(tr[2])
  const scale = parseFloat(sc[1])
  const fx = (WORLD_W / NAT_W) * scale
  const fy = (WORLD_H / NAT_H) * scale
  return {
    toBuf: (nx, ny) => [(offX + nx * fx) / scalePx, (offY + ny * fy) / scalePx],
    k: (scale * (WORLD_W / NAT_W)) / scalePx,
  }
}
