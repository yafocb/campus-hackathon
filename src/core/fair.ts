import type { Person, PlanTask } from './types'

/**
 * 공정 배정.
 *
 *  - 부담 점수 = 표준 시간 × 가산점 배율
 *  - 1인 몫은 모두 똑같다. 적어 낸 가용 시간이나 역량으로 줄어들지 않는다
 *  - 모두가 자기 몫에서 1점 안에 드는 배정 중, 팀에 가장 잘 맞는 것을 고른다
 *
 * 언어모델이 아니라 계산으로 정하므로 같은 입력이면 항상 같은 결과가 나오고,
 * 이유도 계산에 쓴 값에서 그대로 가져온다.
 */
export const TOLERANCE = [1, 1.5, 2, 3, 4, 6, 8, 12]
const NODE_LIMIT = 2_000_000
const EPS = 1e-9

export interface AssignInput {
  people: Person[]
  tasks: PlanTask[]
  /** 작업별 가산점 배율. 없으면 1 */
  mult?: Record<string, number>
  /** 게임에서 이미 정해진 담당 */
  fixed?: Record<string, { personId: string; by: 'hand' | 'draw' }>
  /** 맡길 수 없는 조합 (거부권, 이의 제기) */
  blocked?: { personId: string; taskId: string }[]
  /** 'hours'는 "적어 낸 시간에 비례해 나누면"을 보여 주는 비교용이다 */
  shareBy?: 'equal' | 'hours'
}

/** 답한 점수(own)는 남이 보면 다음부터 솔직하게 적지 못한다. 본인에게만 보여 준다 */
export interface Reason {
  text: string
  own?: string
}

export interface AssignResult {
  /** 작업 id → 담당자 id */
  owner: Record<string, string>
  /** 작업 id → 부담 점수 */
  points: Record<string, number>
  /** 작업 id → 배정 이유 */
  reasons: Record<string, Reason>
  /** 팀원 id → 몫 · 맡은 점수 · 실제 시간 */
  share: Record<string, number>
  load: Record<string, number>
  hours: Record<string, number>
  /** 몫에서 가장 많이 벗어난 사람의 차이 */
  gap: number
  /** 너무 커서 몫을 고르게 나누지 못하게 하는 작업. 둘로 나누면 풀린다 */
  tooBig?: string
  warnings: string[]
}

export const round1 = (v: number) => Math.round(v * 10) / 10

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

const sharesOf = (people: Person[], total: number, by: 'equal' | 'hours'): number[] => {
  const weight = people.map((p) =>
    by === 'hours' ? Math.max(0, p.hours) : 1 - (p.easing ?? 0) / 100,
  )
  const all = sum(weight)
  return weight.map((w) => (all > 0 ? (total * w) / all : total / people.length))
}

/** 다음 작업이 기다리는 일은 할 줄 아는 사람을, 나머지는 하고 싶은 사람을 먼저 본다 */
export const fitOf = (p: Pick<Person, 'skill' | 'taste'>, t: PlanTask, waited: boolean) =>
  waited ? p.skill[t.role] * 0.8 + p.taste[t.role] * 0.2 : p.skill[t.role] * 0.3 + p.taste[t.role] * 0.7

export const assignFairly = (input: AssignInput): AssignResult => {
  const { people, tasks, mult = {}, fixed = {}, blocked = [], shareBy = 'equal' } = input
  if (!people.length) throw new Error('팀원이 없어요')

  const N = people.length
  const everyone = people.map((_, i) => i)
  const warnings: string[] = []
  const point = tasks.map((t) => t.hours * (mult[t.id] ?? 1))
  const share = sharesOf(people, sum(point), shareBy)
  const waited = new Set(tasks.flatMap((t) => t.after))
  const fit = people.map((p) => tasks.map((t) => fitOf(p, t, waited.has(t.id))))

  const no = new Set(blocked.map((b) => `${b.personId}|${b.taskId}`))
  const can = people.map((p) => tasks.map((t) => !no.has(`${p.id}|${t.id}`)))
  const pick = tasks.map((t) => {
    const f = fixed[t.id]
    return f ? people.findIndex((p) => p.id === f.personId) : -1
  })
  tasks.forEach((t, k) => {
    if (pick[k] >= 0 || everyone.some((i) => can[i][k])) return
    everyone.forEach((i) => (can[i][k] = true))
    warnings.push(`'${t.title}' 작업은 모두가 못 한다고 해서, 거부를 풀고 배정했어요.`)
  })

  const base = everyone.map((i) => sum(point.filter((_, k) => pick[k] === i)))
  // 큰 작업부터 놓아야 안 되는 조합을 빨리 버린다
  const free = tasks.map((_, k) => k).filter((k) => pick[k] < 0).sort((a, b) => point[b] - point[a] || a - b)
  const order = free.map((k) => everyone.filter((i) => can[i][k]).sort((a, b) => fit[b][k] - fit[a][k] || a - b))
  const restPoint = [...free, 0].map((_, s) => sum(free.slice(s).map((k) => point[k])))
  const restFit = [...free, 0].map((_, s) => sum(free.slice(s).map((k, j) => fit[order[s + j][0]][k])))

  const loadsOf = (p: number[]) => everyone.map((i) => sum(point.filter((_, k) => p[k] === i)))
  const gapOf = (p: number[]) => Math.max(...loadsOf(p).map((l, i) => Math.abs(l - share[i])))
  const fitSum = (p: number[]) => sum(free.map((k) => fit[p[k]][k]))

  /** 모두가 몫 ± tol 안에 드는 배정 중 적합도 합이 가장 큰 것. seed보다 나은 것이 없으면 seed */
  const search = (tol: number, seed: number[]): number[] | null => {
    let best = gapOf(seed) <= tol + EPS ? seed : null
    let bestFit = best ? fitSum(best) : -Infinity
    if (base.some((b, i) => b > share[i] + tol + EPS)) return best
    const load = base.slice()
    const now = pick.slice()
    let nodes = 0
    const visit = (s: number, total: number) => {
      if (++nodes > NODE_LIMIT || total + restFit[s] <= bestFit + EPS) return
      let short = 0
      for (let i = 0; i < N; i++) short += Math.max(0, share[i] - tol - load[i])
      if (short > restPoint[s] + EPS) return
      if (s === free.length) {
        best = now.slice()
        bestFit = total
        return
      }
      const k = free[s]
      for (const i of order[s]) {
        if (load[i] + point[k] > share[i] + tol + EPS) continue
        load[i] += point[k]
        now[k] = i
        visit(s + 1, total + fit[i][k])
        load[i] -= point[k]
        now[k] = -1
      }
    }
    visit(0, 0)
    return best
  }

  /** 항상 답이 있는 기준선: 큰 작업부터 몫이 가장 많이 남은 사람에게 */
  const simple = (): number[] => {
    const load = base.slice()
    const out = pick.slice()
    for (const [s, k] of free.entries()) {
      const i = order[s].reduce((a, b) => (share[b] - load[b] > share[a] - load[a] + EPS ? b : a))
      out[k] = i
      load[i] += point[k]
    }
    return out
  }

  /** 작업 하나를 옮기거나 두 개를 맞바꾸며 다듬는다. 몫을 맞추는 것이 먼저, 적합도가 그다음 */
  const polish = (from: number[], tol: number): number[] => {
    const p = from.slice()
    const load = loadsOf(p)
    const off = (i: number, v: number) => Math.max(0, Math.abs(v - share[i]) - tol) * 100
    /** a가 d점을 b에게 넘길 때 몫이 얼마나 맞춰지는지 */
    const balance = (a: number, b: number, d: number) =>
      off(a, load[a]) + off(b, load[b]) - off(a, load[a] - d) - off(b, load[b] + d)
    for (let round = 0; round < 300; round++) {
      let gain = EPS
      let move: { k: number; to: number; j?: number } | null = null
      for (const [s, k] of free.entries()) {
        const a = p[k]
        for (const b of order[s]) {
          if (b === a) continue
          const g = balance(a, b, point[k]) + fit[b][k] - fit[a][k]
          if (g > gain) [gain, move] = [g, { k, to: b }]
        }
        for (const j of free.slice(s + 1)) {
          const b = p[j]
          if (b === a || !can[b][k] || !can[a][j]) continue
          const g = balance(a, b, point[k] - point[j]) + fit[b][k] + fit[a][j] - fit[a][k] - fit[b][j]
          if (g > gain) [gain, move] = [g, { k, to: b, j }]
        }
      }
      if (!move) break
      const a = p[move.k]
      const d = point[move.k] - (move.j === undefined ? 0 : point[move.j])
      p[move.k] = move.to
      if (move.j !== undefined) p[move.j] = a
      load[a] -= d
      load[move.to] += d
    }
    return p
  }

  const start = simple()
  const limit = Math.max(1, gapOf(start))
  let chosen = start
  for (const tol of [...TOLERANCE.filter((t) => t < limit), limit]) {
    const found = search(tol, polish(start, tol))
    if (found) {
      chosen = found
      break
    }
  }

  const load = loadsOf(chosen)
  const gap = gapOf(chosen)
  const tooBig = gap > 1 + EPS && tasks.length ? tasks[point.indexOf(Math.max(...point))].id : undefined

  const reasonOf = (k: number): Reason => {
    const i = chosen[k]
    const t = tasks[k]
    const f = fixed[t.id]
    const times = `가산점 ${(mult[t.id] ?? 1).toFixed(1)}배`
    if (f && pick[k] >= 0) return { text: f.by === 'hand' ? `${times}에 손들어 맡았어요` : `손든 사람이 없어 추첨으로 정했어요 (${times})` }

    const top = everyone.filter((x) => can[x][k]).reduce((a, b) => (fit[b][k] > fit[a][k] + EPS ? b : a))
    const own = `내 답: 할 줄 앎 ${people[i].skill[t.role]}/5, 하고 싶음 ${people[i].taste[t.role]}/5`
    if (fit[i][k] >= fit[top][k] - EPS) {
      const refused = everyone.some((x) => !can[x][k] && fit[x][k] > fit[i][k] + EPS)
      const text = refused
        ? '더 잘 맞는 팀원이 못 한다고 해서, 나머지 팀원 중에서 골랐어요'
        : waited.has(t.id)
          ? '다음 작업이 기다리는 일이라 할 줄 아는 정도를 먼저 봤고, 가장 잘 맞았어요'
          : '하고 싶은 정도를 먼저 봤고, 가장 잘 맞았어요'
      return { text, own }
    }
    const over = load[top] + point[k]
    return {
      text: over > share[top] + Math.max(1, gap) + EPS
        ? `더 잘 맞는 팀원이 이 일까지 맡으면 ${round1(over)}점으로 몫을 넘어요. 부담을 맞추려고 배정했어요`
        : '다른 작업까지 합쳐 볼 때 팀 전체가 가장 잘 맞는 조합이에요',
      own,
    }
  }

  const byPerson = (values: number[]) => Object.fromEntries(people.map((p, i) => [p.id, values[i]]))
  const byTask = <T>(value: (k: number) => T) => Object.fromEntries(tasks.map((t, k) => [t.id, value(k)]))
  return {
    owner: byTask((k) => people[chosen[k]].id),
    points: byTask((k) => point[k]),
    reasons: byTask(reasonOf),
    share: byPerson(share),
    load: byPerson(load),
    hours: byPerson(everyone.map((i) => sum(tasks.map((t, k) => (chosen[k] === i ? t.hours : 0))))),
    gap,
    tooBig,
    warnings,
  }
}

/** 적어 낸 가용 시간은 여기서만 쓴다: 마감까지 시간이 모자라는지 확인 */
export const timeCheck = (weekly: number, needed: number, daysLeft: number) => {
  const available = (weekly * Math.max(0, daysLeft)) / 7
  return { available, short: Math.max(0, needed - available) }
}
