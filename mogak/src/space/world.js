import {
  Clock,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  OrthographicCamera,
  PCFShadowMap,
  PCFSoftShadowMap,
  PointLight,
  Scene,
  WebGLRenderer,
} from 'three'

export const createWorld = (n) => {
  const e = new Scene()
  const t = new OrthographicCamera(-10, 10, 10, -10, 0.1, 200)
  t.position.set(0, 12, 14)
  const i = matchMedia('(hover: none)').matches || innerWidth < 860
  const s = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
  s.setPixelRatio(1)
  s.shadowMap.enabled = true
  s.shadowMap.type = i ? PCFShadowMap : PCFSoftShadowMap
  n.appendChild(s.domElement)
  const r = new HemisphereLight('#ffffff', '#000000', 1)
  e.add(r)
  const a = new DirectionalLight('#ffffff', 1)
  a.castShadow = true
  a.shadow.mapSize.set(i ? 512 : 1024, i ? 512 : 1024)
  a.shadow.camera.left = -18
  a.shadow.camera.right = 18
  a.shadow.camera.top = 18
  a.shadow.camera.bottom = -18
  a.shadow.bias = -5e-4
  a.shadow.normalBias = 0.05
  e.add(a)
  const o = new PointLight('#ffffff', 1, 22, 2)
  o.position.set(0, 5.2, 1.5)
  e.add(o)
  const f = (A, m = false) => {
    e.background = new Color(A.sky)
    e.fog = new Fog(A.sky, ...A.fog)
    r.color.set(A.air[0])
    r.groundColor.set(A.air[1])
    r.intensity = A.air[2]
    a.color.set(A.sun[0])
    a.intensity = A.sun[1]
    a.position.set(...A.sun[2])
    o.color.set(A.core[0])
    o.intensity = A.core[1] * (m ? 0.16 : 1)
  }
  const l = () => {
    const A = n.clientWidth || innerWidth
    const m = n.clientHeight || innerHeight
    s.setSize(A, m, false)
  }
  l()
  addEventListener('resize', l)
  const c = []
  const h = new Clock()
  let p = false
  const d = () => {
    const A = Math.min(h.getDelta(), 0.05)
    for (const m of c) {
      m(A)
    }
    s.render(e, t)
  }
  return {
    scene: e,
    camera: t,
    renderer: s,
    onFrame: (A) => c.push(A),
    project: (A) => {
      const m = A.clone().project(t)
      return {
        x: (m.x * 0.5 + 0.5) * s.domElement.clientWidth,
        y: (-m.y * 0.5 + 0.5) * s.domElement.clientHeight,
        visible: Math.abs(m.z) <= 1 && Math.abs(m.x) <= 1 && Math.abs(m.y) <= 1,
      }
    },
    setMood: f,
    start: () => {
      if (!p) {
        p = true
        h.getDelta()
        s.setAnimationLoop(d)
      }
    },
    stop: () => {
      p = false
      s.setAnimationLoop(null)
    },
  }
}
