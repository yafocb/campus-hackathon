import { BufferAttribute, BufferGeometry, Group, Points, PointsMaterial } from 'three'
import { drawSkirt, drawSky, drawWall } from './backdrop.js'
import { EDGE, TRIM, addCanvas, addFloor, addGlow, addPlane, canvas2d, loadTile, tileReady, tileWorld } from './kit.js'
import { FLAT, PITCH } from './view.js'

export function addHallWall(n, e, t, i, s) {
  const o = canvas2d(t * 30, 330)
  const f = e === 'cafe' || e === 'cyber'
  const l = e === 'sf'
  const c = {
    fantasy: ['#5b3239', '#64393d', '#683b40'],
    modern: ['#ad6054', '#b46552', '#c97556'],
    steam: ['#553036', '#452633', '#603b39'],
    sf: ['#746f90', '#524f73', '#666080'],
    cyber: ['#24204b', '#182045', '#352361'],
    cafe: ['#251e37', '#1a1935', '#262540'],
  }
  o.fillStyle = EDGE[e]
  o.fillRect(0, 0, t * 30, 330)
  const h = l ? 70 : f ? 48 : 32
  const p = l ? 64 : f ? 92 : 14
  for (let v = 0; v < 330 / p; v++)
    for (let A = -1; A < (t * 30) / h; A++) {
      const m = A * h + ((v % 2) * h) / 2
      const u = v * p
      o.fillStyle = c[e][Math.abs(A + v * 13) % 3]
      o.fillRect(m, u, h - 2, p - 2)
      o.fillStyle = '#ffffff17'
      o.fillRect(m, u, h - 2, 1)
      if (f)
        for (let g = 0; g < 24; g++) {
          o.fillStyle = (A * 3 + v * 5 + g * 17) % 7 > 4 ? TRIM[e] + 'bb' : '#5463aa47'
          o.fillRect(m + 3 + (g % 4) * 11, u + 4 + Math.floor(g / 4) * 15, 5, 8)
        }
    }
  for (let v = 0; v < t * 30; v += 148) {
    o.fillStyle = EDGE[e]
    o.fillRect(v, 0, 10, 330)
    o.fillStyle = TRIM[e] + '72'
    o.fillRect(v + 3, 0, 2, 330)
  }
  for (const v of [0, 305, 323]) {
    o.fillStyle = EDGE[e]
    o.fillRect(0, v, t * 30, 8)
    o.fillStyle = TRIM[e]
    o.fillRect(0, v, t * 30, 2)
  }
  addCanvas(n, o, 0, 11 / 2 / FLAT, -i / 2, t, 11)
  const d = canvas2d(t * 30, 48)
  d.fillStyle = EDGE[e]
  d.fillRect(0, 0, t * 30, 48)
  for (let v = 0; v < t * 30; v += 38) {
    d.fillStyle = c[e][(v / 38) % 3]
    d.fillRect(v, 5, 36, 22)
    d.fillStyle = TRIM[e]
    d.fillRect(v, 0, 37, 2)
    d.fillRect(v + 16, 13, 3, 3)
  }
  addCanvas(n, d, 0, -0.8 / FLAT, i / 2, t, 1.6)
}

export const LAYOUT = {
  modern: { wall: [4, 2, 2, 5], centre: 8, desk: 11, side: [5, 14, 10, 5], edge: [7, 12, 7], light: 6, hue: '#ffbe88' },
  fantasy: {
    wall: [2, 6, 2, 3],
    centre: 8,
    desk: 9,
    side: [3, 11, 5, 6],
    edge: [12, 15, 12],
    light: 13,
    hue: '#ffc34d',
  },
  steam: { wall: [2, 3, 4, 5], centre: 8, desk: 9, side: [5, 11, 6, 12], edge: [7, 15, 13], light: 14, hue: '#ff9133' },
  cyber: { wall: [4, 5, 2, 6], centre: 8, desk: 9, side: [5, 13, 12, 7], edge: [3, 15, 11], light: 14, hue: '#17ddff' },
  sf: { wall: [4, 2, 7, 6], centre: 8, desk: 9, side: [7, 11, 5, 6], edge: [3, 13, 14], light: 12, hue: '#68dcff' },
  cafe: {
    wall: [
      ['modern', 4],
      ['fantasy', 6],
      ['modern', 2],
      ['fantasy', 6],
    ],
    centre: ['modern', 9],
    desk: ['modern', 11],
    side: [
      ['fantasy', 6],
      ['modern', 10],
      ['modern', 7],
      ['modern', 5],
    ],
    edge: [['modern', 7], 10, ['fantasy', 15]],
    light: 14,
    hue: '#ff953d',
  },
}

export const buildHall = (n, e = 42, t = 24, i = false) => {
  const s = new Group()
  const r = LAYOUT[n]
  const a = []
  const o = []
  const f = -t / 2
  const l = e / 2
  const c = t / 2
  if (!i) {
    addFloor(s, n, 56, 41, false, true)
  }
  addFloor(s, n, e, t, i)
  if (!i) {
    addHallWall(s, n, e, t)
  } else {
    let y = function (w, b, I, k, O = false, G = false) {
      const Z = Math.hypot(I - w, k - b)
      const Q = G ? -0.64 : 3
      const V = G ? drawSkirt(n, Z) : drawWall(n, Z, O)
      const N = addCanvas(s, V, (w + I) / 2, Q / (2 * FLAT), (b + k) / 2, Z + 0.018, Math.abs(Q))
      N.rotation.y = -Math.atan2(k - b, I - w)
    }
    const S = addCanvas(s, drawSky(n), 0, -16 * Math.tan(PITCH), -16, 72, 52)
    S.material.depthWrite = false
    S.renderOrder = -10
    y(-l + 3.2, f, l - 3.2, f)
    y(-l, f + 1.6, -l + 3.2, f, true)
    y(l - 3.2, f, l, f + 1.6, true)
    y(-l, c - 1.25, -l + 2, c, false, true)
    y(-l + 2, c, l - 2, c, false, true)
    y(l - 2, c, l, c - 1.25, false, true)
  }
  function h(y, S, w, b, I = false, k = 0, O = 16777215) {
    const G = typeof y == 'number' ? loadTile(tileWorld(n), y) : loadTile(y[0], y[1])
    const Z = addPlane(s, G, S, 0, w, b, 1)
    Z.visible = false
    Z.material.color.setHex(O)
    if (I) {
      Z.scale.x = -b
    }
    tileReady.get(G).then(() => {
      const Q = (b * G.image.height) / G.image.width
      Z.position.y = (Q * 0.5 + k - 0.06) / FLAT
      Z.scale.y = Q / FLAT
      if (i && w < f + 1.1 && Math.abs(S) < l - 3.2) {
        const V = n === 'modern' ? -0.213 : n === 'fantasy' || (n === 'steam' && y === 2) ? 0.132 : 0
        if (V) {
          Z.position.y -= (Math.abs(V) * b * 0.28) / FLAT
          Z.updateMatrix()
          Z.matrix.elements[1] = (b * V) / FLAT
          Z.matrixAutoUpdate = false
        }
      }
      Z.visible = true
    })
    if (k === 0) {
      if (i) {
        addGlow(s, S, w - 0.17 * b, b * 1.21, b * 0.68, '#1b0929', 0.75)
        addGlow(s, S - 0.13 * b, w - 0.05 * b, b * 1.22, b * 0.39, '#190922', 0.47)
      } else {
        addGlow(s, S - 0.08 * b, w - 0.28 * b, b * 1.28, b * 0.88, '#1b0929', 0.68)
      }
    }
    if (w > f + 2 && Math.abs(S) < (i ? l : 13) && k >= 0) {
      Z.material.transparent = true
      Z.material.alphaTest = 0.08
      Z.renderOrder = 10 + w
      a.push(Z)
    }
    return Z
  }
  function p(y, S, w) {
    h(r.light, y, S, w, y < 0)
    o.push(addGlow(s, y, S - 0.4, w * 4, w * 3, r.hue, n === 'modern' ? 0.16 : 0.48, true))
  }
  if (i) {
    const y = l - 1.52
    const S = f
    const w = c
    if (n === 'cafe') {
      const I = canvas2d(308, 42)
      const k = 7.4
      I.fillStyle = '#3b1d2a'
      I.fillRect(0, 0, 308, 42)
      for (let G = 0; G < 11; G++) {
        I.fillStyle = G % 2 ? '#864333' : '#793833'
        I.fillRect(G * 28 + 1, 0, 26, 38)
        I.fillStyle = '#aa5037'
        I.fillRect(G * 28 + 1, 1, 2, 36)
      }
      I.fillStyle = '#d38147'
      I.fillRect(0, 1, 308, 4)
      I.fillStyle = '#f9be66'
      I.fillRect(0, 34, 308, 2)
      addCanvas(s, I, 0, 0.45, S + 0.7, k, 0.9 * FLAT)
      const O = canvas2d(308, 32)
      O.fillStyle = '#c9763f'
      O.fillRect(0, 0, 308, 32)
      for (let G = 0; G < 4; G++) {
        O.fillStyle = '#944933'
        O.fillRect(0, G * 8, 308, 1)
        O.fillStyle = '#e6944f'
        O.fillRect(0, G * 8 + 1, 308, 1)
      }
      O.fillStyle = '#ffd48c'
      O.fillRect(0, 30, 308, 2)
      addCanvas(s, O, 0, 0.9, S + 0.39, k + 0.12, 0.78, true)
      h(['modern', 15], -1.87, S + 0.83, 1.12, false, 0.78)
      h(['fantasy', 15], 2.62, S + 0.81, 0.76, false, 0.78)
    }
    const b = {
      cafe: [
        [['fantasy', 6], -y, S + 1.88, 2.56, true],
        [['modern', 2], y, S + 1.88, 2.52, true],
        [10, -1.8, S + 1.57, 0.77],
        [10, 0, S + 1.57, 0.77],
        [10, 1.8, S + 1.57, 0.77],
        [['modern', 10], y + 0.05, 0.62, 2.38, true],
        [['modern', 7], y + 0.23, w - 1.23, 1.81, true],
        [['modern', 9], -y + 0.07, 1.1, 2.12],
        [['fantasy', 15], -y - 0.05, w - 1.4, 1.24],
      ],
      modern: [
        [4, 0, S + 0.71, 3.23],
        [2, -3.2, S + 0.58, 2.55],
        [2, 3.2, S + 0.58, 2.55, true],
        [5, -y, S + 2.04, 3.55],
        [14, y, S + 1.85, 1.96, true],
        [10, -y, 0.91, 2.46],
        [12, y, 0.98, 2.06, true],
        [7, -y + 0.7, w - 0.96, 2.11],
        [7, y - 0.7, w - 0.96, 2.11, true],
      ],
      fantasy: [
        [2, 0, S + 0.72, 2.94],
        [6, -3.05, S + 0.86, 2.32, true],
        [6, 3.05, S + 0.86, 2.32],
        [3, -y, S + 2, 2.68],
        [11, y, S + 1.95, 2.5, true],
        [8, -y, 0.9, 2.3],
        [12, y, 0.94, 1.53, true],
        [15, -y + 0.31, w - 1.22, 1.18],
        [10, y - 0.2, w - 1.3, 1.14, true],
      ],
      steam: [
        [2, 0, S + 0.97, 3.73],
        [3, -3.42, S + 0.83, 1.14],
        [3, 3.42, S + 0.83, 1.14],
        [5, -y, S + 1.86, 2.36],
        [11, y, S + 1.93, 2.56, true],
        [8, -y, 0.66, 2.03],
        [12, y, 0.8, 1.4, true],
        [15, -y + 0.33, w - 1.3, 1.56],
        [13, y - 0.35, w - 1.25, 1.4, true],
      ],
      cyber: [
        [2, -y, S + 2, 2.49],
        [5, y, S + 1.94, 1.93, true],
        [8, 0, S + 1.32, 1.85],
        [11, -y, 0.87, 2.56],
        [13, y, 0.98, 1.58, true],
        [15, -y + 0.33, w - 1.3, 1.8],
        [12, y - 0.18, w - 1.19, 1.54, true],
      ],
      sf: [
        [2, -y, S + 1.92, 2.75],
        [6, y, S + 1.83, 2.62, true],
        [7, -3.95, S + 0.65, 1.15],
        [7, 3.95, S + 0.65, 1.15, true],
        [8, -y, 0.85, 2.47],
        [11, y, 0.75, 2.02, true],
        [13, -y + 0.33, w - 1.18, 1.58],
        [14, y - 0.34, w - 1.26, 1.29, true],
      ],
    }
    for (const I of b[n]) {
      h(...I)
    }
    for (const I of [-1, 1]) {
      const k = { cafe: 0.7, modern: 0.9, fantasy: 0.82, steam: 0.88, cyber: 0.88, sf: 0.92 }[n]
      p(I * (l - 3.8), w - 0.38, k)
      addGlow(s, I * 3, S + 1.14, 5, 3.45, r.hue, n === 'modern' ? 0.13 : 0.32, true)
    }
  } else {
    const y = n === 'modern'
    const S = n === 'cafe'
    const w = f + 1.6
    h(r.wall[0], 0, w, y ? 6.8 : n === 'steam' ? 7.6 : 5.85)
    for (const b of [-1, 1]) {
      const I = b > 0
      h(r.wall[1], b * 4.85, w + 0.32, n === 'steam' ? 2.6 : 4.6, I)
      h(r.wall[2], b * 8.9, w + 0.88, 5.05, !I)
      h(r.wall[3], b * 13.3, w + 1.42, 6.25, I)
      h(r.wall[1], b * 17.9, w + 0.9, 5, I)
      h(r.side[0], b * 12.3, -6.6, y ? 7.3 : 4.7, I)
      h(
        b < 0
          ? r.side[1]
          : n === 'modern'
            ? 12
            : n === 'fantasy'
              ? 6
              : n === 'cyber'
                ? 11
                : n === 'sf' || n === 'steam'
                  ? 13
                  : ['modern', 14],
        b * 14,
        -2.6,
        4.1,
        I,
      )
      h(r.side[2], b * 14.65, 3.45, 5, I)
      h(r.side[3], b * 15, 9.1, y ? 7.6 : 4.85, I)
      h(b < 0 ? r.edge[1] : r.edge[2], b * 11.55, 10.6, 3.8, I)
      h(n === 'fantasy' && I ? 15 : r.edge[0], b * 7.6, 11.33, 4.3, I)
      h(y ? 13 : r.edge[1], b * 17.4, 1.2, 3.75, I)
      p(b * 3.55, 10.75, y ? 1.9 : 1.6)
      p(b * 10.95, 0.05, y ? 1.9 : 1.45)
      p(b * 3.35, -8.65, y ? 1.7 : 1.35)
      if (y) {
        h(5, b * 7.05, -7.95, 5.6, I)
        h(7, b * 5.1, -6.75, 3.25, I)
        h(7, b * 2.45, 1.28, 2.1, I)
        h(9, b * 17.4, -4.8, 5, I)
      } else if (n === 'fantasy') {
        h(7, b * 3.06, w + 0.64, 1.55, I, 2.52)
        h(12, b * 6.88, -7.95, 2.45, I)
        h(10, b * 2.65, 1.18, 1.36)
      } else if (S) {
        h(10, b * 2.77, 1.12, 1.35)
        h(['modern', 7], b * 6.55, -7.66, 3.75, I)
      } else {
        h(r.edge[1], b * 7.12, -7.25, 2.87, I)
        h(r.edge[0], b * 10.5, -7.63, 3.12, I)
      }
    }
    addGlow(s, 0, 0, 10, 9, r.hue, 0.28, true)
    h(r.centre, 0, 0.85, y ? 4.3 : 5.5)
  }
  const d = matchMedia('(prefers-reduced-motion: reduce)').matches
  const v = i ? 18 : 56
  const A = new BufferGeometry()
  const m = new BufferAttribute(new Float32Array(v * 3), 3)
  A.setAttribute('position', m)
  const u = n === 'modern'
  const g = new Points(
    A,
    new PointsMaterial({
      transparent: true,
      opacity: u ? 0.86 : 0.68,
      depthWrite: false,
      size: u ? 4 : 2,
      color: u ? '#ffb4d2' : n === 'cyber' ? '#9dfdff' : '#ffeda4',
      sizeAttenuation: false,
    }),
  )
  g.frustumCulled = false
  g.material.addEventListener('dispose', () => A.dispose())
  s.add(g)
  return {
    group: s,
    desk: (y, S) => {
      const w = n === 'modern' || n === 'cafe' ? 3.62 : 3.15
      addGlow(s, y, S, w * 1.6, 3.1, r.hue, 0.19, true)
      h(r.desk, y, S + 1.24, w, y > 0)
    },
    tick: (y, S) => {
      if (d) {
        S = 0
      }
      for (let w = 0; w < v; w++) {
        const b = (w * 0.791 + S * (0.065 + 0.018 * (w % 4))) % 1
        m.setXYZ(
          w,
          (((w * 0.382) % 1) - 0.5) * e + Math.sin(w + S * 0.7) * 0.92,
          (u ? 1 - b : b) * 6,
          (((w * 0.6197) % 1) - 0.5) * t,
        )
      }
      m.needsUpdate = true
      o.forEach((w, b) => {
        w.material.opacity = (n === 'modern' ? 0.13 : 0.36) + 0.06 * Math.sin(S * 2 + b)
      })
      for (const w of a) {
        const b = w.position.z - y.z
        const I =
          b > 0 &&
          b * Math.sin(PITCH) < w.scale.y * FLAT &&
          Math.abs(w.position.x - y.x) < Math.abs(w.scale.x) * 0.45 + 0.43
        w.material.opacity += ((I ? 0.32 : 1) - w.material.opacity) * 0.22
      }
    },
    furniture: (y, S, w, b, I) => {
      const O = {
        desk: [r.desk, 1.78],
        plant: [['modern', 7], 1.13],
        shelf: [['fantasy', 6], 1.55],
        lamp: [n === 'sf' ? ['steam', 14] : r.light, 0.93],
        chair: [n === 'modern' || n === 'cafe' ? ['steam', 10] : 10, 1.15],
        sofa: [n === 'cyber' ? 11 : ['modern', 10], 1.74],
      }[y]
      return O ? (h(O[0], S, w + 0.42, I ? Math.min(1.49, O[1]) : O[1], b % 2 === 1), true) : false
    },
    contact: (y, S, w) => addGlow(s, y, S, w, w * 0.75, '#1b0929', 0.78),
  }
}
