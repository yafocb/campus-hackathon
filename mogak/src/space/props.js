import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Points,
  SphereGeometry,
  Sprite,
} from 'three'

export const disposeGroup = (n) => {
  n.traverse((e) => {
    if (e instanceof Sprite) {
      e.material.map?.dispose()
    }
    if (e instanceof Mesh || e instanceof Sprite || e instanceof Points) {
      e.material.dispose()
    }
    if (e instanceof InstancedMesh) {
      e.dispose()
    }
  })
}

export const RING_COLORS = { sky: '#8ad4ff', peach: '#ffc2a1', violet: '#b08bff', gold: '#ffd23f' }

export const PROPS = {
  tank: [
    ['box', '#20242f', [1.2, 0.6, 0.6], [0, 0.3, 0]],
    ['box', '#4fd3ff', [1.1, 0.6, 0.5], [0, 0.9, 0]],
  ],
  arcade: [
    ['box', '#d8375a', [0.8, 1.7, 0.7], [0, 0.85, -0.1]],
    ['box', '#7cf3c4', [0.6, 0.45, 0.04], [0, 1.25, 0.27]],
  ],
  piano: [
    ['box', '#11141d', [1.4, 1.1, 0.5], [0, 0.55, -0.3]],
    ['box', '#e8edf7', [1.3, 0.06, 0.35], [0, 0.7, 0.1]],
  ],
  stand: [
    ['box', '#c9d2e6', [0.8, 0.9, 0.8], [0, 0.45, 0]],
    ['box', '#ffd23f', [0.84, 0.06, 0.84], [0, 0.9, 0]],
  ],
  carpet: [['box', '#c22a4a', [1.55, 0.03, 1.55], [0, 0.03, 0]]],
  trophy: [
    ['box', '#412337', [0.84, 0.16, 0.59], [0, 0.09, 0]],
    ['box', '#815047', [0.73, 0.15, 0.51], [0, 0.22, 0]],
    ['box', '#ffe575', [0.42, 0.12, 0.06], [0, 0.21, 0.26]],
    ['box', '#ba6820', [0.54, 0.09, 0.4], [0, 0.34, 0]],
    ['box', '#ffd443', [0.19, 0.27, 0.19], [0, 0.47, 0]],
    ['box', '#ec8f27', [0.39, 0.13, 0.33], [0, 0.61, 0]],
    ['box', '#ffbe2a', [0.62, 0.32, 0.41], [0, 0.82, 0]],
    ['box', '#fff09e', [0.73, 0.09, 0.5], [0, 1, 0]],
    ['box', '#fffbe6', [0.07, 0.25, 0.05], [-0.17, 0.84, 0.215]],
    ...[-1, 1].flatMap((n) => [
      ['box', '#ffcc3f', [0.23, 0.07, 0.09], [n * 0.41, 0.94, 0]],
      ['box', '#ffcc3f', [0.08, 0.24, 0.09], [n * 0.49, 0.84, 0]],
      ['box', '#e99c26', [0.22, 0.07, 0.09], [n * 0.4, 0.73, 0]],
    ]),
  ],
}

export const PROP_SHAPES = {
  box: new BoxGeometry(1, 1, 1),
  ball: new SphereGeometry(1, 20, 14),
  tube: new CylinderGeometry(1, 1, 1, 20),
}

export const buildProp = (n) => {
  const e = new Group()
  for (const [t, i, s, r] of PROPS[n] ?? []) {
    const a = new Mesh(PROP_SHAPES[t], new MeshStandardMaterial({ color: i, roughness: 0.6 }))
    a.scale.set(...s)
    a.position.set(...r)
    a.castShadow = true
    a.receiveShadow = true
    e.add(a)
  }
  return e
}
