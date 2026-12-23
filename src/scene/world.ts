import * as THREE from 'three'
import type { Mood } from './worlds'

export interface World {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  /** 매 프레임 호출될 콜백 등록 */
  onFrame: (fn: (dt: number) => void) => void
  /** 월드 좌표를 화면 픽셀 좌표로 투영 (이름표 붙일 때 사용) */
  project: (v: THREE.Vector3) => { x: number; y: number; visible: boolean }
  /** 하늘, 안개, 조명을 세계관에 맞춘다. 좁은 방에서는 가운데 빛을 줄인다 */
  setMood: (m: Mood, small?: boolean) => void
  start: () => void
  /** 3D 공간에서 나가면 그리기를 멈춘다 */
  stop: () => void
}

/** 화면의 몇 픽셀을 한 점으로 그릴지. 폰은 화면이 작아서 덜 뭉갠다 */
const PIXEL = { pc: 2, phone: 1.5 }

export const createWorld = (mount: HTMLElement): World => {
  const scene = new THREE.Scene()

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200)
  camera.position.set(0, 12, 14)

  // 폰에서는 해상도와 그림자 품질을 낮춘다 (3x 디스플레이를 그대로 그리면 프레임이 떨어짐)
  const mobile = matchMedia('(hover: none)').matches || innerWidth < 860

  // 시안의 픽셀 느낌을 내려고 작게 그린 뒤 또렷하게 키운다 (style: image-rendering). 폰에서도 가볍다
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
  renderer.setPixelRatio(1 / (mobile ? PIXEL.phone : PIXEL.pc))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = mobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap
  mount.appendChild(renderer.domElement)

  const air = new THREE.HemisphereLight('#ffffff', '#000000', 1)
  scene.add(air)

  const key = new THREE.DirectionalLight('#ffffff', 1)
  key.castShadow = true
  key.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024)
  key.shadow.camera.left = -18
  key.shadow.camera.right = 18
  key.shadow.camera.top = 18
  key.shadow.camera.bottom = -18
  key.shadow.bias = -0.0005
  key.shadow.normalBias = 0.05
  scene.add(key)

  const core = new THREE.PointLight('#ffffff', 1, 22, 2)
  core.position.set(0, 5.2, 1.5)
  scene.add(core)

  const setMood = (m: Mood, small = false) => {
    scene.background = new THREE.Color(m.sky)
    scene.fog = new THREE.Fog(m.sky, ...m.fog)
    air.color.set(m.air[0])
    air.groundColor.set(m.air[1])
    air.intensity = m.air[2]
    key.color.set(m.sun[0])
    key.intensity = m.sun[1]
    key.position.set(...m.sun[2])
    core.color.set(m.core[0])
    core.intensity = m.core[1] * (small ? 0.16 : 1)
  }

  const resize = () => {
    const w = mount.clientWidth || innerWidth
    const h = mount.clientHeight || innerHeight
    camera.aspect = w / h
    // 세로 화면에서는 좌우가 너무 잘리지 않게 넓게 본다
    camera.fov = camera.aspect < 0.8 ? 58 : 45
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
  }
  resize()
  addEventListener('resize', resize)

  const frameFns: ((dt: number) => void)[] = []
  const clock = new THREE.Clock()
  let running = false

  const loop = () => {
    const dt = Math.min(clock.getDelta(), 0.05)
    for (const fn of frameFns) fn(dt)
    renderer.render(scene, camera)
  }

  const project = (v: THREE.Vector3) => {
    const p = v.clone().project(camera)
    return {
      x: (p.x * 0.5 + 0.5) * renderer.domElement.clientWidth,
      y: (-p.y * 0.5 + 0.5) * renderer.domElement.clientHeight,
      visible: p.z < 1,
    }
  }

  return {
    scene,
    camera,
    renderer,
    onFrame: (fn) => frameFns.push(fn),
    project,
    setMood,
    start: () => {
      if (running) return
      running = true
      clock.getDelta()
      renderer.setAnimationLoop(loop)
    },
    stop: () => {
      running = false
      renderer.setAnimationLoop(null)
    },
  }
}
