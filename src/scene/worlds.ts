import * as THREE from 'three'
import type { World, WorldId } from '../core/worlds'

/** 작업실 바닥의 절반 길이 */
export const ROOM_HALF = 13

/** 세계관마다 다른 빛과 하늘. 바닥과 가구 그림은 tiles.ts가 놓는다 */
export interface Mood {
  sky: string
  fog: [near: number, far: number]
  /** 위에서 오는 빛, 아래에서 되비치는 빛, 세기 */
  air: [string, string, number]
  sun: [color: string, power: number, at: [number, number, number]]
  /** 가운데를 비추는 빛 */
  core: [color: string, power: number]
}

const mix = (a: string, b: string, t: number): string => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`

/** core/worlds.ts에 적힌 세계관의 색으로 빛을 만든다 */
const MOODS: Record<WorldId, (colors: string[]) => Mood> = {
  /** 별의 길드 도서관 */
  fantasy: ([shade, , stone, , , , gold]) => ({
    sky: shade, fog: [26, 60], air: ['#ffe3dc', mix(shade, stone, 0.35), 1.7], sun: ['#ffe2c0', 1.9, [6, 14, 8]], core: [gold, 46],
  }),
  /** 벚꽃 캠퍼스 광장 */
  modern: () => ({
    sky: '#cfe0f7', fog: [34, 80], air: ['#eef3ff', '#cfa9b8', 1.75], sun: ['#fff1d8', 1.75, [9, 15, 7]], core: ['#fff3dc', 6],
  }),
  /** 시계탑 비행선 공방 */
  steam: ([iron, copper, , , , , gas, back]) => ({
    sky: iron, fog: [28, 64], air: ['#ffe2bd', mix(iron, copper, 0.4), 1.75], sun: [back, 1.7, [-5, 13, 5]], core: [gas, 60],
  }),
  /** 옥상 데이터 클럽 */
  cyber: ([night, , , , , , holo]) => ({
    sky: night, fog: [30, 74], air: ['#a48cff', '#5a2470', 2.6], sun: ['#a98bff', 1.3, [5, 14, 6]], core: [holo, 120],
  }),
  /** 궤도 위성 정비소 */
  sf: ([space, , , , planet, , , work]) => ({
    sky: mix(space, planet, 0.18), fog: [40, 110], air: ['#eef0ff', '#8f86ad', 1.6], sun: [work, 1.6, [7, 15, 8]], core: [work, 10],
  }),
  /** 캠퍼스 새벽 카페 */
  cafe: ([night, , , , , , lamp]) => ({
    sky: night, fog: [26, 66], air: ['#b9b4e6', '#6a3a28', 1.7], sun: ['#ffcf96', 1.3, [5, 13, 7]], core: [lamp, 150],
  }),
}

export const moodOf = (w: World): Mood => MOODS[w.id](w.colors)
