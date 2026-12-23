/** 내 방의 칸 배치. 물건은 하나씩만 있고, 한 칸에 하나만 놓인다. */
export interface Placed {
  /** 가구 id 또는 trophy:<트로피 id> */
  id: string
  x: number
  z: number
  /** 0~3, 90도씩 */
  turn: number
}

export interface Size {
  w: number
  d: number
}

export const roomSize = (big: boolean): Size => (big ? { w: 8, d: 6 } : { w: 6, d: 4 })

export const itemAt = (room: Placed[], x: number, z: number) => room.find((p) => p.x === x && p.z === z)

/** 놓는다. 이미 놓인 물건이면 그 자리로 옮긴다 */
export const putItem = (room: Placed[], id: string, x: number, z: number, size: Size): Placed[] => {
  if (x < 0 || z < 0 || x >= size.w || z >= size.d) throw new Error('방 밖에는 놓을 수 없어요')
  const there = itemAt(room, x, z)
  if (there && there.id !== id) throw new Error('다른 물건이 있는 칸이에요')
  const turn = room.find((p) => p.id === id)?.turn ?? 0
  return [...room.filter((p) => p.id !== id), { id, x, z, turn }]
}

export const turnItem = (room: Placed[], id: string): Placed[] =>
  room.map((p) => (p.id === id ? { ...p, turn: (p.turn + 1) % 4 } : p))

export const takeItem = (room: Placed[], id: string): Placed[] => room.filter((p) => p.id !== id)
