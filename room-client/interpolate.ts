/**
 * 초당 4번 오는 위치를 부드럽게 잇는 계산. 화면 그리는 코드와 떼어 놓은 순수 함수다.
 *
 * 서버는 위치를 ~120ms마다 묶어 보내므로 샘플이 드문드문 온다. 그대로 그리면 뚝뚝 끊긴다.
 * 들어온 샘플을 조금(RENDER_DELAY_MS) 늦게 재생하면서 두 샘플 사이를 선형으로 이으면 매끄럽다.
 * 아주 먼 거리를 한 번에 옮기면(순간이동) 잇지 않고 바로 옮긴다.
 *
 * 쓰는 쪽:
 *   const it = new Interpolator()
 *   it.push(x, y, nowMs)          // 서버에서 위치를 받을 때마다
 *   const p = it.sample(nowMs)    // 매 프레임 그릴 때
 */

export interface Sample {
  x: number
  y: number
  /** 받은 시각(ms) */
  t: number
}

export interface InterpOptions {
  /** 몇 ms 늦게 재생할지. 서버 묶음 간격보다 조금 길게 잡아 틈을 메운다 */
  renderDelayMs?: number
  /** 이 거리를 한 번에 넘으면 잇지 않고 순간이동으로 본다 */
  teleportDist?: number
  /** 기억하는 샘플 수 (오래된 것은 버린다) */
  keep?: number
}

export class Interpolator {
  private buf: Sample[] = []
  private readonly delay: number
  private readonly teleport: number
  private readonly keep: number
  /** 마지막으로 돌려준 위치 (샘플이 하나뿐이거나 비었을 때 쓴다) */
  private last: { x: number; y: number } | null = null

  constructor(opts: InterpOptions = {}) {
    this.delay = opts.renderDelayMs ?? 150
    this.teleport = opts.teleportDist ?? 400
    this.keep = opts.keep ?? 10
  }

  /** 새 위치 샘플을 넣는다. 아주 먼 거리면 버퍼를 비워 바로 옮기게 한다 */
  push(x: number, y: number, t: number): void {
    const prev = this.buf[this.buf.length - 1]
    if (prev && dist(prev.x, prev.y, x, y) > this.teleport) {
      // 순간이동: 과거 샘플을 버리고 이 위치부터 다시 시작
      this.buf = []
      this.last = { x, y }
    }
    // 시간이 거꾸로 온 샘플은 버린다
    if (prev && t < prev.t) t = prev.t
    this.buf.push({ x, y, t })
    while (this.buf.length > this.keep) this.buf.shift()
  }

  /** now 시점에 그릴 위치. 샘플이 없으면 마지막 위치, 그것도 없으면 null */
  sample(now: number): { x: number; y: number } | null {
    const target = now - this.delay
    const b = this.buf
    if (b.length === 0) return this.last
    if (b.length === 1) {
      this.last = { x: b[0].x, y: b[0].y }
      return this.last
    }
    // target을 사이에 두는 두 샘플을 찾는다
    if (target <= b[0].t) {
      this.last = { x: b[0].x, y: b[0].y }
      return this.last
    }
    const lastSample = b[b.length - 1]
    if (target >= lastSample.t) {
      // 새 샘플이 늦으면 마지막 위치에서 멈춰 기다린다 (앞질러 가지 않는다)
      this.last = { x: lastSample.x, y: lastSample.y }
      return this.last
    }
    for (let i = 0; i < b.length - 1; i++) {
      const a = b[i]
      const c = b[i + 1]
      if (target >= a.t && target <= c.t) {
        const span = c.t - a.t
        const r = span <= 0 ? 1 : (target - a.t) / span
        const p = { x: a.x + (c.x - a.x) * r, y: a.y + (c.y - a.y) * r }
        this.last = p
        return p
      }
    }
    this.last = { x: lastSample.x, y: lastSample.y }
    return this.last
  }

  /** 지금 알고 있는 마지막 목표 위치 (보간 없이) */
  latest(): { x: number; y: number } | null {
    const l = this.buf[this.buf.length - 1]
    return l ? { x: l.x, y: l.y } : this.last
  }

  reset(): void {
    this.buf = []
    this.last = null
  }
}

export const dist = (ax: number, ay: number, bx: number, by: number): number =>
  Math.hypot(ax - bx, ay - by)
