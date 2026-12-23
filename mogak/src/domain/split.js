export const GAP_STEPS = [1, 1.5, 2, 3, 4, 6, 8, 12]

export const SEARCH_LIMIT = 2e6

export const EPS = 1e-9

export const round1 = (n) => Math.round(n * 10) / 10

export const sum = (n) => n.reduce((e, t) => e + t, 0)

export const sharesOf = (n, e, t) => {
  const i = n.map((r) => {
    return t === 'hours' ? Math.max(0, r.hours) : 1 - (r.relief?.approved ? r.relief.percent / 100 : 0)
  })
  const s = sum(i)
  return i.map((r) => (s > 0 ? (e * r) / s : e / n.length))
}

export const fitScore = (n, e, t) =>
  t ? n.skill[e.role] * 0.8 + n.taste[e.role] * 0.2 : n.skill[e.role] * 0.3 + n.taste[e.role] * 0.7

export const splitFairly = (n) => {
  const { people: e, tasks: t, mult: i = {}, fixed: s = {}, blocked: r = [], shareBy: a = 'equal' } = n
  if (!e.length) throw new Error('팀원이 없어요')
  const o = e.length
  const f = e.map((C, j) => j)
  const l = []
  const c = t.map((C) => C.hours * (i[C.id] ?? 1))
  const h = sharesOf(e, sum(c), a)
  const p = new Set(t.flatMap((C) => C.after))
  const d = e.map((C) => t.map((j) => fitScore(C, j, p.has(j.id))))
  const v = new Set(r.map((C) => `${C.personId}|${C.taskId}`))
  const A = e.map((C) => t.map((j) => !v.has(`${C.id}|${j.id}`)))
  const m = t.map((C) => {
    const j = s[C.id]
    return j ? e.findIndex((K) => K.id === j.personId) : -1
  })
  t.forEach((C, j) => {
    if (!(m[j] >= 0 || f.some((K) => A[K][j]))) {
      f.forEach((K) => (A[K][j] = true))
      l.push(`'${C.title}' 작업은 모두가 못 한다고 해서, 거부를 풀고 배정했어요.`)
    }
  })
  const u = f.map((C) => sum(c.filter((j, K) => m[K] === C)))
  const g = t
    .map((C, j) => j)
    .filter((C) => m[C] < 0)
    .sort((C, j) => c[j] - c[C] || C - j)
  const x = g.map((C) => f.filter((j) => A[j][C]).sort((j, K) => d[K][C] - d[j][C] || j - K))
  const P = [...g, 0].map((C, j) => sum(g.slice(j).map((K) => c[K])))
  const R = [...g, 0].map((C, j) => sum(g.slice(j).map((K, ve) => d[x[j + ve][0]][K])))
  const D = (C) => f.map((j) => sum(c.filter((K, ve) => C[ve] === j)))
  const y = (C) => Math.max(...D(C).map((j, K) => Math.abs(j - h[K])))
  const S = (C) => sum(g.map((j) => d[C[j]][j]))
  const w = (C, j) => {
    let K = y(j) <= C + EPS ? j : null
    let ve = K ? S(K) : -1 / 0
    if (u.some((fe, xe) => fe > h[xe] + C + EPS)) return K
    const q = u.slice()
    const ee = m.slice()
    let le = 0
    const re = (fe, xe) => {
      if (++le > SEARCH_LIMIT || xe + R[fe] <= ve + EPS) return
      let ze = 0
      for (let ye = 0; ye < o; ye++) {
        ze += Math.max(0, h[ye] - C - q[ye])
      }
      if (ze > P[fe] + EPS) return
      if (fe === g.length) {
        K = ee.slice()
        ve = xe
        return
      }
      const je = g[fe]
      for (const ye of x[fe]) {
        if (!(q[ye] + c[je] > h[ye] + C + EPS)) {
          q[ye] += c[je]
          ee[je] = ye
          re(fe + 1, xe + d[ye][je])
          q[ye] -= c[je]
          ee[je] = -1
        }
      }
    }
    re(0, 0)
    return K
  }
  const b = () => {
    const C = u.slice()
    const j = m.slice()
    for (const [K, ve] of g.entries()) {
      const q = x[K].reduce((ee, le) => (h[le] - C[le] > h[ee] - C[ee] + EPS ? le : ee))
      j[ve] = q
      C[q] += c[ve]
    }
    return j
  }
  const I = (C, j) => {
    const K = C.slice()
    const ve = D(K)
    const q = (le, re) => Math.max(0, Math.abs(re - h[le]) - j) * 100
    const ee = (le, re, fe) => q(le, ve[le]) + q(re, ve[re]) - q(le, ve[le] - fe) - q(re, ve[re] + fe)
    for (let le = 0; le < 300; le++) {
      let re = EPS
      let fe = null
      for (const [je, ye] of g.entries()) {
        const Je = K[ye]
        for (const z of x[je]) {
          if (z === Je) continue
          const ht = ee(Je, z, c[ye]) + d[z][ye] - d[Je][ye]
          if (ht > re) {
            ;[re, fe] = [ht, { k: ye, to: z }]
          }
        }
        for (const z of g.slice(je + 1)) {
          const ht = K[z]
          if (ht === Je || !A[ht][ye] || !A[Je][z]) continue
          const Ve = ee(Je, ht, c[ye] - c[z]) + d[ht][ye] + d[Je][z] - d[Je][ye] - d[ht][z]
          if (Ve > re) {
            ;[re, fe] = [Ve, { k: ye, to: ht, j: z }]
          }
        }
      }
      if (!fe) break
      const xe = K[fe.k]
      const ze = c[fe.k] - (fe.j === undefined ? 0 : c[fe.j])
      K[fe.k] = fe.to
      if (fe.j !== undefined) {
        K[fe.j] = xe
      }
      ve[xe] -= ze
      ve[fe.to] += ze
    }
    return K
  }
  const k = b()
  const O = Math.max(1, y(k))
  let G = k
  for (const C of [...GAP_STEPS.filter((j) => j < O), O]) {
    const j = w(C, I(k, C))
    if (j) {
      G = j
      break
    }
  }
  const Z = D(G)
  const Q = y(G)
  if (Q > 1 + EPS && t.length) {
    const C = t[c.indexOf(Math.max(...c))]
    l.push(`작업이 커서 1점 안으로 맞추지 못했어요. '${C.title}' 작업을 둘로 나누면 더 고르게 나뉘어요.`)
  }
  const V = (C) => {
    const j = G[C]
    const K = t[C]
    const ve = s[K.id]
    const q = `가산점 ${(i[K.id] ?? 1).toFixed(1)}배`
    if (ve && m[C] >= 0)
      return ve.by === 'hand' ? `${q}에 손들어 맡았어요` : `손든 사람이 없어 추첨으로 정했어요 (${q})`
    const ee = f.filter((fe) => A[fe][C]).reduce((fe, xe) => (d[xe][C] > d[fe][C] + EPS ? xe : fe))
    const le = `할 줄 앎 ${e[j].skill[K.role]}/5, 하고 싶음 ${e[j].taste[K.role]}/5`
    if (d[j][C] >= d[ee][C] - EPS) {
      const fe = f.filter((xe) => !A[xe][C] && d[xe][C] > d[j][C] + EPS)
      return fe.length
        ? `더 잘 맞는 ${fe.map((xe) => `${e[xe].name}님`).join(', ')}이 못 한다고 해서, 나머지 팀원 중에서 골랐어요 (${le})`
        : p.has(K.id)
          ? `다음 작업이 기다리는 일이라 할 줄 아는 정도를 먼저 봤고, 가장 잘 맞았어요 (${le})`
          : `하고 싶은 정도를 먼저 봤고, 가장 잘 맞았어요 (${le})`
    }
    const re = Z[ee] + c[C]
    return re > h[ee] + Math.max(1, Q) + EPS
      ? `${e[ee].name}님이 더 잘 맞지만 이 일까지 맡으면 ${round1(re)}점으로 몫을 넘어요. 부담을 맞추려고 배정했어요`
      : '다른 작업까지 합쳐 볼 때 팀 전체가 가장 잘 맞는 조합이에요'
  }
  const N = (C) => Object.fromEntries(e.map((j, K) => [j.id, C[K]]))
  const _ = (C) => Object.fromEntries(t.map((j, K) => [j.id, C(K)]))
  return {
    owner: _((C) => e[G[C]].id),
    points: _((C) => c[C]),
    reasons: _(V),
    share: N(h),
    load: N(Z),
    hours: N(f.map((C) => sum(t.map((j, K) => (G[K] === C ? j.hours : 0))))),
    gap: Q,
    warnings: l,
  }
}

export const timeCheck = (n, e, t) => {
  const i = (n * Math.max(0, t)) / 7
  return { available: i, short: Math.max(0, e - i) }
}
