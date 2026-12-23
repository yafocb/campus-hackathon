import type { PlateDef, Pt } from './types.ts'

/** 카메라가 내려다보는 각도 때문에 바닥의 세로 길이는 그림에서 이만큼 짧아 보인다 */
export const TILT = Math.sin((40 * Math.PI) / 180)

/** 바닥 거리: 그림의 세로를 실제 바닥 길이로 되돌려 잰다 */
export const groundDistance = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], (a[1] - b[1]) / TILT)

const CELL = 7
/** 가구와 벽에서 이만큼 떨어져 걷는다 (카페 크기의 캐릭터 기준) */
const CLEARANCE = 17

/** 가구·벽 충돌과 길찾기. 바닥을 작은 칸으로 나눠 지나갈 수 있는 칸을 기억한다. */
export class WalkMap {
  readonly cols: number
  readonly rows: number
  private open: Uint8Array

  constructor(def: PlateDef) {
    this.cols = Math.ceil(def.size.w / CELL)
    this.rows = Math.ceil(def.size.h / TILT / CELL)
    const canvas = document.createElement('canvas')
    canvas.width = this.cols
    canvas.height = this.rows
    const g = canvas.getContext('2d', { willReadFrequently: true })!
    g.fillStyle = '#000'
    g.fillRect(0, 0, this.cols, this.rows)
    g.lineJoin = 'round'
    const size = Math.min(1, (def.scale.far[1] + def.scale.near[1]) / 2 / 1.45)
    g.lineWidth = (CLEARANCE * size * 2) / CELL
    const trace = (shape: readonly Pt[]) => {
      g.beginPath()
      shape.forEach(([x, y], i) => (i ? g.lineTo(x / CELL, y / TILT / CELL) : g.moveTo(x / CELL, y / TILT / CELL)))
      g.closePath()
    }
    g.fillStyle = '#fff'
    trace(def.floor)
    g.fill()
    g.strokeStyle = g.fillStyle = '#000'
    g.stroke()
    for (const shape of def.solids) {
      trace(shape)
      g.fill()
      g.stroke()
    }
    const pixels = g.getImageData(0, 0, this.cols, this.rows).data
    this.open = new Uint8Array(this.cols * this.rows)
    for (let i = 0; i < this.open.length; i++) this.open[i] = pixels[i * 4] > 127 ? 1 : 0
    this.keepReachable(def.spawn)
  }

  /** 시작 자리에서 걸어갈 수 없는 구석은 막힌 곳으로 본다 (가구 뒤에 갇히지 않게) */
  private keepReachable(from: Pt) {
    const seen = new Uint8Array(this.open.length)
    const start = this.index(this.nearestIn(from, this.open))
    const queue = [start]
    seen[start] = 1
    while (queue.length) {
      const i = queue.pop()!
      const x = i % this.cols
      for (const j of [x > 0 ? i - 1 : -1, x < this.cols - 1 ? i + 1 : -1, i - this.cols, i + this.cols]) {
        if (j < 0 || j >= seen.length || seen[j] || !this.open[j]) continue
        seen[j] = 1
        queue.push(j)
      }
    }
    this.open = seen
  }

  private index([x, y]: Pt) {
    return Math.floor(y / TILT / CELL) * this.cols + Math.floor(x / CELL)
  }

  private center(i: number): Pt {
    return [((i % this.cols) + 0.5) * CELL, (Math.floor(i / this.cols) + 0.5) * CELL * TILT]
  }

  free(p: Pt) {
    const x = Math.floor(p[0] / CELL)
    const y = Math.floor(p[1] / TILT / CELL)
    return x >= 0 && y >= 0 && x < this.cols && y < this.rows && this.open[y * this.cols + x] === 1
  }

  private nearestIn(p: Pt, open: Uint8Array): Pt {
    let best = -1
    let near = Infinity
    for (let i = 0; i < open.length; i++) {
      if (!open[i]) continue
      const d = groundDistance(p, this.center(i))
      if (d < near) [near, best] = [d, i]
    }
    return best < 0 ? p : this.center(best)
  }

  /** 갈 수 없는 곳을 가리키면 가장 가까운 갈 수 있는 곳 */
  nearest(p: Pt): Pt {
    return this.free(p) ? p : this.nearestIn(p, this.open)
  }

  /** 방향키 이동. 막히면 벽을 따라 미끄러진다. du, dv 는 바닥 길이다. */
  slide(from: Pt, du: number, dv: number): Pt {
    let at = from
    const far = Math.hypot(du, dv)
    const steps = Math.max(1, Math.ceil(far / (CELL * 0.45)))
    const heading = Math.atan2(dv, du)
    for (let i = 0; i < steps; i++) {
      for (const turn of [0, 0.45, -0.45, 0.9, -0.9, 1.3, -1.3]) {
        const go = (far / steps) * Math.max(0.25, Math.cos(turn))
        const next: Pt = [at[0] + Math.cos(heading + turn) * go, at[1] + Math.sin(heading + turn) * go * TILT]
        if (this.free(next)) {
          at = next
          break
        }
      }
    }
    return at
  }

  private sees(a: Pt, b: Pt) {
    const n = Math.ceil(groundDistance(a, b) / (CELL * 0.5))
    for (let i = 1; i < n; i++) if (!this.free([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return false
    return true
  }

  /** 가구를 피해 가는 길. 못 가면 빈 배열 */
  path(from: Pt, to: Pt): Pt[] {
    const start = this.index(this.nearest(from))
    const goalPoint = this.nearest(to)
    const goal = this.index(goalPoint)
    const cost = new Map<number, number>([[start, 0]])
    const came = new Map<number, number>()
    const heap: [number, number][] = [[0, start]]
    const push = (f: number, i: number) => {
      heap.push([f, i])
      let k = heap.length - 1
      while (k && heap[(k - 1) >> 1][0] > heap[k][0]) {
        const up = (k - 1) >> 1
        ;[heap[up], heap[k]] = [heap[k], heap[up]]
        k = up
      }
    }
    const pop = () => {
      const top = heap[0]
      const last = heap.pop()!
      if (heap.length) {
        heap[0] = last
        for (let k = 0; ;) {
          const l = k * 2 + 1
          const r = l + 1
          let m = k
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r
          if (m === k) break
          ;[heap[m], heap[k]] = [heap[k], heap[m]]
          k = m
        }
      }
      return top[1]
    }
    const guess = (i: number) =>
      Math.hypot((i % this.cols) - (goal % this.cols), Math.floor(i / this.cols) - Math.floor(goal / this.cols))
    while (heap.length) {
      const i = pop()
      if (i === goal) break
      const x = i % this.cols
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const j = i + dy * this.cols + dx
          if ((!dx && !dy) || x + dx < 0 || x + dx >= this.cols || !this.open[j]) continue
          if (dx && dy && (!this.open[i + dx] || !this.open[i + dy * this.cols])) continue
          const next = cost.get(i)! + Math.hypot(dx, dy)
          if (next >= (cost.get(j) ?? Infinity)) continue
          cost.set(j, next)
          came.set(j, i)
          push(next + guess(j), j)
        }
    }
    if (goal !== start && !came.has(goal)) return []
    const cells: Pt[] = [goalPoint]
    for (let i = goal; came.has(i); i = came.get(i)!) cells.push(this.center(i))
    cells.reverse()
    // 곧장 갈 수 있는 구간은 한 번에 잇는다
    const route: Pt[] = []
    let at = from
    for (let i = 0; i < cells.length;) {
      let j = cells.length - 1
      while (j > i && !this.sees(at, cells[j])) j--
      at = cells[j]
      route.push(at)
      i = j + 1
    }
    return route
  }
}
