import * as THREE from 'three'

/**
 * 방에 놓는 물건의 모양. 지금은 상자 · 공 · 원통을 쌓은 임시 모양이다.
 * 디자인이 나오면 이 표를 바꾸거나 buildShape()에서 모델 파일을 돌려주면 된다. id는 core/growth.ts의 ITEMS와 같다.
 */
type V3 = [number, number, number]
type Part = [shape: 'box' | 'ball' | 'tube', color: string, size: V3, at: V3]

/** 발밑 고리 색 */
export const COLORS: Record<string, string> = { sky: '#8ad4ff', peach: '#ffc2a1', violet: '#b08bff', gold: '#ffd23f' }

const SHAPES: Record<string, Part[]> = {
  // 놓는 것: 바닥 한가운데가 (0, 0, 0), 한 칸은 1.6
  desk: [['box', '#8a6a4a', [1.4, 0.1, 0.8], [0, 0.75, 0]], ['box', '#6b5138', [0.1, 0.75, 0.7], [-0.6, 0.37, 0]], ['box', '#6b5138', [0.1, 0.75, 0.7], [0.6, 0.37, 0]]],
  plant: [['tube', '#b5683f', [0.25, 0.4, 0.25], [0, 0.2, 0]], ['ball', '#4fae6a', [0.42, 0.5, 0.42], [0, 0.8, 0]]],
  chair: [['box', '#3f5f8a', [0.6, 0.1, 0.6], [0, 0.45, 0]], ['box', '#3f5f8a', [0.6, 0.7, 0.1], [0, 0.8, -0.27]], ['tube', '#20242f', [0.08, 0.45, 0.08], [0, 0.22, 0]]],
  shelf: [['box', '#6b5138', [1.3, 1.8, 0.35], [0, 0.9, -0.4]], ['box', '#ffb86b', [1.1, 0.35, 0.1], [0, 0.45, -0.22]], ['box', '#8ab4ff', [1.1, 0.35, 0.1], [0, 0.95, -0.22]], ['box', '#7cf3c4', [1.1, 0.35, 0.1], [0, 1.45, -0.22]]],
  sofa: [['box', '#7a4f8f', [1.45, 0.4, 0.8], [0, 0.3, 0]], ['box', '#8d5fa5', [1.45, 0.6, 0.2], [0, 0.7, -0.35]]],
  tank: [['box', '#20242f', [1.2, 0.6, 0.6], [0, 0.3, 0]], ['box', '#4fd3ff', [1.1, 0.6, 0.5], [0, 0.9, 0]]],
  arcade: [['box', '#d8375a', [0.8, 1.7, 0.7], [0, 0.85, -0.1]], ['box', '#7cf3c4', [0.6, 0.45, 0.04], [0, 1.25, 0.27]]],
  lamp: [['tube', '#20242f', [0.2, 0.06, 0.2], [0, 0.03, 0]], ['tube', '#8c9ab8', [0.04, 1.5, 0.04], [0, 0.8, 0]], ['ball', '#ffe9a8', [0.3, 0.3, 0.3], [0, 1.65, 0]]],
  piano: [['box', '#11141d', [1.4, 1.1, 0.5], [0, 0.55, -0.3]], ['box', '#e8edf7', [1.3, 0.06, 0.35], [0, 0.7, 0.1]]],
  stand: [['box', '#c9d2e6', [0.8, 0.9, 0.8], [0, 0.45, 0]], ['box', '#ffd23f', [0.84, 0.06, 0.84], [0, 0.9, 0]]],
  carpet: [['box', '#c22a4a', [1.55, 0.03, 1.55], [0, 0.03, 0]]],
  trophy: [['box', '#2a3142', [0.5, 0.2, 0.5], [0, 0.1, 0]], ['tube', '#ffd23f', [0.07, 0.35, 0.07], [0, 0.37, 0]], ['ball', '#ffd23f', [0.3, 0.32, 0.3], [0, 0.78, 0]]],
}

const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  ball: new THREE.SphereGeometry(1, 20, 14),
  tube: new THREE.CylinderGeometry(1, 1, 1, 20),
}

export const buildShape = (id: string): THREE.Group => {
  const g = new THREE.Group()
  for (const [shape, color, size, at] of SHAPES[id] ?? []) {
    const mesh = new THREE.Mesh(GEO[shape], new THREE.MeshStandardMaterial({ color, roughness: 0.6 }))
    mesh.scale.set(...size)
    mesh.position.set(...at)
    mesh.castShadow = true
    mesh.receiveShadow = true
    g.add(mesh)
  }
  return g
}
