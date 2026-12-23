/**
 * 받은 트로피 조합을 내 방에서 보여 줄 3D 블록(복셀) 모형으로 만든다.
 *
 * 파츠마다 손으로 모델링하지 않는다. src/assets/trophy/sheet.png의 96px 그림에서
 * 줄별 폭과 대표색을 읽어 블록을 쌓으므로 40개 파츠의 어떤 조합이든 모형이 나온다.
 * 명암은 면마다 미리 곱해 꼭짓점 색에 굽고(unlit), 방 조명/테마가 바뀌어도 느낌이 같다.
 *
 * 받침대·컵·손잡이는 원본 3px이 블록 한 개, 배지·장식은 2px이 한 개(별·방패·고양이가
 * 뭉개지지 않게). 같은 조합은 한 번만 만들어 다시 쓰고, 안 쓰는 것은 prune으로 지운다.
 */
import * as THREE from 'three'
import { TROPHY_SLOTS } from '../core/trophy'

const N = 96
const AXIS = 48

type RGB = [number, number, number]
type Slot = 'base' | 'cup' | 'handles' | 'badge' | 'top'
const SLOTS: Slot[] = ['base', 'cup', 'handles', 'badge', 'top']

interface Part {
  on: (x: number, y: number) => boolean
  half: (y: number) => number
  mean: (X: number, Y: number, s: number) => RGB | null
  color: (X: number, Y: number, s: number) => RGB | null
  cover: (X: number, Y: number, s: number) => number
  dist: (X: number, Y: number) => number
  y0: number
  y9: number
}

interface Opt {
  depth?: number
  handle?: number
  puff?: number
  badge?: number
  topMin?: number
  inner?: number
  only?: Slot[]
  tones?: Partial<Record<Slot, number>>
}

/** 한 파츠 그림(96px)을 읽어 모양·색을 재는 도구를 돌려준다 */
const readPart = (sheet: CanvasImageSource, slot: Slot, v: number, tones = 0): Part => {
  const c = document.createElement('canvas')
  c.width = c.height = N
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(sheet, v * N, SLOTS.indexOf(slot) * N, N, N, 0, 0, N, N)
  const d = g.getImageData(0, 0, N, N).data
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N && d[(y * N + x) * 4 + 3] > 128
  const lum = (x: number, y: number) => { const i = (y * N + x) * 4; return 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2] }
  // 어두운 바깥선: 모양에는 쓰되 색을 고를 때는 뺀다
  const line = new Uint8Array(N * N)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (on(x, y) && lum(x, y) < 78) {
    let e = false
    for (let j = -2; j <= 2 && !e; j++) for (let i = -2; i <= 2; i++) if (!on(x + i, y + j)) { e = true; break }
    if (e) line[y * N + x] = 1
  }
  const half = (yv: number) => { const y = Math.round(yv); let l = -1, r = -1; for (let x = 0; x < N; x++) if (on(x, y)) { if (l < 0) l = x; r = x } return l < 0 ? 0 : (r - l + 1) / 2 }
  let y0 = N, y9 = -1
  for (let y = 0; y < N; y++) if (half(y)) { y0 = Math.min(y0, y); y9 = y }
  // 윈도 평균색(바깥선 제외). 비면 축 쪽으로 걸어가며 다시 잰다
  const color = (X0: number, Y0: number, s: number): RGB | null => {
    let X = X0, Y = Y0
    for (let k = 0; k < 14; k++) {
      let r = 0, gg = 0, b = 0, n = 0; const h = s / 2
      for (let y = Math.round(Y - h); y < Math.round(Y + h); y++) for (let x = Math.round(X - h); x < Math.round(X + h); x++) if (on(x, y) && !line[y * N + x]) { const i = (y * N + x) * 4; r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++ }
      if (n >= Math.max(1, s * s * 0.15)) return [r / n, gg / n, b / n]
      X += Math.sign(AXIS - X) * Math.min(1.5, Math.abs(AXIS - X))
      if (k > 3) Y += Y > (y0 + y9) / 2 ? -1 : 1
    }
    return null
  }
  const cover = (X: number, Y: number, s: number) => { let n = 0; const h = s / 2; for (let y = Math.round(Y - h); y < Math.round(Y + h); y++) for (let x = Math.round(X - h); x < Math.round(X + h); x++) if (on(x, y)) n++; return n / (s * s) }
  // 색 묶음(대표색 k개)과 그 안에서 가장 많이 나온 색: 꽃잎·보석·책을 또렷하게
  const px: RGB[] = []
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (on(x, y) && !line[y * N + x]) { const i = (y * N + x) * 4; px.push([d[i], d[i + 1], d[i + 2]]) }
  const near = (col: RGB, P: RGB[]) => { let b = 0, m = 1e9; P.forEach((q, i) => { const e = (q[0] - col[0]) ** 2 * 0.3 + (q[1] - col[1]) ** 2 * 0.59 + (q[2] - col[2]) ** 2 * 0.11 + ((q[0] - q[2]) - (col[0] - col[2])) ** 2 * 0.25; if (e < m) { m = e; b = i } }); return b }
  let pal: RGB[] | null = null
  const palette = (k: number): RGB[] => {
    if (pal) return pal
    px.sort((a, b) => a[0] * 0.3 + a[1] * 0.59 + a[2] * 0.11 - (b[0] * 0.3 + b[1] * 0.59 + b[2] * 0.11))
    let P: RGB[] = Array.from({ length: k }, (_, i) => px[Math.floor((i + 0.5) / k * px.length)] ?? [0, 0, 0])
    for (let n = 0; n < 14; n++) {
      const S = P.map(() => [0, 0, 0, 0])
      for (const col of px) { const s = S[near(col, P)]; s[0] += col[0]; s[1] += col[1]; s[2] += col[2]; s[3]++ }
      P = P.map((q, i) => S[i][3] ? [S[i][0] / S[i][3], S[i][1] / S[i][3], S[i][2] / S[i][3]] : q)
    }
    return (pal = P)
  }
  const tone = (X0: number, Y0: number, s: number, k: number): RGB | null => {
    const P = palette(k)
    let X = X0, Y = Y0
    for (let n = 0; n < 14; n++) {
      const cnt = new Array(P.length).fill(0); let t = 0; const h = s / 2
      for (let y = Math.round(Y - h); y < Math.round(Y + h); y++) for (let x = Math.round(X - h); x < Math.round(X + h); x++) if (on(x, y) && !line[y * N + x]) { const i = (y * N + x) * 4; cnt[near([d[i], d[i + 1], d[i + 2]], P)]++; t++ }
      if (t >= Math.max(1, s * s * 0.15)) return P[cnt.indexOf(Math.max(...cnt))]
      X += Math.sign(AXIS - X) * Math.min(1.5, Math.abs(AXIS - X))
      if (n > 3) Y += Y > (y0 + y9) / 2 ? -1 : 1
    }
    return null
  }
  let dt: Float32Array | null = null
  const dist = (X: number, Y: number) => {
    if (!dt) {
      dt = new Float32Array(N * N)
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (on(x, y)) { let m = 99; for (let j = -16; j <= 16; j++) for (let i = -16; i <= 16; i++) if (!on(x + i, y + j)) m = Math.min(m, Math.hypot(i, j)); dt[y * N + x] = m }
    }
    return dt[Math.round(Y) * N + Math.round(X)] || 0
  }
  return { on, half, mean: color, color: tones ? (X, Y, s) => tone(X, Y, s, tones) : color, cover, dist, y0, y9 }
}

// 파츠 그림을 읽은 결과(모양·색·거리)는 부위·번호·색묶음 수마다 한 번만 만들어 다시 쓴다.
// 시트는 하나뿐이라 키에 넣지 않는다. 방에 들어갈 때 같은 파츠를 거듭 읽는 멈춤을 없앤다.
const partCache = new Map<string, Part>()
const readPartCached = (sheet: CanvasImageSource, slot: Slot, v: number, tones: number): Part => {
  const key = `${slot}:${v}:${tones}`
  let p = partCache.get(key)
  if (!p) { p = readPart(sheet, slot, v, tones); partCache.set(key, p) }
  return p
}

interface VoxOut { vox: Map<string, RGB>; nx: number; ny: number; floor: number }

/** 파츠 그림들을 복셀(블록) 맵으로 쌓는다 */
const buildVoxels = (sheet: CanvasImageSource, parts: Record<Slot, number>, s: number, opt: Opt = {}): VoxOut => {
  const P = Object.fromEntries(SLOTS.map((k) => [k, readPartCached(sheet, k, parts[k], opt.tones?.[k] ?? 0)])) as Record<Slot, Part>
  const vox = new Map<string, RGB>()
  const key = (x: number, y: number, z: number) => x + ',' + y + ',' + z
  const base0 = P.base
  const FLOOR = base0.y9 + 1 - 0.16 * base0.half(base0.y9 - 5) * 0.8
  const nx = N / s, ny = Math.ceil(FLOOR / s), R = Math.ceil(34 / s)
  const ZS = opt.depth || 1
  const cx = (i: number) => (i + 0.5) * s, cy = (j: number) => FLOOR - (j + 0.5) * s, cz = (k: number) => (k + 0.5) * s
  const dim = (col: RGB | null, f: number): RGB | null => col && [col[0] * f, col[1] * f, col[2] * f]
  let slot: Slot = 'base'
  const only = opt.only
  const set = (i: number, j: number, k: number, col: RGB | null) => { if (col && (!only || only.includes(slot))) vox.set(key(i, j, k), col) }

  // 받침대: 그림만큼 넓고 조금 얕은, 모서리를 깎은 상자
  slot = 'base'
  { const p = P.base, K = 0.16, top = p.y0 + K * p.half(p.y0 + 3) * 0.8, bot = FLOOR
    for (let j = 0; j < ny; j++) { const Y = cy(j); if (Y < top - s / 2 || Y > bot) continue; const w = Math.max(p.half(Math.min(Y, p.y9 - 3)), s), dd = w * 0.8
      for (let i = 0; i < nx; i++) for (let k = -R; k < R; k++) { const X = cx(i) - AXIS, Z = cz(k) / ZS; if ((X / w) ** 4 + (Z / dd) ** 4 <= 1) set(i, j, k, p.color(cx(i), Math.min(Y + K * Z, p.y9 - 2), s)) } } }

  // 컵: 축을 중심으로 돌린 모양. 그림의 타원 입구는 실제로 파인 홈으로
  slot = 'cup'
  const p = P.cup
  let mw = 0; for (let y = p.y0; y < (p.y0 + p.y9) / 2; y++) mw = Math.max(mw, p.half(y))
  let rim = p.y0; while (p.half(rim) < mw * 0.985) rim++
  const K = (rim - p.y0) / mw
  let fw = 0, foot = p.y9; for (let y = Math.round(p.y9 - (p.y9 - p.y0) * 0.3); y <= p.y9; y++) if (p.half(y) >= fw) { fw = p.half(y); foot = y }
  const avg = (L: (RGB | null)[]): RGB => { const F = L.filter(Boolean) as RGB[]; return [0, 1, 2].map((i) => F.reduce((a, cc) => a + cc[i], 0) / F.length) as RGB }
  const ring: (RGB | null)[] = [], well: (RGB | null)[] = []
  for (let a = 0; a <= 12; a++) { const q = Math.PI * a / 12, w = p.half(rim); ring.push(p.mean(AXIS + (w - 3) * Math.cos(q), rim + K * w * Math.sin(q) - 1, 3)); well.push(p.mean(AXIS + w * 0.5 * Math.cos(q), rim + K * w * 0.4 * Math.sin(q), 3)) }
  const rimC = avg(ring).map((v) => Math.min(255, v * 1.12)) as RGB, wellC = avg(well)
  const wall = Math.max(s, 3.5), recess = Math.max(1.5 * s, 5)
  for (let j = 0; j < ny; j++) { const Y = cy(j); if (Y < rim - s / 2 || Y > foot + s / 2) continue; const w = p.half(Y)
    for (let i = 0; i < nx; i++) for (let k = -R; k < R; k++) { const X = cx(i) - AXIS, Z = cz(k) / ZS, r = Math.hypot(X, Z); if (r > w) continue; const inner = r < w - wall
      if (inner && Y < rim + recess) continue
      set(i, j, k, opt.tones && Y < rim + s * 0.5 ? rimC : inner && Y < rim + recess + s ? dim(opt.tones ? wellC : p.color(AXIS + X * 0.8, rim + K * Z * 0.6, s), opt.inner || 0.72) : opt.tones && Z < 0 && r < w - wall * 0.2 && Y < rim + recess ? dim(wellC, 0.8) : p.color(AXIS + X * Math.min(1, (w - 1.5) / w), Y + K * Z, s)) } }

  // 판 모양(손잡이·장식)에 두께를 준다. 장식은 가운데를 두툼하게(둥글게 보이도록)
  const slab = (pp: Part, t: (X: number, Y: number) => number) => { for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const X = cx(i), Y = cy(j); if (pp.cover(X, Y, s) < 0.42) continue; const T = t(X, Y), col = pp.color(X, Y, s); for (let k = -R; k < R; k++) if (Math.abs(cz(k)) <= T) set(i, j, k, col) } }
  slot = 'handles'; slab(P.handles, () => opt.handle || 4.6)
  const puff = opt.puff || 0.9
  let m = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) m = Math.max(m, P.top.dist(x, y)); m = Math.min(m, 11)
  slot = 'top'; slab(P.top, (X, Y) => { const D = Math.min(P.top.dist(X, Y) + 1, m); return Math.max(s * (opt.topMin || 0.9), Math.sqrt(2 * m * D - D * D) * puff) })
  for (let j = 0; j < ny; j++) { const Y = cy(j); if (Y > P.top.y9 - s && Y < rim + recess + s) for (let i = 0; i < nx; i++) for (let k = -R; k < R; k++) if (Math.hypot(cx(i) - AXIS, cz(k) / ZS) < 5 && !vox.has(key(i, j, k))) set(i, j, k, P.top.color(cx(i), P.top.y9 - 3, s)) }

  // 배지: 컵 앞면에 붙은 판
  slot = 'badge'
  { const q = P.badge, yc = (q.y0 + q.y9) / 2; let y3 = yc; for (let n = 0; n < 8; n++) y3 = yc - K * p.half(y3); const up = Math.round((yc - y3) / s), zf = Math.ceil(p.half(y3) * ZS / s), bs = opt.badge || 1, bx = (x: number) => AXIS + (x - AXIS) / bs, by = (y: number) => yc + (y - yc) / bs
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (q.cover(bx(cx(i)), by(cy(j)), s / bs) >= 0.45) for (let k = zf - Math.ceil(6 / s); k <= zf; k++) set(i, j + up, k, q.color(bx(cx(i)), by(cy(j)), s / bs)) }

  return { vox, nx, ny, floor: FLOOR }
}

interface Mul { t: number; f: number; s: number; b: number; d: number; ao?: number[] }

const srgbToLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)

type FaceDef = [[number, number, number], number[][], number]

/** 복셀 맵을 면 컬링·AO·면별 명암을 입힌 BufferGeometry로 바꾼다. 색은 sRGB→linear로 구워 넣는다 */
const buildGeometry = (vox: Map<string, RGB>, s: number, stretch: number, mul: Mul): THREE.BufferGeometry => {
  const F: FaceDef[] = [
    [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], mul.t],
    [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], mul.d],
    [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], mul.f],
    [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], mul.b],
    [[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], mul.s],
    [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], mul.s * 1.12],
  ]
  const pos: number[] = [], col: number[] = [], idx: number[] = []
  const has = (x: number, y: number, z: number) => vox.has(x + ',' + y + ',' + z)
  const AO = mul.ao || [0.62, 0.76, 0.89, 1]
  for (const [k, c] of vox) {
    const [x, y, z] = k.split(',').map(Number)
    for (const [n, q, m] of F) {
      if (has(x + n[0], y + n[1], z + n[2])) continue
      const b = pos.length / 3
      const ao: number[] = []
      for (const v of q) {
        pos.push((x + v[0]) * s - AXIS, (y + v[1]) * s * stretch, (z + v[2]) * s)
        const o = [x + n[0], y + n[1], z + n[2]], ax = [0, 1, 2].filter((a) => !n[a]), dd = ax.map((a) => v[a] ? 1 : -1)
        const at = (e: number, f: number) => { const w = [...o]; if (e) w[ax[0]] += dd[0]; if (f) w[ax[1]] += dd[1]; return has(w[0], w[1], w[2]) }
        const e = at(1, 0) ? 1 : 0, f = at(0, 1) ? 1 : 0, a = e && f ? 0 : 3 - (e + f + (at(1, 1) ? 1 : 0))
        ao.push(a)
        for (let i = 0; i < 3; i++) col.push(srgbToLinear(Math.min(1, c[i] / 255 * m * AO[a])))
      }
      if (ao[0] + ao[2] > ao[1] + ao[3]) idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
      else idx.push(b + 1, b + 2, b + 3, b + 1, b + 3, b)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeBoundingBox()
  return g
}

/** 두 패스의 지오메트리를 하나로 합친다 */
const mergeGeos = (geos: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const pos: number[] = [], col: number[] = [], idx: number[] = []
  let off = 0
  for (const g of geos) {
    const p = g.getAttribute('position'), c = g.getAttribute('color'), ix = g.getIndex()!
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); col.push(c.getX(i), c.getY(i), c.getZ(i)) }
    for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + off)
    off += p.count
    g.dispose()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeBoundingBox()
  return g
}

// 최종 설정(시제품 jobs.js의 MIX). 받침대·컵·손잡이는 3px, 배지·장식은 2px.
const STRONG: Mul = { t: 1.2, f: 0.88, s: 0.66, b: 0.55, d: 0.5, ao: [0.78, 0.86, 0.94, 1] }
const TONES: Partial<Record<Slot, number>> = { base: 5, cup: 5, handles: 4, badge: 4, top: 4 }
const BASE_OPT: Opt = { depth: 0.6, handle: 3, puff: 0.4, badge: 1.25, tones: TONES, inner: 0.55 }
const COARSE: Opt = { ...BASE_OPT, only: ['base', 'cup', 'handles'] }
const FINE: Opt = { ...BASE_OPT, only: ['badge', 'top'], badge: 1.2, puff: 0.34, tones: { ...TONES, badge: 5, top: 5 } }
const STRETCH = 1.5

const SLOT_OF = (id: string) => id.split('-')[0] as Slot
/** 'base-05' 같은 파츠 배열을 슬롯별 0-based 인덱스로 */
const toIndices = (parts: readonly string[]): Record<Slot, number> => {
  const out = { base: 0, cup: 0, handles: 0, badge: 0, top: 0 } as Record<Slot, number>
  for (const id of parts) { const slot = SLOT_OF(id); if (TROPHY_SLOTS.includes(slot)) out[slot] = Math.max(0, Number(id.split('-')[1]) - 1) }
  return out
}

export const trophySignature = (parts: readonly string[] | undefined): string => (parts ?? []).join(',')

interface TrophyGeo { fill: THREE.BufferGeometry; hull: THREE.BufferGeometry }
const geoCache = new Map<string, TrophyGeo>()

/** 바깥선을 원본 1px만큼 민 양 (지오메트리 픽셀 단위) */
const OUTLINE_PUSH = 1

/**
 * 실루엣 바깥선용 껍질. 같은 자리에 있는 꼭짓점들의 면 법선을 더해, 그 방향으로 원본 OUTLINE_PUSH만큼
 * 민다. 상자 가운데 기준으로 통째로 키우지 않으므로 받침대·기둥 옆에도 선이 고르게 생긴다.
 * (시제품 jobs.js의 line 부분을 옮김)
 */
const buildHull = (geo: THREE.BufferGeometry, push: number): THREE.BufferGeometry => {
  const src = geo.getAttribute('position')
  const idx = geo.getIndex()!
  const count = src.count
  const nor = new Float32Array(count * 3)
  const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3()
  // 면(사각형=꼭짓점 4개)마다 첫 삼각형으로 법선을 구해 그 네 꼭짓점에 넣는다
  for (let i = 0; i < idx.count; i += 6) {
    const a = idx.getX(i)
    A.fromBufferAttribute(src, a); B.fromBufferAttribute(src, idx.getX(i + 1)); D.fromBufferAttribute(src, idx.getX(i + 2))
    B.sub(A).cross(D.sub(A)).normalize()
    const base = Math.floor(a / 4) * 4
    for (let j = 0; j < 4; j++) { nor[(base + j) * 3] = B.x; nor[(base + j) * 3 + 1] = B.y; nor[(base + j) * 3 + 2] = B.z }
  }
  // 같은 자리 꼭짓점들의 법선을 모아, 축마다 그 부호 방향으로 push만큼 민다
  const acc = new Map<string, [number, number, number]>()
  const key = (i: number) => `${src.getX(i).toFixed(2)},${src.getY(i).toFixed(2)},${src.getZ(i).toFixed(2)}`
  for (let i = 0; i < count; i++) { const k = key(i); const a = acc.get(k) ?? [0, 0, 0]; a[0] += nor[i * 3]; a[1] += nor[i * 3 + 1]; a[2] += nor[i * 3 + 2]; acc.set(k, a) }
  const pos = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const a = acc.get(key(i))!
    pos[i * 3] = src.getX(i) + Math.sign(a[0]) * push
    pos[i * 3 + 1] = src.getY(i) + Math.sign(a[1]) * push
    pos[i * 3 + 2] = src.getZ(i) + Math.sign(a[2]) * push
  }
  const h = new THREE.BufferGeometry()
  h.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  h.setIndex(Array.from({ length: idx.count }, (_, i) => idx.getX(i)))
  return h
}

/** 조합의 지오메트리(채움+바깥선 껍질). 좌표는 픽셀 단위: 받침 바닥 y=0, 좌우·앞뒤 가운데가 원점. 조합별로 캐시 */
const trophyGeometry = (sheet: CanvasImageSource, parts: readonly string[]): TrophyGeo => {
  const sig = trophySignature(parts)
  const hit = geoCache.get(sig)
  if (hit) return hit
  const idx = toIndices(parts)
  const coarse = buildGeometry(buildVoxels(sheet, idx, 3, COARSE).vox, 3, STRETCH, STRONG)
  const fine = buildGeometry(buildVoxels(sheet, idx, 2, FINE).vox, 2, STRETCH, STRONG)
  const fill = mergeGeos([coarse, fine])
  const hull = buildHull(fill, OUTLINE_PUSH)
  const geo = { fill, hull }
  geoCache.set(sig, geo)
  return geo
}

/** 이 조합의 지오메트리가 이미 캐시에 있는지 (방 입장 시 한 프레임에 하나씩 만들지 정할 때 쓴다) */
export const trophyCached = (parts: readonly string[] | undefined): boolean => geoCache.has(trophySignature(parts))

/** 쓰지 않는 조합의 지오메트리를 지운다 (방을 다시 그릴 때 현재 필요한 것만 남긴다) */
export const pruneTrophyCache = (keep: Set<string>): void => {
  for (const [sig, geo] of geoCache) if (!keep.has(sig)) { geo.fill.dispose(); geo.hull.dispose(); geoCache.delete(sig) }
}

const OUTLINE = new THREE.Color('#2a1420').convertSRGBToLinear()
/** 모형 폭이 픽셀 단위 약 96 → 방 월드 단위로 줄이는 배율 (Lv.5 방에서 약 90×107px, 책상보다 조금 큰 크기) */
export const TROPHY_UNIT = 0.0195
/** turn 0~3을 정면·오른쪽45°·뒷면·왼쪽45°로 (90°는 손잡이가 얇은 판으로 보여서 쓰지 않는다) */
export const TROPHY_YAW = [0, -Math.PI / 4, Math.PI, Math.PI / 4]

/**
 * 조합을 3D 블록 모형 Group으로 만든다. 받침 바닥이 y=0, 좌우·앞뒤 가운데가 원점.
 * 채움 메시 + 실루엣 바깥선(뒤집은 껍질) + 바닥 그림자. 지오메트리는 조합별로 공유한다.
 */
export const buildTrophyBlock = (sheet: CanvasImageSource, parts: readonly string[]): THREE.Group => {
  const group = new THREE.Group()
  const { fill, hull } = trophyGeometry(sheet, parts)

  // 실루엣 바깥선: 민 껍질의 뒷면만 어둡게. 깊이에 안 써서 블록 사이로 비치지 않고,
  // 채움보다 먼저 그려서 안쪽에 검은 점이 생기지 않는다
  const outline = new THREE.Mesh(hull, new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide, fog: false, depthWrite: false }))
  outline.renderOrder = 1
  group.add(outline)

  // 채움 메시 (unlit, 꼭짓점 색에 명암을 구워 넣음)
  const mesh = new THREE.Mesh(fill, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }))
  mesh.renderOrder = 2
  group.add(mesh)

  // 바닥 그림자: 받침대보다 조금 넓은 정도(원본 픽셀 반지름 약 27)
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(27, 24),
    new THREE.MeshBasicMaterial({ color: 0x140810, transparent: true, opacity: 0.32, depthWrite: false, fog: false }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.4
  shadow.scale.set(1, 0.62, 1)
  shadow.renderOrder = 0
  group.add(shadow)

  group.scale.setScalar(TROPHY_UNIT)
  return group
}

/** 캐시를 모두 비운다 (테스트·완전 정리용) */
export const clearTrophyCache = (): void => { for (const g of geoCache.values()) { g.fill.dispose(); g.hull.dispose() } geoCache.clear() }
