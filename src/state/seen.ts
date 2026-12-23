/**
 * 알림을 어디까지 봤는지. 사람마다 다르고 이 기기에서만 쓰는 것이라, 팀이 함께 보는 저장(save.ts)과 나눠 둔다.
 * 지금 목록에 있는 것만 적어서 쌓이지 않는다.
 */
const KEY = 'teamquest:notice'

interface Memo {
  /** 사람 id → 종을 열어 본 알림 */
  seen: Record<string, string[]>
  /** 사람 id → 브라우저 알림으로 이미 띄운 알림 */
  told: Record<string, string[]>
  /** 창을 열어 둔 동안 알려 주기를 켰는지 */
  on: boolean
}

/** 저장이 막힌 브라우저에서는 창을 닫을 때까지만 남는다 */
let held: Memo = { seen: {}, told: {}, on: false }

const read = (): Memo => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Memo | null) ?? held
  } catch {
    return held
  }
}

const write = (change: Partial<Memo>) => {
  held = { ...read(), ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(held))
  } catch {
    // held에는 남아 있다
  }
}

export const seenBy = (id: string): string[] => read().seen[id] ?? []
export const markSeen = (id: string, keys: string[]) => write({ seen: { ...read().seen, [id]: keys } })

export const toldTo = (id: string): string[] => read().told[id] ?? []
export const markTold = (id: string, keys: string[]) => write({ told: { ...read().told, [id]: keys } })

export const alertsWanted = (): boolean => read().on
export const wantAlerts = (on: boolean) => write({ on })
