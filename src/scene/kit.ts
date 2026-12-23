import * as THREE from 'three'

/** 방을 다시 지을 때 앞의 것을 치운다. 기본 모양은 함께 쓰므로 남긴다 */
export const dispose = (g: THREE.Object3D): void => {
  g.traverse((o) => {
    if (o instanceof THREE.Sprite) o.material.map?.dispose()
    if (o instanceof THREE.Mesh || o instanceof THREE.Sprite || o instanceof THREE.Points) (o.material as THREE.Material).dispose()
  })
}
