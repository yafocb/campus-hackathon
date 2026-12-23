/**
 * 동적 재분배 제안.
 *
 * 남은 작업이 아니라 끝낸 일까지 합친 부담 점수로 비교한다.
 * 남은 작업으로 비교하면 일찍 끝낸 사람이 남의 일을 받게 되어, 끝내고도 숨기는 편이 이득이 된다.
 */
export interface Rebalance {
  fromId: string
  toId: string
  taskId: string
  taskTitle: string
  reason: string
}

interface Load {
  taskId: string
  title: string
  ownerId: string
  points: number
  done: boolean
}

/** 이만큼 벌어지면 제안한다 */
const LIMIT = 4

export const suggestRebalance = (members: { id: string; name: string }[], tasks: Load[]): Rebalance | null => {
  const loads = members
    .map((m) => ({ ...m, points: tasks.filter((t) => t.ownerId === m.id).reduce((a, t) => a + t.points, 0) }))
    .sort((a, b) => b.points - a.points)
  if (loads.length < 2) return null
  const heavy = loads[0]
  const light = loads[loads.length - 1]
  const gap = heavy.points - light.points
  if (gap < LIMIT) return null

  // 옮겼을 때 두 사람이 가장 비슷해지는 작업
  const movable = tasks
    .filter((t) => t.ownerId === heavy.id && !t.done && t.points < gap)
    .sort((a, b) => Math.abs(gap - 2 * a.points) - Math.abs(gap - 2 * b.points))[0]
  if (!movable) return null

  const show = (v: number) => Math.round(v * 10) / 10
  return {
    fromId: heavy.id,
    toId: light.id,
    taskId: movable.taskId,
    taskTitle: movable.title,
    reason: `끝낸 일까지 합쳐 ${heavy.name}님은 ${show(heavy.points)}점, ${light.name}님은 ${show(light.points)}점을 맡고 있어요. 한 건 옮기면 비슷해져요`,
  }
}
