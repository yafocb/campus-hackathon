import type { Work } from './progress'

/**
 * 작업을 대신하는 절차.
 * 담당자가 도움을 요청하고 → 도울 사람이 나서고 → 담당자가 수락하거나 거절한다.
 * 누구도 남에게 일을 떠넘기거나, 남의 일을 말없이 가져갈 수 없다.
 */
export interface Help {
  /** 어떤 도움이 필요한지. 안 적어도 된다 */
  note: string
  /** 돕겠다고 나선 사람 */
  offers: string[]
  /** 거절한 사람. 같은 요청에 다시 나설 수 없다 */
  declined: string[]
}

export const NOTE_MAX = 80

const asOwner = (w: Work, by: string) => {
  if (w.doer !== by) throw new Error('담당자만 할 수 있어요')
}

const opened = (w: Work): Help => {
  if (!w.help) throw new Error('도움을 요청한 작업이 아니에요')
  return w.help
}

export const ask = (w: Work, by: string, note = ''): Work => {
  asOwner(w, by)
  if (w.status !== 'todo') throw new Error('이미 결과물을 올린 작업이에요')
  return w.help ? w : { ...w, help: { note: note.trim().slice(0, NOTE_MAX), offers: [], declined: [] } }
}

/** 담당자가 요청을 거둔다 */
export const close = (w: Work, by: string): Work => {
  asOwner(w, by)
  return { ...w, help: undefined }
}

export const offer = (w: Work, by: string): Work => {
  const help = opened(w)
  if (w.doer === by) throw new Error('내 작업에는 나설 수 없어요')
  if (help.declined.includes(by)) throw new Error('이 요청에는 다시 나설 수 없어요')
  return help.offers.includes(by) ? w : { ...w, help: { ...help, offers: [...help.offers, by] } }
}

/** 나섰던 사람이 마음을 바꾼다 */
export const withdraw = (w: Work, by: string): Work => {
  const help = opened(w)
  return { ...w, help: { ...help, offers: help.offers.filter((id) => id !== by) } }
}

const chosen = (w: Work, by: string, helper: string): Help => {
  asOwner(w, by)
  const help = opened(w)
  if (!help.offers.includes(helper)) throw new Error('돕겠다고 나선 사람이 아니에요')
  return help
}

/** 도울 사람이 새 담당자가 된다. 올려 둔 결과물과 받은 의견은 함께 넘어간다 */
export const accept = (w: Work, by: string, helper: string): Work => {
  chosen(w, by, helper)
  return { ...w, doer: helper, help: undefined, extended: undefined }
}

/** 거절해도 요청은 열려 있어서 다른 사람이 나설 수 있다 */
export const decline = (w: Work, by: string, helper: string): Work => {
  const help = chosen(w, by, helper)
  return {
    ...w,
    help: { ...help, offers: help.offers.filter((id) => id !== helper), declined: [...help.declined, helper] },
  }
}

/* ---------------- 맡은 사람이 없는 작업 ---------------- */

/** 담당을 푼다. 팀이 넘기기로 정한 작업에만 쓴다 (vote.ts) */
export const release = (w: Work): Work => ({ ...w, doer: '', left: w.doer, help: undefined, extended: undefined })

/** 팀이 넘기기로 한 사람은 바로 다시 맡지 못한다. 맡았다 늦기를 되풀이하며 시간을 벌 수 없게 */
export const canTake = (w: Work, by: string): boolean => !w.doer && w.left !== by

/** 맡을 사람을 찾는 작업에 스스로 나선다 */
export const take = (w: Work, by: string): Work => {
  if (w.doer) throw new Error('이미 맡은 사람이 있어요')
  if (!canTake(w, by)) throw new Error('팀이 다른 사람에게 넘기기로 한 작업이에요')
  return { ...w, doer: by, left: undefined }
}
