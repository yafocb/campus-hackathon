import './assets/pixelroborobo.css'
import * as T from 'three'
import { Rig, type Motion } from './scene/rig'
import { catalog, resolve } from './scene/wardrobe'

const canvas = document.querySelector('canvas')!
const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
const scene = new T.Scene()
const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 20)
const sun = new T.DirectionalLight(0xfff5df, 2)
sun.position.set(3, 6, 5)
const stand = new T.Mesh(
  new T.CylinderGeometry(0.76, 0.8, 0.09, 48),
  new T.MeshStandardMaterial({ color: 0x465578 }),
)
stand.position.y = -0.047
const rim = new T.Mesh(new T.RingGeometry(0.69, 0.7, 64), new T.MeshBasicMaterial({ color: 0x7cf3c4 }))
rim.rotation.x = -Math.PI / 2
const rig = new Rig()
scene.add(rig.root, stand, rim, sun, new T.HemisphereLight(0xffffff, 0xb5c7ff, 2))
const preset = document.querySelector<HTMLSelectElement>('#preset')!
const motion = document.querySelector<HTMLSelectElement>('#motion')!
const turn = document.querySelector<HTMLInputElement>('#turn')!
const angle = document.querySelector<HTMLInputElement>('#angle')!
const status = document.querySelector('output')!
const save = document.querySelector('button')!
for (const [id, label] of Object.entries({
  idle: '대기',
  walk: '걷기',
  run: '달리기',
  wave: '인사',
  work: '작업',
  complete: '완료',
}))
  motion.add(new Option(label, id))

new ResizeObserver(() => {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  renderer.setSize(w, h, false)
  const y = Math.max(1.03, (0.87 * h) / w)
  camera.top = y
  camera.bottom = -y
  camera.right = (y * w) / h
  camera.left = -camera.right
  camera.updateProjectionMatrix()
}).observe(canvas)
const clock = new T.Clock()
renderer.setAnimationLoop(() => {
  const el = T.MathUtils.degToRad(+angle.value)
  const d = 4 * Math.cos(el)
  camera.position.set(d, 0.68 + Math.SQRT2 * 4 * Math.sin(el), d)
  camera.lookAt(0, 0.68, 0)
  rig.update(
    Math.min(0.06, clock.getDelta()),
    motion.value as Motion,
    Math.PI / 4 + T.MathUtils.degToRad(+turn.value),
  )
  renderer.render(scene, camera)
})

async function start() {
  const c = await catalog()
  const controls = new Map<string, HTMLSelectElement>()
  let ids: string[] = []
  let revision = 0
  async function show(next: string[]) {
    const token = ++revision
    const parts = resolve(c, next)
    ids = parts.map((p) => p.id)
    controls.forEach((el, slot) => (el.value = parts.find((p) => p.slot === slot)?.id ?? ''))
    status.value = '조립 중…'
    save.disabled = true
    try {
      await rig.dress(ids)
      if (token === revision) {
        status.value = parts.length + '개 파츠'
        save.disabled = !parts.length
      }
    } catch {
      if (token === revision) status.value = '파츠를 불러오지 못했습니다.'
    }
  }
  for (const slot of new Set(c.parts.map((p) => p.slot))) {
    const label = document.createElement('label')
    label.textContent = slot
    const el = document.createElement('select')
    el.add(new Option('없음', ''))
    for (const part of c.parts.filter((p) => p.slot === slot)) el.add(new Option(part.id, part.id))
    el.onchange = () =>
      show(
        [...ids.filter((id) => el.value || c.parts.find((p) => p.id === id)?.slot !== slot), el.value].filter(
          Boolean,
        ),
      )
    label.append(el)
    controls.set(slot, el)
    document.querySelector('#slots')!.append(label)
  }
  c.presets.forEach((p) => preset.add(new Option(p.id, p.id)))
  preset.selectedIndex = 2
  preset.onchange = () => show(c.presets[preset.selectedIndex].layers)
  save.onclick = () => {
    localStorage.setItem('teamquest.outfit', JSON.stringify(ids))
    status.value = '저장했습니다. 작업실을 다시 열면 적용됩니다.'
  }
  await show(c.presets[2].layers)
}
start().catch(() => (status.value = '카탈로그를 확인하세요.'))
