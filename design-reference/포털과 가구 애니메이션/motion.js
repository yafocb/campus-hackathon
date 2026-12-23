import * as T from 'three'
export const catalog = {
  home: ['외부 월드', '개인 공간', 0x28ffbf],
  project: ['외부 월드', '프로젝트 공간', 0xffac25],
  street: ['현대', '배너 가로등', 0xffcb62],
  lantern: ['스팀펑크', '황동 랜턴', 0xff9022],
  crystal: ['판타지', '수정 화단', 0xbf61ff],
  gear: ['스팀펑크', '맞물림 기어', 0xffaa36],
  city: ['사이버펑크', '홀로그램 도시', 0x12eaff],
  arm: ['SF펑크', '조립 로봇', 0xaffe18],
}
const pi = Math.PI,
  tau = 2 * pi,
  { sin, cos } = Math
export function createAsset(
  id,
  {
    low = false,
    reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
      .matches ?? false,
    lights = !low,
  } = {},
) {
  const [, , color] = catalog[id],
    root = new T.Group(),
    actions = [],
    mats = new Map()
  function add(parent, obj, x = 0, y = 0, z = 0) {
    parent.add(obj)
    obj.position.set(x, y, z)
    return obj
  }
  const group = (p, ...xyz) => add(p, new T.Group(), ...xyz)
  function material(c) {
    if (c.isMaterial) return c
    if (!mats.has(c))
      mats.set(
        c,
        new T.MeshStandardMaterial({
          color: c,
          flatShading: true,
          roughness: 0.6,
        }),
      )
    return mats.get(c)
  }
  const mesh = (p, g, c, ...xyz) => add(p, new T.Mesh(g, material(c)), ...xyz)
  const box = (p, c, x, y, z, w, h, d) =>
    mesh(p, new T.BoxGeometry(w, h, d), c, x, y, z)
  const cyl = (p, c, y, r, h, n = 12, r2 = r) =>
    mesh(p, new T.CylinderGeometry(r, r2, h, n), c, 0, y, 0)
  const ring = (p, c, r, t, y = 0) => {
    let o = mesh(p, new T.TorusGeometry(r, t, 6, low ? 32 : 64), c, 0, y, 0)
    o.rotation.x = pi / 2
    return o
  }
  const dark = 0x34283d,
    iron = 0x625673,
    gold = 0xf39427,
    brass = 0x974328,
    cream = 0xffda86
  const lit = (c) => new T.MeshBasicMaterial({ color: c })
  const neon = lit(color),
    white = lit(0xfffbd9)
  function glow(p, x, y, z, size, c = color, floor = false) {
    let m = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { tint: { value: new T.Color(c) }, power: { value: 1 } },
      vertexShader:
        'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;uniform vec3 tint;uniform float power;void main(){float d=length(v);gl_FragColor=vec4(tint,pow(max(0.,1.-d),2.)*power);
 #include <colorspace_fragment>
 }`,
    })
    let o = mesh(p, new T.PlaneGeometry(size, size), m, x, y, z)
    if (floor) o.rotation.x = -pi / 2
    actions.push(
      (a, s) =>
        (m.uniforms.power.value =
          (floor ? 0.6 : 0.38) + 0.21 * s + 0.1 * sin(3 * a)),
    )
    return o
  }
  const portal = id === 'home' || id === 'project'
  glow(root, 0, 0.014, 0, portal ? 3.75 : 3.4, color, true)
  let lamp = lights
    ? add(root, new T.PointLight(color, 1, 4, 2), 0, 1, 0.58)
    : null
  if (lamp)
    actions.push(
      (a, s) =>
        (lamp.intensity =
          (portal ? 2 : 1) * (0.85 + s * 0.8 + 0.16 * sin(a * 3))),
    )
  function star(p, x, y, z, r, c = white) {
    let shape = new T.Shape()
    for (let i = 0; i < 8; i++) {
      let b = (i * pi) / 4,
        l = i % 2 ? r * 0.24 : r
      shape[i ? 'lineTo' : 'moveTo'](cos(b) * l, sin(b) * l)
    }
    return mesh(p, new T.ShapeGeometry(shape), c, x, y, z)
  }
  if (portal) {
    const frame = group(root, 0, 1.77, 0)
    frame.scale.y = 1.52
    const vortex = new T.ShaderMaterial({
      uniforms: {
        phase: { value: 0 },
        state: { value: 0 },
        tint: { value: new T.Color(color) },
      },
      side: T.DoubleSide,
      vertexShader:
        'varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;uniform vec3 tint;uniform float phase,state;
 void main(){float r=length(v),b=atan(v.y,v.x),a=b*2.+r*7.-phase*2.;
 float w=.5+.5*cos(a+.23*sin(phase*3.+r*10.));
 float f=pow(w,14.)+.35*pow(.5+.5*cos(a*2.-.8),25.);
 float rays=f*smoothstep(.09,.52,r)*(1.-smoothstep(.65,1.,r));
 float edge=exp(-abs(r-.99)*18.);
 vec3 col=vec3(.004,.003,.013)+tint*(.018+.05*w+.45*edge+rays*(.74+state*.4)+(.07+.26*state)*exp(-r*5.));
 col+=vec3(.75)*pow(rays,4.)*(.25+state*.26);
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
 }`,
    })
    mesh(frame, new T.CircleGeometry(1.05, 64), vortex)
    for (let [r, t, c] of [
      [1.09, 0.058, id === 'home' ? 0x146962 : brass],
      [1.045, 0.022, white],
      [1.14, 0.012, neon],
      [0.994, 0.009, neon],
    ])
      ring(frame, c, r, t).rotation.x = 0
    for (let i = 0; i < 4; i++) {
      let b = (i * pi) / 2,
        x = 1.085 * cos(b),
        y = 1.085 * sin(b)
      star(frame, x, y, 0.08, 0.205, neon)
      star(frame, x, y, 0.09, 0.146)
      glow(frame, x, y, 0.07, 0.92)
    }
    const wheel = group(frame, 0, 0, 0.04)
    for (let i = 0; i < 24; i++) {
      let g = group(wheel)
      g.rotation.z = (i * tau) / 24
      if (i % 3 === 0) {
        let d = box(g, neon, 0, 0.873, 0, 0.073, 0.073, 0.02)
        d.rotation.z = pi / 4
        star(g, 0, 0.87, 0.02, 0.089)
      } else box(g, neon, 0, 0.88, 0, 0.072, 0.014, 0.02)
    }
    let ground = group(root, 0, 0.03, 0.23)
    ground.scale.z = 0.68
    ring(ground, neon, 1.15, 0.016)
    ring(ground, white, 1.07, 0.009)
    let pulse = ring(ground, neon, 0.8, 0.012)
    for (let i = 0; i < (low ? 6 : 24); i++) {
      let b = i * 2.399,
        o = star(
          root,
          0,
          0,
          0.18,
          0.025 + (0.032 * (i % 4)) / 3,
          i % 2 ? white : neon,
        )
      actions.push((a, s) => {
        let k = (i * 0.618 + a / tau) % 1
        o.position.x = (i % 3 ? 1.23 : 0.6) * cos(b) + 0.1 * sin(a * 2 + b)
        o.position.y = 0.09 + k * 3.55
        o.scale.setScalar(sin(k * pi) * (0.72 + s * 0.5))
      })
    }
    actions.push((a, s) => {
      wheel.rotation.z = -a
      vortex.uniforms.phase.value = a * (id === 'home' ? 1 : -1)
      vortex.uniforms.state.value = s
      pulse.scale.setScalar(0.86 + 0.23 * sin(a * 2) + 0.24 * s)
    })
  } else if (id === 'street' || id === 'lantern') {
    let tall = id === 'street',
      h = tall ? 2.48 : 1.26,
      C = tall ? iron : gold
    cyl(root, dark, 0.11, tall ? 0.36 : 0.68, 0.22)
    cyl(root, C, 0.25, tall ? 0.28 : 0.62, 0.12)
    if (tall) {
      cyl(root, dark, 1.29, 0.085, 2)
      box(root, dark, -0.42, 2.01, 0, 1, 0.07, 0.08)
      let flag = group(root, -0.5, 1.98, 0)
      box(flag, 0x37b693, 0, -0.46, 0, 0.64, 0.92, 0.06)
      star(flag, 0, -0.48, 0.04, 0.21)
      actions.push((a) => (flag.rotation.x = 0.16 * sin(a * 2)))
    } else {
      for (let i of [-1, 1]) {
        box(root, brass, i * 0.57, 1.14, 0, 0.085, 1.57, 0.12)
        box(root, gold, i * 0.57, 1.14, 0, 0.115, 0.16, 0.15)
      }
      for (let y of [0.56, 1.49]) ring(root, gold, 0.53, 0.048, y)
      ring(root, gold, 0.32, 0.06, 2.34).rotation.x = 0
    }
    if (!tall) {
      cyl(root, brass, 0.69, 0.51, 0.19)
      cyl(root, gold, 0.81, 0.39, 0.1)
      for (let x of [-0.34, 0.34])
        box(root, gold, x, 1.21, 0.34, 0.052, 0.89, 0.062)
    }
    let head = group(root, 0, h, 0)
    cyl(head, C, -0.28, 0.49, 0.15, 10, 0.32)
    cyl(head, neon, 0, 0.46, 0.47, 10, 0.39)
    cyl(head, C, 0.32, 0.21, 0.23, 10, 0.58)
    cyl(head, dark, 0.22, 0.59, 0.07)
    cyl(head, cream, 0.48, 0.11, 0.12)
    let flame = mesh(root, new T.OctahedronGeometry(0.22), white, 0, h, 0.47)
    glow(root, 0, h, 0.65, 1.65)
    actions.push((a, s) => {
      flame.scale.y = 0.81 + 0.25 * sin(5 * a) + 0.18 * sin(9 * a) + 0.22 * s
      neon.color.set(color).multiplyScalar(0.66 + 0.12 * sin(5 * a) + 0.25 * s)
    })
  } else if (id === 'crystal') {
    box(root, iron, 0, 0.22, 0, 1.83, 0.44, 1.44)
    for (let x of [-0.66, 0, 0.66])
      for (let z of [-0.69, 0.69])
        box(root, 0xd89b85, x, 0.42, z, 0.62, 0.27, 0.27)
    for (let i = -1; i <= 1; i++) {
      let g = group(root, i * 0.48, 0.48, i === 0 ? -0.22 : 0.14)
      g.rotation.z = -i * 0.43
      let c = new T.MeshStandardMaterial({
        color: 0x9134e9,
        emissive: color,
        flatShading: true,
      })
      cyl(g, c, 0.69, 0.31, 1.24, 5, 0.18)
      cyl(g, 0xe496ff, 1.55, 0, 0.5, 5, 0.31)
      let spark = star(g, 0.08, 1.31, 0.31, 0.2)
      glow(g, 0, 1, 0.35, 1.63)
      actions.push((a, s) => {
        g.position.y = 0.48 + 0.08 * sin(a * 2 + i) + 0.1 * s
        g.scale.y = i ? 0.72 : 1.16
        c.emissiveIntensity = 0.25 + 0.23 * sin(3 * a + i) + s * 0.19
        spark.scale.setScalar(0.66 + 0.5 * sin(a * 3 + i))
      })
    }
    for (let i of [-1, 1])
      for (let j = 0; j < 4; j++)
        box(
          root,
          j % 2 ? 0x85ac20 : 0xc3db3d,
          i * (0.97 - 0.1 * j),
          0.58 - j * 0.07,
          0.48 + j * 0.12,
          0.21,
          0.22,
          0.23,
        )
  } else if (id === 'gear') {
    box(root, dark, 0, 0.15, 0, 2.46, 0.3, 0.73)
    for (let i of [0, 1]) {
      let x = i ? 0.68 : -0.47,
        r = i ? 0.46 : 0.69,
        n = i ? 8 : 12,
        c = i ? iron : gold
      box(root, brass, x, 0.61, -0.17, 0.26, 1, 0.3)
      let g = group(root, x, 1.07, 0.09)
      ring(g, c, r - 0.115, 0.124).rotation.x = 0
      for (let j = 0; j < n; j++) {
        let q = group(g)
        q.rotation.z = (tau * j) / n
        box(q, c, 0, r, 0, 0.15, 0.2, 0.23)
        if (j % 2 === 0) box(q, c, 0, r * 0.4, 0, 0.1, r * 0.68, 0.12)
      }
      cyl(g, brass, 0, 0.21, 0.34).rotation.x = pi / 2
      mesh(g, new T.OctahedronGeometry(0.12), neon, 0, 0, 0.18)
      actions.push((a) => (g.rotation.z = i ? -3 * a + pi / 8 : 2 * a))
    }
  } else if (id === 'city') {
    cyl(root, dark, 0.24, 1.12, 0.48)
    cyl(root, iron, 0.49, 0.93, 0.09)
    for (let y of [0.17, 0.36]) ring(root, lit(0xff169e), 1.1, 0.034, y)
    ring(root, neon, 0.84, 0.027, 0.55)
    let town = group(root, 0, 0.61, 0)
    for (let i = 0; i < 13; i++) {
      let x = 0.38 * ((i % 4) - 1.5),
        z = 0.35 * (Math.floor(i / 4) - 1),
        h = 0.46 + 0.51 * (1 + sin(i * 34))
      if (i === 12) {
        x = 0
        z = 0
        h = 2
      }
      let b = box(
        town,
        new T.MeshBasicMaterial({
          color: 0x0276b9,
          transparent: true,
          opacity: 0.7,
        }),
        x,
        h / 2,
        z,
        0.22,
        h,
        0.22,
      )
      b.add(
        new T.LineSegments(
          new T.EdgesGeometry(b.geometry),
          new T.LineBasicMaterial({ color }),
        ),
      )
      for (let j = 1; j < h * 4; j++)
        box(b, neon, 0, j * 0.25 - h / 2, 0.115, 0.13, 0.04, 0.01)
    }
    let scan = ring(root, neon, 1, 0.017)
    glow(root, 0, 1, 0.69, 2.5)
    actions.push((a, s) => {
      town.rotation.y = a
      town.scale.y = 0.72 + 0.13 * s + 0.06 * sin(2 * a)
      scan.position.y = 1.35 + 0.64 * sin(a * 2)
    })
  } else {
    cyl(root, dark, 0.15, 0.98, 0.3)
    cyl(root, gold, 0.38, 0.69, 0.2)
    ring(root, neon, 0.93, 0.022, 0.28)
    for (let i of [-1, 1]) box(root, iron, i * 0.61, 0.37, 0, 0.14, 0.17, 0.42)
    let joint = (p, x, y, len) => {
      let g = group(p, x, y, 0)
      box(g, gold, 0, len / 2, 0, 0.36, len, 0.37)
      box(g, cream, 0, len / 2, 0.19, 0.14, len * 0.62, 0.025)
      cyl(g, iron, 0, 0.286, 0.5).rotation.x = pi / 2
      mesh(g, new T.OctahedronGeometry(0.142), neon, 0, 0, 0.26)
      return g
    }
    let base = joint(root, 0.24, 0.63, 1.32),
      elbow = joint(base, 0, 1.32, 1.23),
      hand = joint(elbow, 0, 1.23, 0.38)
    for (let i of [-1, 1]) {
      let finger = group(hand, i * 0.15, 0.36, 0)
      box(finger, iron, 0, 0.18, 0, 0.11, 0.4, 0.19)
      box(finger, dark, -i * 0.05, 0.39, 0, 0.21, 0.12, 0.18)
      actions.push(
        (a, s) =>
          (finger.rotation.z = i * (0.19 + 0.24 * sin(2 * a) + 0.09 * s)),
      )
    }
    actions.push((a, s) => {
      base.rotation.z = -0.38 + 0.12 * sin(a)
      elbow.rotation.z = 1.86 + 0.25 * sin(a) - 0.08 * s
      hand.rotation.z = pi - base.rotation.z - elbow.rotation.z
    })
  }
  let last,
    phase = 0,
    state = 0
  function update(seconds, mode = 'idle') {
    let target = { idle: 0, near: 1, active: 2 }[mode]
    if (target === undefined) throw Error('Unknown state')
    let dt = last === undefined ? 0 : Math.max(0, seconds - last)
    last = seconds
    state =
      reduced || !dt ? target : target + (state - target) * Math.exp(-6 * dt)
    phase = reduced ? 0 : (phase + ((dt * tau) / 6) * (1 + state * 0.5)) % tau
    for (let fn of actions) fn(phase, state)
  }
  update(0)
  return {
    root,
    update,
    dispose() {
      root.removeFromParent()
      root.traverse((o) => {
        o.geometry?.dispose()
        o.material?.dispose()
      })
    },
  }
}
