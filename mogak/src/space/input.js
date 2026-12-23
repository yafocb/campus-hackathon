export const createInput = (n) => {
  const e = new Set()
  let t = false
  const i = { x: 0, z: 0 }
  addEventListener('keydown', (a) => {
    if (!(
      !n() ||
      a.isComposing ||
      a.metaKey ||
      a.altKey ||
      a.ctrlKey ||
      a.target?.closest?.('input, textarea, select, [contenteditable=true]')
    )) {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(a.key)) {
        a.preventDefault()
      }
      if (a.code === 'KeyE' && !a.repeat) {
        t = true
      }
      e.add(a.code)
    }
  })
  addEventListener('keyup', (a) => e.delete(a.code))
  const s = () => {
    e.clear()
    t = false
    i.x = i.z = 0
  }
  addEventListener('blur', s)
  addEventListener('focusin', (a) => {
    if (a.target?.closest?.('input, textarea, select, [contenteditable=true]')) {
      s()
    }
  })
  return {
    reset: s,
    get x() {
      let a = i.x
      if (e.has('KeyA') || e.has('ArrowLeft')) {
        a -= 1
      }
      if (e.has('KeyD') || e.has('ArrowRight')) {
        a += 1
      }
      return Math.max(-1, Math.min(1, a))
    },
    get z() {
      let a = i.z
      if (e.has('KeyW') || e.has('ArrowUp')) {
        a -= 1
      }
      if (e.has('KeyS') || e.has('ArrowDown')) {
        a += 1
      }
      return Math.max(-1, Math.min(1, a))
    },
    get run() {
      return e.has('ShiftLeft') || e.has('ShiftRight') || Math.hypot(i.x, i.z) > 0.95
    },
    consumeInteract() {
      const a = t
      t = false
      return a
    },
    attachJoystick(a) {
      i.x = i.z = 0
      const o = a.querySelector('.knob')
      let f = null
      const l = { x: 0, y: 0 }
      const c = 44
      const h = (d, v) => {
        let A = d - l.x
        let m = v - l.y
        const u = Math.hypot(A, m)
        if (u > c) {
          A = (A / u) * c
          m = (m / u) * c
        }
        o.style.transform = `translate(${A}px, ${m}px)`
        i.x = A / c
        i.z = m / c
      }
      a.addEventListener('pointerdown', (d) => {
        f = d.pointerId
        a.setPointerCapture(d.pointerId)
        const v = a.getBoundingClientRect()
        l.x = v.left + v.width / 2
        l.y = v.top + v.height / 2
        h(d.clientX, d.clientY)
      })
      a.addEventListener('pointermove', (d) => {
        if (f === d.pointerId) {
          h(d.clientX, d.clientY)
        }
      })
      const p = () => {
        f = null
        i.x = 0
        i.z = 0
        o.style.transform = 'translate(0,0)'
      }
      a.addEventListener('pointerup', p)
      a.addEventListener('pointercancel', p)
      a.addEventListener('lostpointercapture', p)
    },
  }
}
