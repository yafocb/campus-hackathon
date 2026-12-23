export const BACKDROP_COLORS = {
  cafe: ['#24192d', '#723d38', '#bd6945', '#ffce79', '#141634', '#805782', '#44305c'],
  fantasy: ['#2d1532', '#73383a', '#c67f50', '#ffd675', '#1a153d', '#9d618e', '#46326a'],
  modern: ['#533347', '#bd6251', '#ee9464', '#ffebbc', '#4198cb', '#ffd2ad', '#7c7395'],
  steam: ['#251924', '#693b32', '#ae5e35', '#ffd281', '#3c2948', '#f8995d', '#88555a'],
  cyber: ['#110f2d', '#372152', '#8f3a98', '#39f6ff', '#0d102b', '#912f97', '#422165'],
  sf: ['#2d2948', '#666485', '#c2bacb', '#ff9237', '#070e2b', '#473e85', '#292971'],
}

export function canvas2d(n, e) {
  const t = document.createElement('canvas')
  t.width = Math.round(n)
  t.height = Math.round(e)
  return t.getContext('2d')
}

export function seededRandom(n) {
  return () => ((n = (n * 16807) % 2147483647) - 1) / 2147483646
}

export function drawSky(n) {
  const [e, , , t, i, s, r] = BACKDROP_COLORS[n]
  const a = 1440
  const o = 1040
  const f = o / 2
  const l = canvas2d(a, o)
  const c = seededRandom(173)
  const h = l.createLinearGradient(0, f - 174, 0, f + 100)
  h.addColorStop(0, i)
  h.addColorStop(0.46, s)
  h.addColorStop(1, e)
  l.fillStyle = h
  l.fillRect(0, 0, a, o)
  for (let u = 0; u < 960; u++) {
    const g = ~~(c() * a)
    const x = f - ~~(c() * 310)
    l.fillStyle = u % 4 ? '#fff5ee88' : '#fff5ee'
    l.fillRect(g, x, 1, 1)
    if (u % 27 === 0) {
      l.fillRect(g - 2, x, 5, 1)
      l.fillRect(g, x - 2, 1, 5)
    }
  }
  const p = n === 'sf' ? 61 : 15
  const d = a / 2 + 182
  const v = f - 73
  const A = l.createRadialGradient(d, v, 0, d, v, p * 2.5)
  A.addColorStop(0, '#fff9cba6')
  A.addColorStop(1, '#fff5bc00')
  l.fillStyle = A
  l.fillRect(d - p * 3, v - p * 3, p * 6, p * 6)
  for (let u = -p; u <= p; u++) {
    const g = Math.round(Math.sqrt(p * p - u * u))
    l.fillStyle = n === 'sf' ? (u < 0 ? '#4998d6' : '#4163ad') : n === 'cyber' ? '#ff83d9' : '#fff5c2'
    if (!(n === 'cyber' && u > 0 && u % 4 === 0)) {
      l.fillRect(d - g, v + u, g * 2 + 1, 1)
      if (n === 'sf') {
        l.fillStyle = '#a3e4ff90'
        l.fillRect(d - g, v + u, Math.min(g * 2, ~~(c() * 9 + 3)), 1)
        if (c() < 0.47) {
          l.fillRect(d - g + ~~(c() * g), v + u, ~~(c() * g), 1)
        }
      }
    }
  }
  if (n === 'sf') return l
  for (let u = 0; u < 3; u++) {
    const g = [r, i, e][u]
    l.fillStyle = g
    if (n === 'fantasy' || n === 'modern')
      for (let x = 0; x < a; x += 3) {
        const P = f + u * 29 - 25 + Math.floor(16 * Math.sin(x * 0.032 + u) + 6 * Math.cos(x * 0.09) + c() * 7)
        l.fillStyle = g
        l.fillRect(x, P, 4, o - P)
        if (n === 'fantasy' && c() < 0.33) {
          const R = 9 + ~~(c() * 20)
          for (let D = 0; D < R; D++) {
            const y = Math.round(D * 0.31 + (D % 7) * 0.4)
            l.fillRect(x - y, P - R + D, y * 2, 1)
          }
        }
        if (n === 'modern') {
          const R = 6 + Math.floor(c() * 11)
          l.fillStyle = ['#839896', '#4b7776', '#314354'][u]
          l.fillRect(x, P, 4, o - P)
          for (let D = -R; D < R; D++) {
            const y = ~~Math.sqrt(R * R - D * D)
            l.fillRect(x - y, P + D, y * 2, 1)
          }
        }
      }
    else
      for (let x = 0; x < a;) {
        const P = 13 + ~~(c() * 25)
        const R = f + u * 46 - 78 * c() - 6 - (u === 0 && Math.abs(x - a / 2) < 93 ? 24 : 0)
        l.fillStyle = g
        l.fillRect(x, ~~R, P, o - R + 1)
        l.fillRect(x + 4, ~~R - 4, P - 10, 4)
        if (c() < 0.45) {
          l.fillRect(x + 6, ~~R - 13, n === 'steam' ? 5 : 1, 12)
        }
        if (n === 'cyber') {
          l.fillStyle = c() > 0.5 ? '#0ccedf' : '#fa39b2'
          l.fillRect(x + 2, ~~R + 2, 2, 19)
        }
        for (let D = ~~R + 5; D < f + 143; D += 6)
          for (let y = x + 4; y < x + P - 2; y += 5) {
            l.fillStyle = c() > 0.76 ? t + 'b0' : '#9e96ca28'
            l.fillRect(y, D, 2, 3)
          }
        x += P + ~~(c() * 4)
      }
  }
  const m = l.createLinearGradient(0, f - 54, 0, f + 142)
  m.addColorStop(0, '#120e2500')
  m.addColorStop(1, '#120e25da')
  l.fillStyle = m
  l.fillRect(0, f - 54, a, f + 54)
  return l
}

export function drawWall(n, e, t) {
  const [i, s, r, a] = BACKDROP_COLORS[n]
  const o = canvas2d(e * 44, 132)
  const f = o.canvas.width
  const l = o.canvas.height
  const c = seededRandom(77)
  const h = n === 'sf' || n === 'cyber'
  const p = !t && ['cafe', 'cyber', 'sf'].includes(n)
  const d = (m, u, g, x, P) => {
    o.fillStyle = P
    o.fillRect(Math.round(m), u, Math.ceil(g), x)
  }
  d(0, 0, f, l, i)
  const v = h ? 28 : 11
  const A = h ? 54 : 25
  for (let m = 0; m < l; m += v)
    for (let u = (-((m / v) % 2) * A) / 2; u < f; u += A) {
      d(u, m, A - 1, v - 1, s)
      d(u, m, A - 1, 1, r)
      d(u, m, A - 1, v - 1, c() > 0.5 ? '#08041533' : '#ffffff0b')
      if (h) {
        d(u + 3, m + 3, 2, 2, a)
      }
    }
  if (p) {
    const u = f - 19
    d(15, 10, u - 19 + 8, 91, i)
    o.clearRect(19, 15, u - 19, 80)
    for (let g = 1; g < 7; g++) {
      const x = 19 + ((u - 19) * g) / 7
      d(x - 3, 15, 6, 80, i)
      d(x - 2, 15, 1, 80, r)
    }
    d(19, 29, u - 19, 3, i)
    d(19, 97, u - 19, 3, a)
    if (n === 'cafe')
      for (const g of [0.24, 0.5, 0.76]) {
        const x = g * f
        d(x - 1, 9, 2, 31, i)
        d(x - 3, 35, 6, 6, a)
        for (let R = 0; R < 10; R++) {
          d(x - 4 - R, 40 + R, 8 + R * 2, 1, R === 9 ? a : i)
        }
        d(x - 5, 50, 10, 4, '#fff6d9')
        const P = o.createRadialGradient(x, 52, 0, x, 52, 34)
        P.addColorStop(0, '#ffdf82ae')
        P.addColorStop(1, '#ff993300')
        o.fillStyle = P
        o.fillRect(x - 34, 18, 68, 68)
      }
  }
  for (let m = 0; m < f; m += 24) {
    d(m, 103, 23, 28, s)
    d(m + 2, 106, 20, 19, i)
    d(m + 4, 108, 16, 16, s)
    d(m + 5, 109, 14, 1, r)
  }
  for (const m of [1, f - 14]) {
    d(m, 2, 13, l - 2, i)
    d(m + 2, 3, 8, l - 4, s)
    d(m + 2, 3, 2, l - 4, r)
    for (const u of [13, 97, 119]) {
      d(m, u, 12, 5, i)
      d(m, u, 12, 2, a)
    }
  }
  for (const m of [0, l - 7]) {
    d(0, m, f, 8, i)
    d(0, m + 1, f, 3, r)
    d(0, m + 1, f, 1, a)
  }
  return o
}

export function drawSkirt(n, e) {
  const [t, i, s, r] = BACKDROP_COLORS[n]
  const a = canvas2d(e * 40, 26)
  const o = a.canvas.width
  a.fillStyle = t
  a.fillRect(0, 0, o, 26)
  for (let f = 0; f < o; f += 32) {
    a.fillStyle = i
    a.fillRect(f, 3, 31, 15)
    a.fillStyle = s
    a.fillRect(f, 3, 31, 3)
    a.fillStyle = r
    a.fillRect(f, 1, 32, 1)
    a.fillRect(f + 14, 10, 3, 3)
    a.fillStyle = '#09051d66'
    a.fillRect(f, 16, 32, 6)
  }
  return a
}
