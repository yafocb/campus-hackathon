import { fitOf, TOLERANCE } from './fair'
import type { Work } from './progress'
import type { Person, PlanTask } from './types'

/**
 * 팀원이 바뀌었을 때 남은 일을 다시 나눈다.
 *
 *  - 나갈 때: 나간 사람이 끝내지 못한 작업만 옮긴다. 가장 적게 맡은 사람부터, 같으면 더 잘 맞는 사람부터 받는다
 *  - 들어올 때: 아무도 시작하지 않은 작업만 옮긴다. 몫보다 많이 맡은 사람에게서, 되도록 적은 개수만 가져온다
 *
 * 남은 일이 아니라 끝낸 일까지 합친 점수로 견준다. 남은 일로만 견주면 일찍 끝낸 사람이 남의 일까지 받는다.
 * fair.ts처럼 계산으로만 정해서, 같은 상황이면 미리 본 것과 실제로 바뀐 것이 같다.
 */
export interface Holder extends Pick<Person, 'id' | 'skill' | 'taste'> {
  /** 끝낸 것과 들고 있는 것을 합친 부담 점수 */
  load: number
  /** 몫의 비율. 몫을 감면받았거나 늦게 들어온 사람은 작다 */
  weight: number
}

export interface ReshareInput {
  /** 바뀐 뒤의 팀원 */
  people: Holder[]
  /** 아직 끝나지 않았고 담당자가 있는 작업 */
  tasks: PlanTask[]
  points: Record<string, number>
  /** 작업 id → 지금 담당자 id */
  owner: Record<string, string>
  /** 맡길 수 없는 조합 (거부권, 이의 제기) */
  blocked?: { personId: string; taskId: string }[]
}

export interface Reshared {
  /** 옮기는 작업 id → 새 담당자 id */
  owner: Record<string, string>
  /** 팀원 id → 새 몫 */
  share: Record<string, number>
}

const EPS = 1e-9
/** 작업이 아주 많아도 화면이 멈추지 않게, 이만큼 살펴본 뒤에는 그때까지 가장 나은 것을 쓴다 */
const NODE_LIMIT = 100_000

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

/** 뒤에서부터 더한 값. k번째부터 끝까지의 합 */
const tails = (xs: number[]): number[] => [...xs, 0].map((_, k) => sum(xs.slice(k)))

/** total을 몫의 비율대로 나눈다 */
export const splitBy = (people: { id: string; weight: number }[], total: number): Record<string, number> => {
  const all = sum(people.map((p) => p.weight))
  return Object.fromEntries(people.map((p) => [p.id, all > 0 ? (total * p.weight) / all : total / people.length]))
}

/** 다음 작업이 기다리는 일은 할 줄 아는 사람을 먼저 본다. fair.ts와 같은 기준이다 */
const fitIn = (tasks: PlanTask[]) => {
  const waited = new Set(tasks.flatMap((t) => t.after))
  return (p: Holder, t: PlanTask) => fitOf(p, t, waited.has(t.id))
}

const refusal = (blocked: ReshareInput['blocked'] = []) => {
  const no = new Set(blocked.map((b) => `${b.personId}|${b.taskId}`))
  return (p: Holder, t: PlanTask) => no.has(`${p.id}|${t.id}`)
}

/**
 * 고르지 않은 정도: 저마다 몫에서 벗어난 만큼(off)을 제곱해 더한 값.
 * 아직 나누지 않은 점수(rest)는 적게 맡은 사람부터 물 붓듯 채운다고 본다. 실제로 나눈 결과는 이보다 고를 수 없다.
 */
const uneven = (off: number[], rest: number): number => {
  const up = [...off].sort((a, b) => a - b)
  let n = 1
  for (; n < up.length; n++) {
    const need = (up[n] - up[n - 1]) * n
    if (need >= rest) break
    rest -= need
  }
  const level = up[n - 1] + rest / n
  return sum(up.map((v) => Math.max(v, level) ** 2))
}

/** 나갈 때. people에는 나간 사람(leaver)이 없어야 한다 */
export const shareOut = ({ people, tasks, points, owner, blocked }: ReshareInput, leaver: string): Reshared => {
  // 큰 작업부터 놓아야 고르게 맞추기 쉽다
  const moving = tasks.filter((t) => owner[t.id] === leaver).sort((a, b) => points[b.id] - points[a.id])
  const point = moving.map((t) => points[t.id])
  const share = splitBy(people, sum(people.map((p) => p.load)) + sum(point))
  const fitness = fitIn(tasks)
  const refused = refusal(blocked)
  const everyone = people.map((_, i) => i)
  const fit = moving.map((t) => people.map((p) => fitness(p, t)))
  // 모두가 못 한다고 한 일도 누군가는 해야 한다. fair.ts처럼 거부를 푼다
  const can = moving.map((t) => {
    const free = everyone.filter((i) => !refused(people[i], t))
    return free.length ? free : everyone
  })
  const restPoint = tails(point)
  const restFit = tails(can.map((ids, k) => Math.max(...ids.map((i) => fit[k][i]))))

  const off = people.map((p) => p.load - share[p.id])
  const now: number[] = []
  let best: number[] = []
  let [low, high] = [Infinity, -Infinity]
  let nodes = 0
  /** 고른 것이 먼저, 똑같이 고르면 더 잘 맞는 쪽. 처음 끝까지 가 본 길이 "가장 적게 맡은 사람부터"다 */
  const visit = (k: number, fitSum: number) => {
    if (++nodes > NODE_LIMIT && best.length) return
    const least = uneven(off, restPoint[k])
    if (least > low + EPS || (least > low - EPS && fitSum + restFit[k] <= high + EPS)) return
    if (k === moving.length) {
      best = now.slice()
      low = least
      high = fitSum
      return
    }
    for (const i of [...can[k]].sort((a, b) => off[a] - off[b] || fit[k][b] - fit[k][a])) {
      const was = off[i]
      off[i] += point[k]
      now[k] = i
      visit(k + 1, fitSum + fit[k][i])
      off[i] = was
    }
  }
  visit(0, 0)
  return { share, owner: Object.fromEntries(moving.map((t, k) => [t.id, people[best[k]].id])) }
}

/**
 * 들어올 때. people에 새로 온 사람(newcomer)도 넣는다. loose는 옮겨도 되는 작업 id.
 * 새로 온 사람은 이미 끝난 일은 빼고 남은 일의 1인분을 맡고, 나머지 사람의 몫은 그만큼 줄어든다.
 * 새로 온 사람이 제 몫에 가깝고 내준 사람도 새 몫에서 크게 모자라지 않는 묶음 가운데, 개수가 가장 적은 것을 고른다.
 */
export const shareIn = ({ people, tasks, points, owner, blocked }: ReshareInput, newcomer: string, loose: string[]): Reshared => {
  const to = people.find((p) => p.id === newcomer)!
  const others = people.filter((p) => p !== to)
  const want = (sum(tasks.map((t) => points[t.id])) * to.weight) / sum(people.map((p) => p.weight))
  const share = { ...splitBy(others, sum(others.map((p) => p.load)) - want), [to.id]: to.load + want }
  const fitness = fitIn(tasks)
  const refused = refusal(blocked)
  const give = tasks
    .filter((t) => loose.includes(t.id) && others.some((p) => p.id === owner[t.id]) && !refused(to, t))
    .sort((a, b) => points[b.id] - points[a.id])
  const rest = tails(give.map((t) => points[t.id]))
  const off = Object.fromEntries(others.map((p) => [p.id, p.load - share[p.id]]))

  /** 이 차이까지 괜찮다고 할 때 가장 나은 묶음. 없으면 null */
  const search = (tol: number): PlanTask[] | null => {
    let best: PlanTask[] | null = null
    let [low, high] = [Infinity, -Infinity]
    let nodes = 0
    const visit = (from: number, picked: PlanTask[], got: number, fitSum: number) => {
      if (picked.length && got >= want - tol - EPS) {
        const bad = sum([...Object.values(off), got - want].map((v) => v ** 2))
        const fewer = !best || picked.length < best.length
        if (fewer || bad < low - EPS || (bad < low + EPS && fitSum > high + EPS)) [best, low, high] = [picked, bad, fitSum]
      }
      for (let k = from; k < give.length; k++) {
        // 더 많이 옮겨야 하거나, 남은 것을 다 더해도 모자라면 그만 본다
        if ((best && picked.length >= best.length) || got + rest[k] < want - tol - EPS || ++nodes > NODE_LIMIT) return
        const t = give[k]
        const p = points[t.id]
        const was = off[owner[t.id]]
        if (got + p > want + tol + EPS || was - p < -tol - EPS) continue
        off[owner[t.id]] = was - p
        visit(k + 1, [...picked, t], got + p, fitSum + fitness(to, t))
        off[owner[t.id]] = was
      }
    }
    visit(0, [], 0, 0)
    return best
  }

  for (const tol of TOLERANCE) {
    const found = search(tol)
    if (found) return { share, owner: Object.fromEntries(found.map((t) => [t.id, to.id])) }
    // 몫이 이 차이보다도 작으면, 억지로 옮기지 않는 편이 더 고르다
    if (want <= tol) break
  }
  return { share, owner: {} }
}

/**
 * 담당자를 바꾼다. 올려 둔 결과물과 받은 의견은 함께 넘어간다.
 * 확인을 기다리던 결과물은 이어받은 사람이 살펴보고 다시 올린다. 남이 한 일의 점수를 가만히 받지 않게 하려는 것이다.
 */
export const passTo = (w: Work, to: string): Work => ({ ...w, status: 'todo', doer: to, help: undefined, extended: undefined, left: undefined })

/** 나간 사람이 돕겠다고 나섰던 것을 거둔다. 그대로 두면 담당자가 없는 사람을 고르게 된다 */
export const dropOffer = (w: Work, id: string): Work =>
  w.help?.offers.includes(id) ? { ...w, help: { ...w.help, offers: w.help.offers.filter((x) => x !== id) } } : w
