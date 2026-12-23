export const newWorks = (n, e) => Object.fromEntries(n.map((t) => [t.id, { status: 'todo', doer: e.owner[t.id] }]))

export const reviewersOf = (n, e, t, i) => {
  const s = t[n.id].doer
  const r = e.filter((o) => o.after.includes(n.id)).map((o) => t[o.id].doer)
  const a = [...new Set(r)].filter((o) => o !== s)
  return a.length ? a : i.map((o) => o.id).filter((o) => o !== s)
}

export const submitWork = (n, e, t) => {
  if (e !== n.doer) throw new Error('담당자만 결과물을 올릴 수 있어요')
  if (n.status === 'done') throw new Error('이미 확인이 끝난 작업이에요')
  return { status: 'submitted', doer: n.doer, file: t }
}

export const confirmWork = (n, e, t) => {
  if (n.status !== 'submitted') throw new Error('올라온 결과물이 없어요')
  if (e === n.doer) throw new Error('자기가 올린 결과물은 스스로 확인할 수 없어요')
  if (!t.includes(e)) throw new Error('이 작업을 이어받는 사람이 확인해야 해요')
  return { ...n, status: 'done' }
}

export const sendBackWork = (n, e, t, i) => {
  if (n.status !== 'submitted' || !t.includes(e)) throw new Error('지금은 다시 부탁할 수 없어요')
  if (!i.trim()) throw new Error('무엇을 고쳐야 하는지 적어 주세요')
  return { ...n, status: 'todo', note: i.trim() }
}

export const doneRatio = (n, e) => {
  const t = n.reduce((i, s) => i + s.hours, 0)
  return t ? n.filter((i) => e[i.id].status === 'done').reduce((i, s) => i + s.hours, 0) / t : 0
}

export const statusLine = (n, e, t) => {
  const i = e.filter((o) => t[o.id].doer === n)
  if (!i.length) return '맡은 작업 없음'
  const s = i.find((o) => t[o.id].help)
  if (s) return `🙋 도움이 필요해요 · ${s.title}`
  const r =
    i.find((o) => t[o.id].status === 'todo' && o.after.every((f) => t[f].status === 'done')) ??
    i.find((o) => t[o.id].status === 'todo')
  if (!r) return i.every((o) => t[o.id].status === 'done') ? '맡은 일 모두 완료' : '확인 기다리는 중'
  const a = e.filter((o) => o.sub === r.sub && o.topic === r.topic)
  return `${r.sub} ${Math.round(doneRatio(a, t) * 100)}% 완료 · ${r.title}`
}

export const contribution = (n, e, t, i) => {
  const s = (a) => e.filter(a).reduce((o, f) => o + i.points[f.id], 0)
  const r = (a) => t[a.id].status === 'done' && t[a.id].doer === n
  return {
    assigned: s((a) => i.owner[a.id] === n),
    finished: s(r),
    helped: s((a) => r(a) && i.owner[a.id] !== n),
    passed: s((a) => i.owner[a.id] === n && t[a.id].doer !== n),
  }
}
