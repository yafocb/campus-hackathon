import { Mesh, MeshBasicMaterial, NearestFilter, PlaneGeometry, SRGBColorSpace, TextureLoader } from 'three'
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
