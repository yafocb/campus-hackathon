/*
 * 팀원에게 책상을 나눠 주는 순수 계산. 어느 기기에서나 같은 사람이 같은 책상을 쓰도록,
 * 팀 순서(quest().team)대로 빈 책상을 정해 준다. 3D도 앱 상태도 쓰지 않아 따로 시험할 수 있다.
 *
 * - 같은 순서·같은 책상이면 어느 기기에서나 같은 배정이 나온다(책상이 역할 순서로 고정이라).
 * - 역할이 맞는 빈 책상을 먼저 주고, 없으면 남은 첫 책상을 준다.
 * - 함께 쓰는 프로젝트에서는 나까지 넣어 배정한다(내 책상도 고정). 혼자 쓰는 프로젝트에서는 나를 뺀다.
 */

/** 역할이 있는 책상. 실제 Desk(THREE 좌표 포함)도 이 모양을 만족한다 */
export interface Seatable {
  role: string
}

/**
 * order 순서대로 책상을 나눠 준다. roleOf는 그 사람의 역할(없으면 undefined).
 * 돌려주는 값: 사람 id → 책상. 책상보다 사람이 많으면 뒤쪽 사람은 자리가 없을 수 있다(없으면 빠진다).
 */
export const assignSeats = <D extends Seatable>(
  order: readonly string[],
  roleOf: (id: string) => string | undefined,
  desks: readonly D[],
): Map<string, D> => {
  const seats = new Map<string, D>()
  const used = new Set<D>()
  for (const id of order) {
    const role = roleOf(id)
    const free = desks.filter((d) => !used.has(d))
    const desk = free.find((d) => d.role === role) ?? free[0]
    if (desk) {
      seats.set(id, desk)
      used.add(desk)
    }
  }
  return seats
}
