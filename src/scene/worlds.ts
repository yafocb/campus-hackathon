import * as THREE from 'three'
import type { World, WorldId } from '../core/worlds'

/** 작업실 바닥의 절반 길이 */
export const ROOM_HALF = 13

type V3 = [number, number, number]

/** 세계관마다 다른 빛과 하늘 */
export interface Mood {
  sky: string
  fog: [near: number, far: number]
  /** 위에서 오는 빛, 아래에서 되비치는 빛, 세기 */
  air: [string, string, number]
  sun: [color: string, power: number, at: V3]
  /** 가운데를 비추는 빛 */
  core: [color: string, power: number]
  /** 책상마다 켜진 불빛 */
  lamp: string
  /** 내 방 */
  room: { floor: [string, string]; wall: string; trim: string; pane: string }
}

/** 두 색을 t만큼 섞는다 */
export const mix = (a: string, b: string, t: number): string =>
  `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`

/**
 * 세계관 6종의 분위기(하늘·안개·조명·내 방 색). 색은 core/worlds.ts의 8색 팔레트를 받아 쓴다.
 * 방과 작업실 그림은 scene/tiles.ts가 타일로 그리므로 여기엔 색·빛 값만 둔다.
 */
const MOODS: Record<WorldId, (c: string[]) => Mood> = {
  fantasy: ([shade, oak, stone, rose, , magic, gold, candle]) => ({
    sky: shade, fog: [26, 60], air: ['#ffe3dc', mix(shade, stone, 0.35), 1.7], sun: ['#ffe2c0', 1.9, [6, 14, 8]], core: [gold, 46],
    lamp: candle,
    room: { floor: [stone, rose], wall: mix(oak, stone, 0.35), trim: gold, pane: magic },
  }),
  modern: ([, brick, dim, sunny, , blossom, , parasol]) => ({
    sky: '#cfe0f7', fog: [34, 80], air: ['#eef3ff', '#cfa9b8', 1.75], sun: ['#fff1d8', 1.75, [9, 15, 7]], core: ['#fff3dc', 6],
    lamp: parasol,
    room: { floor: [sunny, mix(sunny, dim, 0.6)], wall: mix(parasol, blossom, 0.25), trim: brick, pane: '#cfe0f7' },
  }),
  steam: ([iron, copper, wood, brass, teal, , gas, back]) => ({
    sky: iron, fog: [28, 64], air: ['#ffe2bd', mix(iron, copper, 0.4), 1.75], sun: [back, 1.7, [-5, 13, 5]], core: [gas, 60],
    lamp: gas,
    room: { floor: [wood, mix(wood, copper, 0.45)], wall: teal, trim: brass, pane: back },
  }),
  cyber: ([night, server, tile, , , path, holo]) => ({
    sky: night, fog: [30, 74], air: ['#a48cff', '#5a2470', 2.6], sun: ['#a98bff', 1.3, [5, 14, 6]], core: [holo, 120],
    lamp: path,
    room: { floor: [tile, mix(tile, night, 0.4)], wall: server, trim: path, pane: holo },
  }),
  sf: ([space, , panel, ceramic, planet, safe, , work]) => ({
    sky: mix(space, planet, 0.18), fog: [40, 110], air: ['#eef0ff', '#8f86ad', 1.6], sun: [work, 1.6, [7, 15, 8]], core: [work, 10],
    lamp: work,
    room: { floor: [ceramic, mix(ceramic, panel, 0.35)], wall: panel, trim: safe, pane: planet },
  }),
  cafe: ([night, brick, walnut, table, , , lamp, pane]) => ({
    sky: night, fog: [26, 66], air: ['#b9b4e6', '#6a3a28', 1.7], sun: ['#ffcf96', 1.3, [5, 13, 7]], core: [lamp, 150],
    lamp: pane,
    room: { floor: [walnut, mix(walnut, brick, 0.4)], wall: mix(brick, walnut, 0.45), trim: table, pane },
  }),
}

export const moodOf = (w: World): Mood => MOODS[w.id](w.colors)
