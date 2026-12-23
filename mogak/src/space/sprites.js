import { Mesh, MeshBasicMaterial, NearestFilter, PlaneGeometry, SRGBColorSpace, TextureLoader } from 'three'
import backs from '../../assets/people/back.webp'
import { PEOPLE } from '../assets/index.js'

export const FRAME = { w: 100, h: 150, foot: 2, tall: 116 }

export const FRAMES = 8

export const TALL = 3.4

export const UNIT = TALL / FRAME.tall

export const POSES = {
  idle: { row: 0, fps: 4 },
  walk: { row: 1, fps: 10 },
  run: { row: 2, fps: 14 },
  work: { row: 3, fps: 6 },
  wave: { row: 4, fps: 8 },
  joy: { row: 5, fps: 10 },
}

export const loader = new TextureLoader()

export const cache = new Map()

export const loadSuit = (n) => {
  let e = cache.get(n)
  if (!e) {
    e = loader.loadAsync(PEOPLE[n]).then((t) => {
      t.colorSpace = SRGBColorSpace
      t.magFilter = NearestFilter
      return t
    })
    cache.set(n, e)
  }
  return e
}

export const newPaper = () => {
  const n = new Mesh(new PlaneGeometry(FRAME.w * UNIT, FRAME.h * UNIT), new MeshBasicMaterial({ alphaTest: 0.5 }))
  n.visible = false
  return n
}

export const setPaper = (n, e) => {
  n.material.map = e
  n.material.needsUpdate = true
  n.visible = true
}

export const standPaper = (n, e) => {
  n.scale.y = e
  n.position.y = (FRAME.h / 2 - FRAME.foot) * UNIT * e
}

/** 뒷모습 시트의 옷차림 순서 (한 줄에 하나씩) */
const BACK_ORDER = ['astro', 'cat', 'cyborg', 'elf', 'hoodie', 'mechanic', 'neon', 'pilot', 'varsity', 'witch']

let backSheet

/** 등을 보이고 앉으면 다리는 의자 앞쪽에 있어 보이지 않는다. 그림에서 위쪽 이만큼만 쓴다 */
export const SIT_KEEP = 122 / 150

/** 의자에 등을 보이고 앉을 때 쓰는 뒷모습 */
export const loadBacks = () =>
  (backSheet ??= loader.loadAsync(backs).then((t) => {
    t.colorSpace = SRGBColorSpace
    t.magFilter = NearestFilter
    return t
  }))

export const showBack = (paper, suit) => {
  const i = Math.max(0, BACK_ORDER.indexOf(suit))
  const uv = paper.geometry.attributes.uv
  uv.setXY(0, i / BACK_ORDER.length, 1)
  uv.setXY(1, (i + 1) / BACK_ORDER.length, 1)
  uv.setXY(2, i / BACK_ORDER.length, 1 - SIT_KEEP)
  uv.setXY(3, (i + 1) / BACK_ORDER.length, 1 - SIT_KEEP)
  uv.needsUpdate = true
}
