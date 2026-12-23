export const HELP_NOTE_MAX = 80

export const assertDoer = (n, e) => {
  if (n.doer !== e) throw new Error('담당자만 할 수 있어요')
}

export const helpOf = (n) => {
  if (!n.help) throw new Error('도움을 요청한 작업이 아니에요')
  return n.help
}

export const askHelp = (n, e, t = '') => {
  assertDoer(n, e)
  if (n.status !== 'todo') throw new Error('이미 결과물을 올린 작업이에요')
  return n.help ? n : { ...n, help: { note: t.trim().slice(0, HELP_NOTE_MAX), offers: [], declined: [] } }
}

export const closeHelp = (n, e) => {
  assertDoer(n, e)
  return { ...n, help: undefined }
}

export const offerHelp = (n, e) => {
  const t = helpOf(n)
  if (n.doer === e) throw new Error('내 작업에는 나설 수 없어요')
  if (t.declined.includes(e)) throw new Error('이 요청에는 다시 나설 수 없어요')
  return t.offers.includes(e) ? n : { ...n, help: { ...t, offers: [...t.offers, e] } }
}

export const withdrawOffer = (n, e) => {
  const t = helpOf(n)
  return { ...n, help: { ...t, offers: t.offers.filter((i) => i !== e) } }
}

export const assertOffer = (n, e, t) => {
  assertDoer(n, e)
  const i = helpOf(n)
  if (!i.offers.includes(t)) throw new Error('돕겠다고 나선 사람이 아니에요')
  return i
}

export const acceptOffer = (n, e, t) => {
  assertOffer(n, e, t)
  return { ...n, doer: t, help: undefined }
}

export const declineOffer = (n, e, t) => {
  const i = assertOffer(n, e, t)
  return { ...n, help: { ...i, offers: i.offers.filter((s) => s !== t), declined: [...i.declined, t] } }
}
