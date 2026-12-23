import {
  AdditiveBlending,
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  NormalBlending,
  PlaneGeometry,
  SRGBColorSpace,
  TextureLoader,
} from 'three'
import { TILES } from '../assets/index.js'
import { FLAT } from './view.js'

export const tileWorld = (n) => (n === 'cafe' ? 'steam' : n)

export const tileCache = new Map()

export const tileReady = new WeakMap()

export const tileLoader = new TextureLoader()

export const unitPlane = new PlaneGeometry()

export const loadTile = (n, e) => {
  const t = n + '-' + e
  let i = tileCache.get(t)
  if (!i) {
    let s
    const r = new Promise((a) => {
      s = a
    })
    i = tileLoader.load(TILES[t], s)
    tileReady.set(i, r)
    i.colorSpace = SRGBColorSpace
    i.magFilter = NearestFilter
    tileCache.set(t, i)
  }
  return i
}

export function canvas2d(n, e) {
  const t = document.createElement('canvas')
  t.width = n
  t.height = e
  return t.getContext('2d')
}

export const glow = canvas2d(128, 128)

export const glowGradient = glow.createRadialGradient(64, 64, 0, 64, 64, 64)

glowGradient.addColorStop(0, 'white')

glowGradient.addColorStop(0.48, '#ffffff94')

glowGradient.addColorStop(1, '#ffffff00')

glow.fillStyle = glowGradient

glow.fillRect(0, 0, 128, 128)

export const glowTexture = new CanvasTexture(glow.canvas)

export const CAFE_TRIM = '#ffbf59'

export const TRIM = {
  modern: '#fff1ce',
  steam: '#e79843',
  fantasy: '#ffcc70',
  sf: '#ff7819',
  cyber: '#41e5fb',
  cafe: CAFE_TRIM,
}

export const EDGE = {
  modern: '#7f4554',
  steam: '#362133',
  fantasy: '#40203c',
  sf: '#343454',
  cyber: '#100f2c',
  cafe: '#251931',
}

export function addPlane(n, e, t, i, s, r, a, o = false) {
  const f = new MeshBasicMaterial({ map: e, fog: false, alphaTest: 0.44 })
  const l = new Mesh(unitPlane, f)
  l.scale.set(r, o ? a : a / FLAT, 1)
  l.position.set(t, i, s)
  if (o) {
    l.rotation.x = -Math.PI / 2
  }
  n.add(l)
  return l
}

export function addCanvas(n, e, t, i, s, r, a, o = false) {
  const f = new CanvasTexture(e.canvas)
  f.colorSpace = SRGBColorSpace
  f.magFilter = NearestFilter
  const l = addPlane(n, f, t, i, s, r, a, o)
  l.material.addEventListener('dispose', () => f.dispose())
  return l
}

export function addGlow(n, e, t, i, s, r, a, o = false) {
  const f = addPlane(n, glowTexture, e, o ? 0.035 : 0.018, t, i, s, true)
  Object.assign(f.material, {
    alphaTest: 0,
    transparent: true,
    depthWrite: false,
    opacity: a,
    blending: o ? AdditiveBlending : NormalBlending,
  })
  f.material.color.set(r)
  f.renderOrder = o ? -3 : -2
  return f
}

export function addFloor(n, e, t, i, s, r = false) {
  const a = r ? 18 : 48
  const o = canvas2d(Math.round(t * a), Math.round(i * a))
  const f = loadTile(tileWorld(e), 0)
  const l = loadTile(tileWorld(e), 1)
  const c = addCanvas(n, o, 0, 0, 0, t, i, true)
  if (r) {
    c.position.y = -2.05
    c.material.color.set(e === 'modern' ? '#9c9ca7' : '#897e98')
  }
  let h = false
  c.material.addEventListener('dispose', () => {
    h = true
  })
  const p = () => {
    if (h || !f.image || !l.image) return
    const d = s ? 0.57 : 1
    o.setTransform(a, 0, 0, a, o.canvas.width / 2, o.canvas.height / 2)
    o.imageSmoothingEnabled = true
    if (s) {
      o.clearRect(-t / 2, -i / 2, t, i)
      const P = t / 2
      const R = i / 2
      o.save()
      o.beginPath()
      o.moveTo(-P, -R + 1.6)
      o.lineTo(-P + 3.2, -R)
      o.lineTo(P - 3.2, -R)
      o.lineTo(P, -R + 1.6)
      o.lineTo(P, R - 1.25)
      o.lineTo(P - 2, R)
      o.lineTo(-P + 2, R)
      o.lineTo(-P, R - 1.25)
      o.closePath()
      o.clip()
    }
    o.fillStyle = EDGE[e]
    o.fillRect(-t / 2, -i / 2, t, i)
    const v = e === 'steam' || e === 'cafe'
    const A = e === 'modern'
    const m = (A ? (s ? 2.48 : 3.2) : v ? 3.6 : e === 'cyber' ? 3.45 : 2.5) * d
    const u = m * 0.83
    for (let P = -Math.ceil(i / 2 / u) - 1; P <= i / 2 / u + 1; P++)
      for (let R = -Math.ceil(t / 4 / m) - 1; R <= t / 4 / m + 1; R++) {
        const D = (2 * R + (P & 1)) * m
        const y = P * u
        const S =
          A &&
          (Math.abs(D) > t / 2 - (s ? 2.1 : 4.7) * d || Math.abs(y) > i / 2 - 2 * d || (!s && Math.hypot(D, y) < 3.6))
        const w = (e === 'sf' || e === 'cyber') && D === 0 && P === (s ? 2 : 4)
        o.save()
        o.translate(D, y)
        o.transform(m, -u, m, u, 0, 0)
        if (w) {
          o.rotate(-Math.PI / 2)
        }
        if (!w && (R * 3 + P * 7) & 2) {
          o.rotate(Math.PI)
        }
        o.drawImage((S || w ? l : f).image, -0.506, -0.506, 1.012, 1.012)
        o.restore()
      }
    if (e === 'cafe' || e === 'cyber') {
      o.fillStyle = e === 'cafe' ? '#28142b55' : '#120f38a0'
      o.fillRect(-t / 2, -i / 2, t, i)
    }
    if (!r && (e === 'fantasy' || v)) {
      const P = s ? 3.55 : 3.7
      const R = e === 'fantasy' ? 2.4 : 5.8
      o.save()
      o.translate(0, s ? -0.5 : 0)
      if (e === 'cafe' || (s && e === 'steam')) {
        o.rotate(Math.PI / 2)
      }
      o.beginPath()
      o.rect(-P / 2, s ? -i * 0.3 : -i / 2, P, s ? i * 0.6 : i)
      o.clip()
      for (let D = 0; D < i / 2 + R; D += R)
        for (const y of [-1, 1]) {
          o.save()
          o.translate(0, y * D)
          o.rotate(Math.PI / 2)
          o.drawImage(l.image, -R / 2, -P / 2, R + 0.02, P)
          o.restore()
        }
      o.restore()
    }
    if (!s && !r) {
      for (const [P, R, D] of [
        [4.35, 0.98, EDGE[e]],
        [4.78, 0.09, TRIM[e]],
        [3.91, 0.09, TRIM[e]],
        [5, 0.046, EDGE[e]],
      ]) {
        o.beginPath()
        o.arc(0, 0, P, 0, Math.PI * 2)
        o.globalAlpha = A ? 0.34 : 0.83
        o.strokeStyle = D
        o.lineWidth = R
        o.stroke()
      }
      o.globalAlpha = 0.94
      o.fillStyle = TRIM[e]
      for (let P = 0; P < 32; P++) {
        o.rotate(Math.PI / 16)
        o.save()
        o.translate(4.35, 0)
        o.rotate(Math.PI / 4)
        const R = P % 4 === 0 ? 0.31 : 0.095
        o.fillRect(-R / 2, -R / 2, R, R)
        o.restore()
      }
      o.globalAlpha = 1
    }
    const g = o.createRadialGradient(0, 0, 1, 0, 0, t * 0.52)
    g.addColorStop(0, '#15072700')
    g.addColorStop(0.6, '#17093112')
    g.addColorStop(1, '#18092d94')
    o.fillStyle = g
    o.fillRect(-t / 2, -i / 2, t, i)
    const x = o.createLinearGradient(0, -i / 2, 0, -i / 2 + 4 * d)
    x.addColorStop(0, '#130c27c7')
    x.addColorStop(1, '#19093600')
    o.fillStyle = x
    o.fillRect(-t / 2, -i / 2, t, 4 * d)
    if (s) {
      o.restore()
      o.lineJoin = 'round'
      o.lineWidth = 0.21
      o.strokeStyle = EDGE[e]
      o.stroke()
      o.lineWidth = 0.065
      o.strokeStyle = TRIM[e]
      o.stroke()
    }
    c.material.map.needsUpdate = true
  }
  Promise.all([tileReady.get(f), tileReady.get(l)]).then(p)
}
