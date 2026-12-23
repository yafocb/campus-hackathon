import * as THREE from 'three'

/** 다시 지을 때 앞의 것을 치운다 (텍스처·재질·버퍼를 해제한다) */
export const dispose = (g: THREE.Object3D): void => {
  g.traverse((o) => {
    if (o instanceof THREE.Sprite) o.material.map?.dispose()
    if (o instanceof THREE.Mesh || o instanceof THREE.Sprite || o instanceof THREE.Points) (o.material as THREE.Material).dispose()
    if (o instanceof THREE.InstancedMesh) o.dispose()
  })
}
