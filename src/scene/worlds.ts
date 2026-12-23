import * as THREE from 'three'
import type { World, WorldId } from '../core/worlds'
import type { Kit, V3 } from './kit'

/** 작업실 바닥의 절반 길이 */
export const ROOM_HALF = 13
const H = ROOM_HALF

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

export const mix = (a: string, b: string, t: number): string =>
  `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`

/** 볼 때마다 배치가 바뀌지 않는 난수 */
const dice = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

/* ---------------- 여러 세계관이 함께 쓰는 것 ---------------- */

const slab = (k: Kit, color: string, grow = 0.7, deep = 1.2) =>
  k.add('box', color, [H * 2 + grow * 2, deep, H * 2 + grow * 2], [0, -0.21 - deep / 2, 0])

const tiles = (k: Kit, size: number, colors: string[]) => {
  const r = dice(7)
  const n = Math.round((H * 2) / size)
  const s = (H * 2) / n
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      k.add('box', colors[Math.floor(r() * colors.length)], [s - 0.06, 0.2, s - 0.06], [(i + 0.5) * s - H, -0.1, (j + 0.5) * s - H])
}

const planks = (k: Kit, colors: string[]) => {
  const r = dice(11)
  for (let z = -H + 0.5; z < H; z++)
    for (let x = -H; x < H - 0.01; ) {
      const w = Math.min(H - x, 3 + r() * 5)
      k.add('box', colors[Math.floor(r() * colors.length)], [w - 0.06, 0.2, 0.94], [x + w / 2, -0.1, z])
      x += w
    }
}

/** 가운데에서 앞쪽으로 이어지는 두 줄 길 */
const lane = (k: Kit, color: string, trim: string, from: number, x: number, w: number) => {
  const d = H - from
  for (const s of [-1, 1]) {
    k.add('box', color, [w, 0.05, d], [s * x, 0, from + d / 2])
    for (const e of [-1, 1]) k.add('box', trim, [0.12, 0.06, d], [s * x + (e * w) / 2, 0.005, from + d / 2])
  }
}

/** 앞과 옆 가장자리를 따라 일정한 간격으로 놓는다. 앞쪽 가운데는 비워 둔다 */
const edge = (gap: number, put: (x: number, z: number, turn: number, i: number) => void, sides = true) => {
  let i = 0
  for (let a = -H; a <= H + 0.01; a += gap) {
    if (Math.abs(a) > 3.4) put(a, H, 0, i++)
    if (sides && a > -H + 4) for (const s of [-1, 1]) put(s * H, a, Math.PI / 2, i++)
  }
}

const pot = (k: Kit, x: number, z: number, body: string, leaf: string, s = 1) =>
  k.place(x, z, x + z, s, () => {
    k.add('tube', body, [0.8, 0.7, 0.8], [0, 0.35, 0])
    for (const [a, y, b, d] of [[0, 1.25, 0, 1], [0.35, 1, 0.2, 0.75], [-0.35, 1.05, -0.15, 0.75], [0.05, 1.7, -0.1, 0.65]])
      k.add('ball', leaf, [d, d, d], [a, y, b])
  })

const bush = (k: Kit, x: number, z: number, leaf: string, flower: string, s = 1) =>
  k.place(x, z, x * 3 + z, s, () => {
    k.add('ball', leaf, [1.5, 1, 1.3], [0, 0.35, 0]).add('ball', leaf, [1, 0.9, 1], [0.7, 0.3, 0.2]).add('ball', leaf, [1, 0.8, 1], [-0.7, 0.3, -0.1])
    for (const p of [[0.1, 0.85, 0.3], [0.7, 0.7, 0.45], [-0.6, 0.68, 0.35], [-0.2, 0.7, 0.6], [0.4, 0.5, 0.7]] as V3[]) k.add('ball', flower, [0.3, 0.3, 0.3], p)
  })

const tree = (k: Kit, x: number, z: number, trunk: string, leaf: string[], s = 1) =>
  k.place(x, z, x + z * 2, s, () => {
    k.add('tube', trunk, [0.5, 2.6, 0.5], [0, 1.3, 0])
    const puffs: [number, number, number, number][] = [[0, 3.4, 0, 2.6], [1, 2.9, 0.4, 1.9], [-1, 3, 0.3, 2], [0.2, 2.9, -0.9, 1.8], [0.3, 4.3, 0.1, 1.7], [-0.5, 2.6, 0.9, 1.4]]
    puffs.forEach(([a, y, b, d], i) => k.add('ball', leaf[i % leaf.length], [d, d * 0.85, d], [a, y, b]))
  })

const shelf = (k: Kit, x: number, z: number, turn: number, wood: string, books: string[], w = 3, rows = 3) =>
  k.place(x, z, turn, 1, () => {
    const r = dice(Math.round(Math.abs(x * 31 + z * 7)) + 3)
    k.add('box', mix(wood, '#000000', 0.45), [w, rows * 1.05 + 0.2, 0.3], [0, (rows * 1.05) / 2, -0.35])
    for (const s of [-1, 1]) k.add('box', wood, [0.16, rows * 1.05 + 0.2, 0.9], [(s * w) / 2, (rows * 1.05) / 2, 0])
    for (let i = 0; i <= rows; i++) k.add('box', wood, [w, 0.13, 0.9], [0, i * 1.05, 0])
    for (let i = 0; i < rows; i++)
      for (let a = -w / 2 + 0.2; a < w / 2 - 0.25; a += 0.24)
        if (r() > 0.12) k.add('box', books[Math.floor(r() * books.length)], [0.2, 0.55 + r() * 0.3, 0.5], [a + 0.05, i * 1.05 + 0.42, 0.05])
  })

/** 멀리 보이는 건물과 창문 불빛 */
const city = (k: Kit, wall: string, windows: string[], seed: number, lit: number) => {
  const r = dice(seed)
  const spots: [number, number][] = []
  for (let x = -30; x <= 30; x += 4.4) spots.push([x, -19 - r() * 3], [x + 2, -26 - r() * 4])
  for (let z = -12; z <= 12; z += 5) spots.push([-20 - r() * 4, z], [20 + r() * 4, z])
  for (const [x, z] of spots) {
    const w = 3 + r() * 1.4
    const tall = 7 + r() * 10
    k.add('box', wall, [w, tall, w], [x, tall / 2 - 5, z])
    for (let y = -4; y < tall - 6; y += 1)
      for (let a = -w / 2 + 0.5; a < w / 2 - 0.2; a += 0.8)
        if (r() < lit) {
          const c = windows[Math.floor(r() * windows.length)]
          if (Math.abs(x) > 16 && z > -14) k.add('box', c, [0.06, 0.5, 0.4], [x - (Math.sign(x) * w) / 2, y, z + a], 'glow')
          else k.add('box', c, [0.4, 0.5, 0.06], [x + a, y, z + w / 2], 'glow')
        }
  }
}

/* ---------------- 세계관 6종 ---------------- */

const BUILD: Record<WorldId, { mood: (c: string[]) => Mood; draw: (k: Kit, c: string[]) => void }> = {
  /** 별의 길드 도서관: 돌바닥, 책장, 수정 창, 황금 천구의 */
  fantasy: {
    mood: ([shade, oak, stone, rose, , magic, gold, candle]) => ({
      sky: shade, fog: [26, 60], air: ['#ffe3dc', mix(shade, stone, 0.35), 1.7], sun: ['#ffe2c0', 1.9, [6, 14, 8]], core: [gold, 46],
      lamp: candle,
      room: { floor: [stone, rose], wall: mix(oak, stone, 0.35), trim: gold, pane: magic },
    }),
    draw: (k, [shade, oak, stone, rose, flag, magic, gold, candle]) => {
      const dark = mix(stone, shade, 0.55)
      const leaf = mix(flag, '#7fae4a', 0.7)
      slab(k, mix(shade, stone, 0.3))
      tiles(k, 1.86, [stone, rose, rose, mix(stone, rose, 0.5)])
      k.ring(flag, 4.5, 5.6, 56).ring(gold, 4.36, 4.5, 56).ring(gold, 5.6, 5.74, 56)
      lane(k, flag, gold, 5.4, 1.9, 0.95)
      // 뒷벽: 수정 창 세 개와 책장
      k.add('box', dark, [H * 2 + 1, 6.4, 0.8], [0, 3.2, -H - 0.2])
      for (const x of [-3.4, 0, 3.4]) {
        k.add('box', gold, [2.9, 3.5, 0.2], [x, 3.1, -H + 0.25]).add('tube', gold, [2.9, 0.2, 2.9], [x, 4.85, -H + 0.25], 'lit', [Math.PI / 2, 0, 0])
        k.add('box', magic, [2.5, 3.4, 0.12], [x, 3.1, -H + 0.36], 'glow').add('tube', magic, [2.5, 0.12, 2.5], [x, 4.8, -H + 0.36], 'glow', [Math.PI / 2, 0, 0])
        k.add('box', oak, [0.12, 4.6, 0.16], [x, 3.7, -H + 0.44]).add('box', oak, [2.5, 0.12, 0.16], [x, 3.3, -H + 0.44])
        k.add('gem', candle, [0.9, 1.3, 0.2], [x, 4.6, -H + 0.5], 'glow')
      }
      for (const s of [-1, 1]) {
        shelf(k, s * 7.6, -H + 0.8, 0, oak, [flag, gold, magic, rose, '#a44335'], 3.6, 4)
        shelf(k, s * 10.9, -H + 0.8, 0, oak, [flag, gold, rose, '#a44335'], 2.4, 3)
        // 벽을 감싼 나무
        k.add('tube', oak, [2, 9, 2], [s * 13.3, 4, -H + 0.4], 'lit', [0, 0, s * 0.12]).add('tube', oak, [1.1, 7, 1.1], [s * 12.2, 6.2, -H + 0.8], 'lit', [0, 0, s * 0.9])
        for (const [x, y, z, d] of [[12.6, 8, -12, 4], [9.4, 7.6, -12.6, 3], [13.6, 6.4, -9, 3.2], [6.6, 7.4, -13, 2.4]]) k.add('ball', leaf, [d, d * 0.7, d], [s * x, y - 1.2, z])
        k.add('box', dark, [0.8, 1.5, H * 1.5], [s * (H + 0.1), 0.75, -2.5])
        k.add('box', flag, [0.1, 2.2, 1.3], [s * (H - 0.4), 2.6, -5.5]).add('gem', gold, [0.12, 0.7, 0.5], [s * (H - 0.48), 2.7, -5.5], 'glow')
        k.add('gem', magic, [1, 2.2, 1], [s * 5.4, 1, -11.4], 'glow', [0, 0, 0.2]).add('gem', magic, [0.7, 1.4, 0.7], [s * 6.1, 0.6, -11.1], 'glow', [0, 0, -0.35])
        k.add('box', stone, [0.8, 1.2, 0.8], [s * 3.6, 0.6, H]).add('box', gold, [0.6, 0.7, 0.6], [s * 3.6, 1.5, H], 'glow').add('cone', oak, [1, 0.5, 1], [s * 3.6, 2.1, H])
      }
      edge(1.9, (x, z, _, i) => (i % 3 ? bush(k, x, z, leaf, magic, 0.95) : k.add('box', stone, [1.3, 0.9, 1], [x, 0.4, z])))
      // 원탁과 천구의
      k.add('tube', stone, [6.6, 0.16, 6.6], [0, 0.08, 0]).add('tube', oak, [4.4, 0.75, 4.4], [0, 0.5, 0]).add('tube', mix(oak, gold, 0.35), [4.7, 0.14, 4.7], [0, 0.93, 0])
      k.add('tube', gold, [0.3, 1.1, 0.3], [0, 1.5, 0]).add('cone', gold, [1.1, 0.5, 1.1], [0, 1.2, 0])
      for (const turn of [[1.35, 0.2, 0], [0.5, 0.9, 0.2], [0.2, -0.6, 0.5]] as V3[]) k.add('hoop', gold, [3.7, 3.7, 3.7], [0, 3.6, 0], 'glow', turn)
      k.add('gem', candle, [1.1, 1.5, 1.1], [0, 3.6, 0], 'glow').add('gem', candle, [1.5, 0.35, 0.35], [0, 3.6, 0], 'glow')
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2
        const [x, z] = [Math.cos(a), Math.sin(a)]
        k.add('tube', flag, [0.75, 0.5, 0.75], [x * 3, 0.4, z * 3])
        if (i % 2) k.add('tube', candle, [0.14, 0.4, 0.14], [x * 1.7, 1.2, z * 1.7]).add('ball', gold, [0.2, 0.3, 0.2], [x * 1.7, 1.52, z * 1.7], 'glow')
        else k.add('box', [magic, rose, flag, gold][i / 2], [0.8, 0.16, 0.55], [x * 1.6, 1.08, z * 1.6], 'lit', [0, a, 0])
      }
    },
  },

  /** 벚꽃 캠퍼스 광장: 햇빛 든 포장, 벽돌 건물, 벚나무, 흰 조형물 */
  modern: {
    mood: ([, brick, dim, sunny, , blossom, , parasol]) => ({
      sky: '#cfe0f7', fog: [34, 80], air: ['#eef3ff', '#cfa9b8', 1.75], sun: ['#fff1d8', 1.75, [9, 15, 7]], core: ['#fff3dc', 6],
      lamp: parasol,
      room: { floor: [sunny, mix(sunny, dim, 0.6)], wall: mix(parasol, blossom, 0.25), trim: brick, pane: '#cfe0f7' },
    }),
    draw: (k, [shade, brick, dim, sunny, leaf, blossom, mint, parasol]) => {
      const pave = mix(shade, '#ffffff', 0.62)
      const pinks = [blossom, mix(blossom, '#ffffff', 0.35), blossom]
      slab(k, mix(brick, shade, 0.3), 0.2)
      k.add('box', leaf, [44, 0.8, 40], [0, -0.85, -2]).add('box', mix(leaf, '#a8c850', 0.4), [43, 0.1, 39], [0, -0.42, -2])
      tiles(k, 1.3, [sunny, sunny, sunny, mix(sunny, dim, 0.5), dim])
      k.ring(pave, 5.2, 6.5, 4).ring(pave, 3.3, 3.8, 4)
      // 뒤쪽 건물과 계단
      k.add('box', brick, [H * 2 + 3, 5.4, 3], [0, 2.7, -H - 1.8]).add('box', pave, [H * 2 + 3.4, 0.5, 3.4], [0, 5.6, -H - 1.8]).add('box', brick, [9, 2.4, 2.6], [0, 7, -H - 2.4]).add('box', pave, [9.4, 0.4, 3], [0, 8.3, -H - 2.4])
      for (let x = -12; x <= 12; x += 2.4) if (Math.abs(x) > 4) k.add('box', parasol, [1.5, 2.2, 0.1], [x, 3, -H - 0.25], 'glow').add('box', shade, [0.1, 2.2, 0.14], [x, 3, -H - 0.2]).add('box', shade, [1.5, 0.1, 0.14], [x, 3, -H - 0.2])
      k.add('box', shade, [7.4, 3.6, 0.2], [0, 1.9, -H - 0.3])
      for (let x = -2.9; x <= 3; x += 1.16) k.add('box', mix(parasol, dim, 0.4), [0.95, 3, 0.1], [x, 1.8, -H - 0.18], 'glow')
      k.add('box', pave, [8.6, 0.35, 1.8], [0, 3.9, -H + 0.4])
      for (let i = 0; i < 3; i++) k.add('box', mix(pave, parasol, 0.5), [8 - i * 0.4, 0.22, 0.7], [0, 0.55 - i * 0.2, -H + 0.7 + i * 0.7])
      // 나무와 화단
      for (const [x, z, s] of [[-15.5, -9, 1.5], [-16, -2, 1.3], [-15.6, 5, 1.4], [15.6, -8, 1.35], [16.2, 0, 1.5], [15.4, 8, 1.3], [-11, 15.6, 1.1], [11.5, 15.8, 1.2]]) tree(k, x, z, shade, pinks, s)
      for (const [x, z, s] of [[-19, -13, 1.7], [19, -14, 1.7], [-20, 1, 1.4], [20, 6, 1.4]]) tree(k, x, z, shade, [leaf, mix(leaf, '#a8c850', 0.4)], s)
      edge(2.1, (x, z, turn, i) => {
        k.add('box', brick, [turn ? 0.9 : 2, 0.8, turn ? 2 : 0.9], [x, 0.4, z]).add('box', pave, [turn ? 1 : 2.1, 0.12, turn ? 2.1 : 1], [x, 0.85, z])
        if (i % 2) k.place(x, z, 0, 0.75, () => bush(k, 0, 0, leaf, blossom), 0.85)
      })
      // 가로등과 민트 배너, 파라솔
      for (const [x, z] of [[-10.6, -10], [10.6, -10], [-10.6, 10.4], [10.6, 10.4]]) {
        k.add('tube', shade, [0.2, 4.4, 0.2], [x, 2.2, z]).add('box', shade, [0.8, 0.12, 0.8], [x, 4.4, z]).add('box', parasol, [0.55, 0.6, 0.55], [x, 4.05, z], 'glow')
        k.add('box', mint, [0.75, 1.5, 0.06], [x + 0.55, 2.9, z])
      }
      for (const [x, z] of [[-10.8, 0.6], [-10.6, 4.6]]) {
        k.add('tube', pave, [0.14, 3, 0.14], [x, 1.5, z]).add('cone', parasol, [3.4, 0.8, 3.4], [x, 3.1, z]).add('tube', brick, [1.5, 0.12, 1.5], [x, 0.95, z]).add('tube', shade, [0.16, 0.9, 0.16], [x, 0.45, z])
      }
      // 꽃밭 위의 조형물
      k.add('tube', pave, [5.2, 0.6, 5.2], [0, 0.3, 0]).add('tube', leaf, [4.7, 0.3, 4.7], [0, 0.55, 0])
      const r = dice(5)
      for (let i = 0; i < 46; i++) {
        const a = r() * 6.28
        const d = 1.2 + r() * 1.05
        k.add('ball', [blossom, parasol, mix(blossom, '#ffffff', 0.4)][i % 3], [0.38, 0.34, 0.38], [Math.cos(a) * d, 0.78, Math.sin(a) * d])
      }
      const white = mix(pave, '#ffffff', 0.55)
      k.add('tube', white, [1.7, 0.7, 1.7], [0, 0.9, 0]).add('donut', white, [2.1, 2.1, 2.6], [0.1, 2.1, 0], 'lit', [0.2, 0.7, 0.35]).add('donut', white, [1.7, 1.7, 2.4], [-0.1, 3.6, 0], 'lit', [-0.2, 0.7, -0.6])
    },
  },

  /** 시계탑 비행선 공방: 나무 바닥, 큰 시계, 배관, 비행선 */
  steam: {
    mood: ([iron, copper, wood, brass, teal, , gas, back]) => ({
      sky: iron, fog: [28, 64], air: ['#ffe2bd', mix(iron, copper, 0.4), 1.75], sun: [back, 1.7, [-5, 13, 5]], core: [gas, 60],
      lamp: gas,
      room: { floor: [wood, mix(wood, copper, 0.45)], wall: teal, trim: brass, pane: back },
    }),
    draw: (k, [iron, copper, wood, brass, teal, cloth, gas, back]) => {
      const leaf = '#5b7a35'
      slab(k, mix(iron, copper, 0.25))
      planks(k, [wood, mix(wood, copper, 0.4), mix(wood, copper, 0.7), mix(wood, brass, 0.2)])
      k.ring(teal, 4.7, 6, 8).ring(brass, 4.55, 4.7, 8).ring(brass, 6, 6.15, 8)
      lane(k, teal, brass, 5.7, 2, 1)
      // 뒷벽: 청록 철판, 황동 기둥, 큰 시계
      k.add('box', teal, [H * 2 + 1, 7.6, 0.6], [0, 3.8, -H - 0.3])
      for (let x = -13; x <= 13.1; x += 4.33) if (Math.abs(x) > 3) k.add('box', brass, [0.45, 7.8, 0.35], [x, 3.9, -H + 0.1])
      k.add('box', brass, [H * 2 + 1, 0.35, 0.5], [0, 7.6, -H]).add('box', copper, [H * 2 + 1, 0.8, 0.5], [0, 0.4, -H])
      k.place(0, -H + 0.35, 0, 1, () => {
        k.add('tube', back, [7, 0.2, 7], [0, 4.6, 0], 'glow', [Math.PI / 2, 0, 0]).add('donut', brass, [7.4, 7.4, 3], [0, 4.6, 0.1])
        k.add('hoop', copper, [5.2, 5.2, 5.2], [0, 4.6, 0.2], 'lit').add('donut', brass, [1.4, 1.4, 1.6], [0, 4.6, 0.25])
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2
          k.add('box', copper, [0.22, i % 3 ? 0.6 : 1, 0.16], [Math.sin(a) * 2.95, 4.6 + Math.cos(a) * 2.95, 0.2], 'lit', [0, 0, -a])
          k.add('box', brass, [0.6, 0.7, 0.5], [Math.sin(a) * 4.1, 4.6 + Math.cos(a) * 4.1, 0], 'lit', [0, 0, -a])
        }
        k.add('box', iron, [0.2, 2.6, 0.14], [0.75, 5.5, 0.32], 'lit', [0, 0, -0.7]).add('box', iron, [0.26, 1.8, 0.14], [-0.75, 4.9, 0.32], 'lit', [0, 0, 1.2])
      })
      for (const s of [-1, 1]) {
        k.add('donut', brass, [2.6, 2.6, 2.4], [s * 6.6, 6, -H + 0.4]).add('donut', copper, [1.8, 1.8, 2.4], [s * 8.3, 4.7, -H + 0.4])
        k.add('box', cloth, [1.4, 2.8, 0.1], [s * 5.6, 3, -H + 0.35]).add('donut', gas, [0.8, 0.8, 0.8], [s * 5.6, 3.2, -H + 0.45])
        k.add('tube', copper, [0.5, 14, 0.5], [s * (H - 0.3), 2.6, -4], 'lit', [Math.PI / 2, 0, 0]).add('tube', brass, [0.36, 12, 0.36], [s * (H - 0.2), 3.4, -4.5], 'lit', [Math.PI / 2, 0, 0])
        k.add('box', teal, [0.5, 1.6, H * 1.4], [s * (H + 0.2), 0.8, -3.4])
        for (const z of [-9, -4, 1]) k.add('tube', copper, [0.5, 3.4, 0.5], [s * (H - 0.3), 1.7, z]).add('donut', brass, [0.9, 0.9, 1], [s * (H - 0.3), 2.6, z], 'lit', [Math.PI / 2, 0, 0])
        k.add('box', iron, [0.9, 1.1, 0.9], [s * 3.8, 0.55, H]).add('box', brass, [1, 0.12, 1], [s * 3.8, 1.12, H])
        k.place(s * 3.8, H, 0, 0.8, () => pot(k, 0, 0, brass, leaf), 1.15)
      }
      // 보일러
      k.add('tube', copper, [2.8, 3.4, 2.8], [-10.6, 1.9, -10.6]).add('ball', copper, [2.8, 1.8, 2.8], [-10.6, 3.6, -10.6]).add('tube', brass, [2.95, 0.25, 2.95], [-10.6, 1.2, -10.6]).add('tube', brass, [2.95, 0.25, 2.95], [-10.6, 3, -10.6]).add('tube', brass, [0.7, 4, 0.7], [-10.6, 5.8, -10.6]).add('tube', gas, [1, 0.12, 1], [-10.6, 1.9, -9.2], 'glow', [Math.PI / 2, 0, 0])
      shelf(k, 10.4, -H + 0.8, 0, copper, [cloth, teal, brass, back], 3.6, 3)
      edge(2.2, (x, z, turn) => {
        k.add('box', brass, [0.3, 1.5, 0.3], [x, 0.75, z]).add('ball', gas, [0.36, 0.36, 0.36], [x, 1.6, z])
        k.add('box', copper, [turn ? 0.14 : 2.2, 0.14, turn ? 2.2 : 0.14], [x, 1.25, z]).add('box', copper, [turn ? 0.1 : 2.2, 0.1, turn ? 2.2 : 0.1], [x, 0.7, z])
      })
      // 받침대 위의 비행선
      k.add('octa', teal, [6.4, 0.3, 6.4], [0, 0.15, 0]).add('octa', brass, [5.6, 0.34, 5.6], [0, 0.42, 0]).add('octa', teal, [4.8, 0.5, 4.8], [0, 0.75, 0]).add('octa', brass, [5, 0.12, 5], [0, 1.05, 0])
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) / 8) * Math.PI * 2
        k.add('tube', brass, [0.16, 0.8, 0.16], [Math.cos(a) * 2.2, 1.45, Math.sin(a) * 2.2])
        if (i % 2) k.add('ball', gas, [0.4, 0.45, 0.4], [Math.cos(a) * 2.2, 2, Math.sin(a) * 2.2], 'glow')
      }
      k.add('cone', brass, [1.4, 1.6, 1.4], [0, 1.8, 0])
      k.place(0, 0, -0.35, 1, () => {
        k.add('ball', back, [5.4, 2.1, 2.1], [0, 4, 0])
        for (const [x, d] of [[-1.7, 1.66], [-0.6, 2.1], [0.6, 2.1], [1.7, 1.66]]) k.add('tube', cloth, [d, 0.62, d], [x, 4, 0], 'lit', [0, 0, Math.PI / 2])
        k.add('box', copper, [1.9, 0.5, 0.7], [0, 2.75, 0]).add('box', brass, [2, 0.12, 0.8], [0, 3.02, 0]).add('cone', brass, [0.8, 0.8, 0.8], [-2.8, 4, 0], 'lit', [0, 0, Math.PI / 2])
        for (const t of [0, Math.PI / 2]) k.add('box', cloth, [1, 1.9, 0.1], [2.5, 4, 0], 'lit', [t, 0, 0])
      }, 0)
    },
  },

  /** 옥상 데이터 클럽: 젖은 타일, 네온 길, 서버, 홀로그램 도시 */
  cyber: {
    mood: ([night, server, tile, , , path, holo]) => ({
      sky: night, fog: [30, 74], air: ['#a48cff', '#5a2470', 2.6], sun: ['#a98bff', 1.3, [5, 14, 6]], core: [holo, 120],
      lamp: path,
      room: { floor: [tile, mix(tile, night, 0.4)], wall: server, trim: path, pane: holo },
    }),
    draw: (k, [night, server, tile, glint, sign, path, holo, core]) => {
      slab(k, server, 0.6, 2.4)
      tiles(k, 1.86, [tile, tile, mix(tile, night, 0.35), mix(tile, glint, 0.22)])
      k.ring(path, 5.5, 5.64, 6, 'glow').ring(path, 10.6, 10.72, 6, 'glow').ring(holo, 3.7, 3.78, 48, 'glow')
      for (const s of [-1, 1]) k.add('box', path, [0.12, 0.05, 7.4], [s * 2.2, 0.02, 9.2], 'glow')
      for (const z of [7, 9, 11]) for (const s of [-1, 1]) k.add('box', path, [0.9, 0.05, 0.14], [s * 0.34, 0.02, z], 'glow', [0, s * 0.7, 0])
      city(k, mix(night, sign, 0.12), [sign, holo, path, sign], 23, 0.34)
      k.add('ball', mix(path, '#ffffff', 0.15), [8, 8, 8], [6, 4.5, -31], 'glow').add('ball', night, [1.8, 1.8, 0.4], [4.6, 5.6, -26.9], 'ghost')
      // 뒷벽: 서버와 네온 간판
      k.add('box', server, [H * 2 + 1, 2.4, 0.8], [0, 1.2, -H - 0.2]).add('box', path, [H * 2 + 1, 0.12, 0.12], [0, 2.5, -H + 0.2], 'glow')
      for (let x = -11.6; x <= 11.7; x += 1.66) {
        if (Math.abs(x) < 2.6) continue
        k.add('box', night, [1.45, 3.6, 1], [x, 1.8, -H + 0.5]).add('box', glint, [1.5, 0.1, 1.05], [x, 3.62, -H + 0.5])
        for (let y = 0.5; y < 3.4; y += 0.42) k.add('box', Math.round(y * 10 + x) % 4 ? holo : path, [0.9, 0.1, 0.05], [x, y, -H + 1.03], 'glow')
      }
      k.add('box', night, [4.4, 2.6, 0.3], [0, 4, -H]).add('box', path, [4.6, 0.12, 0.34], [0, 5.35, -H], 'glow').add('box', path, [4.6, 0.12, 0.34], [0, 2.7, -H], 'glow')
      for (const [x, w, c] of [[-1, 1.6, holo], [0.9, 1.4, path]] as [number, number, string][]) k.add('box', c, [w, 0.3, 0.1], [x, 4.5, -H + 0.2], 'glow').add('box', core, [w * 0.7, 0.16, 0.1], [x, 3.9, -H + 0.2], 'glow').add('box', c, [w, 0.12, 0.1], [x, 3.4, -H + 0.2], 'glow')
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++) k.add('tube', i % 2 ? glint : server, [0.36, 15, 0.36], [s * (H + 0.1), 1.6 + i * 0.5, -5], 'lit', [Math.PI / 2, 0, 0])
        k.add('box', path, [0.1, 2.4, 1.3], [s * (H - 0.3), 3.6, -9], 'ghost').add('box', path, [0.12, 0.1, 1.5], [s * (H - 0.3), 4.85, -9], 'glow')
      }
      edge(2.3, (x, z, turn, i) => {
        k.add('box', server, [0.55, 1.5, 0.55], [x, 0.75, z]).add('box', i % 2 ? path : holo, [0.42, 0.14, 0.42], [x, 1.58, z], 'glow')
        for (const y of [0.6, 1.1]) k.add('box', mix(server, glint, 0.4), [turn ? 0.12 : 2.3, 0.12, turn ? 2.3 : 0.12], [x, y, z])
      })
      // 소파
      k.place(-10.6, 4.6, Math.PI / 2, 1, () => k.add('box', mix(path, night, 0.45), [3.8, 0.6, 1.3], [0, 0.4, 0]).add('box', mix(path, night, 0.3), [3.8, 1, 0.4], [0, 0.9, -0.6]).add('box', path, [3.8, 0.06, 0.06], [0, 0.1, 0.68], 'glow'))
      // 홀로그램 도시
      k.add('tube', server, [6.6, 0.3, 6.6], [0, 0.15, 0]).add('tube', path, [6.1, 0.1, 6.1], [0, 0.34, 0], 'glow').add('tube', server, [5.7, 0.4, 5.7], [0, 0.55, 0]).add('tube', path, [4.9, 0.1, 4.9], [0, 0.78, 0], 'glow').add('tube', mix(server, sign, 0.4), [4.5, 0.4, 4.5], [0, 0.98, 0]).add('tube', holo, [4, 0.06, 4], [0, 1.2, 0], 'glow')
      const r = dice(9)
      for (let i = 0; i < 30; i++) {
        const a = r() * 6.28
        const d = Math.sqrt(r()) * 1.7
        const tall = Math.max(0.5, 3.6 - d * 1.7 + r() * 0.7)
        k.add('box', i % 7 ? holo : core, [0.34, tall, 0.34], [Math.cos(a) * d, 1.2 + tall / 2, Math.sin(a) * d], 'ghost')
        if (i % 2) k.add('box', core, [0.36, 0.05, 0.36], [Math.cos(a) * d, 1.2 + tall, Math.sin(a) * d], 'glow')
      }
      k.add('box', core, [0.2, 4.4, 0.2], [0, 3.4, 0], 'glow')
      k.add('hoop', holo, [4.8, 4.8, 4.8], [0, 2.6, 0], 'glow', [Math.PI / 2 - 0.12, 0.1, 0]).add('hoop', holo, [3.8, 3.8, 3.8], [0, 3.8, 0], 'glow', [Math.PI / 2 + 0.16, 0, 0])
    },
  },

  /** 궤도 위성 정비소: 세라믹 바닥, 주황 유도선, 행성, 위성 */
  sf: {
    mood: ([space, , panel, ceramic, planet, safe, , work]) => ({
      sky: mix(space, planet, 0.18), fog: [40, 110], air: ['#eef0ff', '#8f86ad', 1.6], sun: [work, 1.6, [7, 15, 8]], core: [work, 10],
      lamp: work,
      room: { floor: [ceramic, mix(ceramic, panel, 0.35)], wall: panel, trim: safe, pane: planet },
    }),
    draw: (k, [, steel, panel, ceramic, planet, safe, status, work]) => {
      slab(k, steel, 0.8, 1.6)
      tiles(k, 1.86, [ceramic, ceramic, mix(ceramic, panel, 0.25), mix(ceramic, '#ffffff', 0.35)])
      k.ring(safe, 5.6, 5.8, 8).ring(mix(panel, steel, 0.3), 4.4, 5.6, 8).ring(safe, 10.6, 10.76, 8)
      for (const s of [-1, 1]) k.add('box', safe, [0.18, 0.05, 7.4], [s * 2.2, 0.01, 9.2])
      for (const z of [7, 9, 11]) for (const s of [-1, 1]) k.add('box', safe, [1, 0.05, 0.24], [s * 0.36, 0.01, z], 'lit', [0, s * 0.7, 0])
      // 우주와 행성
      const r = dice(41)
      for (let i = 0; i < 140; i++) k.add('ball', i % 5 ? '#ffffff' : work, [0.16, 0.16, 0.16], [(r() - 0.5) * 110, r() * 44 - 26, -46 - r() * 6], 'glow')
      k.add('ball', planet, [34, 34, 34], [13, -11, -44], 'glow').add('ball', mix(planet, '#9fc4ff', 0.6), [28, 28, 14], [10, -8, -36], 'ghost').add('hoop', mix(planet, '#ffffff', 0.6), [54, 54, 40], [13, -9, -44], 'glow', [1.42, 0.22, 0])
      // 유리 돔의 뼈대
      for (const x of [-13.4, -8, -2.7, 2.7, 8, 13.4]) k.add('box', steel, [0.35, 9, 0.35], [x, 4.5, -H - 0.4])
      for (const y of [2.6, 5.8, 9]) k.add('box', steel, [H * 2 + 1.2, 0.35, 0.35], [0, y, -H - 0.4])
      k.add('box', ceramic, [H * 2 + 1.4, 2.5, 0.7], [0, 1.25, -H - 0.3]).add('box', safe, [H * 2 + 1.4, 0.22, 0.1], [0, 2.1, -H + 0.1])
      for (let x = -11.6; x < 12; x += 3.3) k.add('box', panel, [2.4, 1.3, 0.12], [x, 1, -H + 0.1]).add('box', status, [0.5, 0.16, 0.06], [x + 0.7, 1.35, -H + 0.19], 'glow')
      for (const s of [-1, 1]) {
        k.add('box', ceramic, [0.8, 2.4, H * 1.3], [s * (H + 0.2), 1.2, -4]).add('box', safe, [0.1, 0.2, H * 1.3], [s * (H - 0.24), 2, -4])
        for (const z of [-10, -6, -2, 2]) k.add('box', panel, [0.12, 1.3, 2.4], [s * (H - 0.22), 1, z]).add('box', status, [0.06, 0.16, 0.6], [s * (H - 0.3), 1.3, z + 0.6], 'glow')
        k.add('tube', safe, [0.4, 13, 0.4], [s * (H + 0.1), 2.8, -4], 'lit', [Math.PI / 2, 0, 0])
        k.add('tube', steel, [1.1, 1, 1.1], [s * 3.9, 0.5, H]).add('box', work, [0.7, 0.5, 0.7], [s * 3.9, 1.25, H], 'glow').add('box', steel, [0.9, 0.14, 0.9], [s * 3.9, 1.6, H])
        pot(k, s * 11.4, -10.8, ceramic, '#6f9a3c', 1.2)
        // 정비 상자
        k.add('box', panel, [1.6, 1.1, 1.3], [s * 11.2, 0.55, 7.4]).add('box', safe, [1.64, 0.2, 1.34], [s * 11.2, 0.75, 7.4]).add('box', ceramic, [1.1, 0.8, 1], [s * 11.5, 1.5, 7.2])
      }
      edge(2.3, (x, z, turn) => {
        k.add('box', panel, [turn ? 0.8 : 2.2, 0.7, turn ? 2.2 : 0.8], [x, 0.35, z]).add('tube', safe, [0.24, 2.3, 0.24], [x, 1.2, z], 'lit', turn ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2]).add('tube', safe, [0.24, 0.8, 0.24], [x, 0.9, z])
      })
      // 크레인
      k.add('box', safe, [0.8, 7, 0.8], [-9.4, 3.5, -11.4]).add('box', safe, [8, 0.7, 0.7], [-6, 6.9, -11.4]).add('box', steel, [0.12, 2, 0.12], [-3, 5.6, -11.4]).add('hoop', steel, [0.8, 0.8, 3], [-3, 4.4, -11.4])
      // 위성
      k.add('octa', steel, [6.6, 0.3, 6.6], [0, 0.15, 0]).add('octa', ceramic, [5.6, 0.3, 5.6], [0, 0.42, 0]).add('octa', steel, [4.4, 0.4, 4.4], [0, 0.74, 0])
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) / 8) * Math.PI * 2
        k.add('tube', safe, [0.16, 0.9, 0.16], [Math.cos(a) * 2.7, 0.9, Math.sin(a) * 2.7])
        if (i !== 1 && i !== 2) k.add('box', safe, [2.05, 0.12, 0.12], [Math.cos(a + 0.39) * 2.5, 1.3, Math.sin(a + 0.39) * 2.5], 'lit', [0, -a - 0.39 + Math.PI / 2, 0])
      }
      k.add('tube', steel, [1.2, 1.2, 1.2], [0, 1.5, 0])
      k.place(0, 0, -0.5, 1, () => {
        k.add('box', mix(panel, steel, 0.35), [2.3, 2, 2], [0, 3.2, 0], 'lit', [0, 0, 0.2]).add('box', safe, [0.5, 2.06, 2.06], [0.4, 3.28, 0], 'lit', [0, 0, 0.2]).add('box', status, [0.3, 0.3, 2.08], [-0.6, 3.5, 0], 'glow', [0, 0, 0.2]).add('tube', steel, [1, 0.6, 1], [-1.1, 2.98, 0], 'lit', [0, 0, Math.PI / 2 + 0.2])
        for (const s of [-1, 1]) {
          k.add('tube', steel, [0.16, 1, 0.16], [0, 3.2, s * 1.3], 'lit', [Math.PI / 2, 0, 0])
          k.add('box', planet, [1.5, 0.1, 2.6], [0, 3.2, s * 3], 'lit', [0, 0, 0.5])
          for (const d of [-0.85, 0, 0.85]) k.add('box', ceramic, [1.54, 0.12, 0.07], [0, 3.2, s * 3 + d], 'lit', [0, 0, 0.5])
        }
        k.add('tube', steel, [0.14, 1.2, 0.14], [0.4, 4.5, 0]).add('cone', ceramic, [2, 0.7, 2], [0.5, 5.2, 0], 'lit', [Math.PI, 0, 0.5]).add('ball', status, [0.26, 0.26, 0.26], [0.75, 5.75, 0], 'glow')
      })
    },
  },

  /** 캠퍼스 새벽 카페: 월넛 바닥, 비 오는 창밖 도시, 펜던트 조명, 큰 테이블 */
  cafe: {
    mood: ([night, brick, walnut, table, , , lamp, pane]) => ({
      sky: night, fog: [26, 66], air: ['#b9b4e6', '#6a3a28', 1.7], sun: ['#ffcf96', 1.3, [5, 13, 7]], core: [lamp, 150],
      lamp: pane,
      room: { floor: [walnut, mix(walnut, brick, 0.4)], wall: mix(brick, walnut, 0.45), trim: table, pane },
    }),
    draw: (k, [night, brick, walnut, table, fabric, teal, lamp, pane]) => {
      slab(k, brick, 0.5, 1)
      planks(k, [walnut, mix(walnut, brick, 0.35), mix(walnut, table, 0.3), mix(walnut, brick, 0.6)])
      city(k, mix(night, fabric, 0.35), [pane, lamp, pane, mix(pane, '#9fb4ff', 0.5)], 17, 0.4)
      // 창밖의 비
      const r = dice(77)
      for (let i = 0; i < 170; i++) k.add('box', '#9fb4e8', [0.04, 1 + r(), 0.04], [(r() - 0.5) * 34, r() * 13 - 1, -H - 1.5 - r() * 4], 'ghost', [0, 0, 0.12])
      // 왼쪽 벽돌벽, 뒤쪽 창
      const row = dice(3)
      for (let y = 0; y < 9; y++)
        for (let z = -H + (y % 2) * 0.7; z < 4; z += 1.4) k.add('box', [walnut, mix(walnut, brick, 0.4), mix(walnut, table, 0.25)][Math.floor(row() * 3)], [0.6, 0.56, 1.32], [-H - 0.3, 0.32 + y * 0.62, z + 0.7])
      k.add('box', brick, [H * 2 + 1, 1.1, 0.7], [0, 0.55, -H - 0.2]).add('box', table, [H * 2 + 1, 0.14, 1.1], [0, 1.16, -H]).add('box', brick, [H * 2 + 1, 0.5, 0.6], [0, 5.9, -H - 0.2])
      for (let x = -13; x <= 13.1; x += 2.9) k.add('box', brick, [0.26, 5, 0.4], [x, 3.4, -H - 0.2])
      k.add('box', brick, [0.6, 1.1, 17], [H + 0.2, 0.55, -4.5])
      for (let z = -12.4; z < 4; z += 3.2) k.add('box', brick, [0.4, 5, 0.26], [H + 0.2, 3.4, z])
      k.add('box', brick, [0.6, 0.5, 17], [H + 0.2, 5.9, -4.5])
      // 바와 커피 기계, 책장
      k.place(-H + 1.6, -6.8, Math.PI / 2, 1, () => {
        k.add('box', mix(walnut, brick, 0.4), [6, 1.2, 1.2], [0, 0.6, 0]).add('box', pane, [6.2, 0.14, 1.4], [0, 1.26, 0])
        k.add('box', '#c9ccd6', [1.7, 0.9, 0.8], [-1.4, 1.8, 0]).add('box', night, [1.5, 0.3, 0.1], [-1.4, 1.8, 0.42]).add('tube', '#c9ccd6', [0.5, 0.9, 0.5], [0.2, 1.8, 0]).add('ball', pane, [0.9, 0.7, 0.9], [1.8, 1.6, 0], 'ghost').add('tube', lamp, [0.6, 0.3, 0.6], [1.8, 1.5, 0])
      })
      shelf(k, -7.4, -H + 0.9, 0, walnut, [teal, fabric, lamp, '#a44335', pane], 3.4, 4)
      // 스탠드와 빈백
      k.add('tube', brick, [0.12, 3.2, 0.12], [-11.4, 1.6, -1.4]).add('cone', pane, [1.5, 1, 1.5], [-11.4, 3.5, -1.4], 'glow')
      for (const [x, z, c] of [[-10.4, 1.6, '#a44335'], [-11.2, 4.4, lamp], [-8.9, 3.9, fabric]] as [number, number, string][]) k.add('ball', c, [2, 1.3, 2], [x, 0.55, z]).add('ball', mix(c, '#000000', 0.2), [1.3, 1, 1.3], [x - 0.2, 0.95, z - 0.2])
      k.add('tube', table, [1.3, 0.12, 1.3], [-10, 0.7, 3.1]).add('tube', brick, [0.18, 0.66, 0.18], [-10, 0.33, 3.1])
      for (const [x, z, s] of [[-11.6, -11.4, 1.3], [11.6, -11.4, 1.4], [11.7, 3, 1.3], [-11.6, 10.6, 1.2], [11.4, 11, 1.4]]) pot(k, x, z, table, teal, s)
      // 화이트보드
      k.place(11.3, -4.6, -Math.PI / 2 - 0.2, 1, () => k.add('box', table, [3.6, 2.3, 0.12], [0, 2.2, 0]).add('box', '#eef0f6', [3.3, 2, 0.06], [0, 2.2, 0.08]).add('box', table, [0.12, 1.3, 0.12], [-1.5, 0.6, 0]).add('box', table, [0.12, 1.3, 0.12], [1.5, 0.6, 0]).add('box', teal, [1.4, 0.08, 0.04], [-0.6, 2.7, 0.13]).add('box', lamp, [2, 0.08, 0.04], [-0.3, 2.3, 0.13]))
      edge(2.6, (x, z, turn, i) => i % 2 ? k.add('box', table, [turn ? 0.7 : 2.4, 0.16, turn ? 2.4 : 0.7], [x, 0.75, z]).add('box', brick, [turn ? 0.5 : 2, 0.7, turn ? 2 : 0.5], [x, 0.35, z]) : pot(k, x, z, brick, teal, 0.8), false)
      // 러그와 큰 테이블
      k.add('box', fabric, [9, 0.06, 6.4], [0, 0.01, 0]).add('box', lamp, [8.4, 0.07, 0.1], [0, 0.01, 2.9]).add('box', lamp, [8.4, 0.07, 0.1], [0, 0.01, -2.9]).add('box', lamp, [0.1, 0.07, 5.8], [4.2, 0.01, 0]).add('box', lamp, [0.1, 0.07, 5.8], [-4.2, 0.01, 0])
      k.add('box', table, [5.4, 0.24, 2.5], [0, 1.15, 0])
      for (const x of [-2.4, 2.4]) for (const z of [-1, 1]) k.add('box', walnut, [0.24, 1.05, 0.24], [x, 0.52, z])
      for (const [x, z, t] of [[-1.7, 0.65, 0], [1.6, 0.65, 0], [-0.6, -0.65, Math.PI], [1.9, -0.65, Math.PI]]) k.place(x, z, t, 1, () => k.add('box', night, [0.9, 0.05, 0.6], [0, 1.3, 0]).add('box', night, [0.9, 0.6, 0.05], [0, 1.6, -0.3], 'lit', [-0.2, 0, 0]).add('box', '#8fb4ff', [0.8, 0.5, 0.04], [0, 1.61, -0.26], 'glow', [-0.2, 0, 0]))
      for (const [x, z] of [[-0.6, 0.5], [0.6, 0.7], [0.5, -0.6]]) k.add('tube', '#eef0f6', [0.24, 0.28, 0.24], [x, 1.4, z])
      k.add('box', teal, [0.7, 0.14, 0.5], [0.3, 1.34, 0.1]).add('box', lamp, [0.66, 0.14, 0.46], [0.32, 1.48, 0.1])
      k.place(-0.4, -0.1, 0, 0.55, () => pot(k, 0, 0, pane, teal), 1.27)
      for (const x of [-1.7, 0, 1.7]) for (const z of [-1, 1]) k.add('box', walnut, [0.9, 0.12, 0.8], [x, 0.7, z * 1.95]).add('box', walnut, [0.9, 0.9, 0.12], [x, 1.2, z * 2.35]).add('box', brick, [0.7, 0.66, 0.6], [x, 0.33, z * 1.95])
      for (const [x, z] of [[-1.6, 0], [1.6, 0], [-7, -9.6], [0, -9.8], [7, -9.6]]) k.add('box', night, [0.05, 3, 0.05], [x, 6.2, z]).add('cone', mix(lamp, brick, 0.45), [1.3, 0.7, 1.3], [x, 4.7, z], 'glow').add('tube', pane, [1.32, 0.12, 1.32], [x, 4.34, z], 'glow')
    },
  },
}

export const moodOf = (w: World): Mood => BUILD[w.id].mood(w.colors)

export const drawWorld = (k: Kit, w: World): void => BUILD[w.id].draw(k, w.colors)
