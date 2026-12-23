/** 키보드(WASD/화살표) + 모바일 가상 조이스틱 입력을 하나의 벡터로 모은다. */
export interface Input {
  /** -1~1 */
  x: number
  z: number
  /** Shift를 누르거나 조이스틱을 끝까지 밀면 달리기 */
  run: boolean
  /** 상호작용 키(E / 조이스틱 탭)가 눌린 프레임인지 */
  consumeInteract: () => boolean
  /** 눌린 키와 조이스틱 상태를 모두 비운다 (장소를 옮기거나 패널을 열 때) */
  reset: () => void
  attachJoystick: (el: HTMLElement) => void
}

/** 글을 쓰거나 값을 고르는 중인 요소 */
const TYPING = 'input, textarea, select, [contenteditable=true]'

/** active가 주어지면 그 함수가 false를 돌려줄 때(화면 밖·패널 열림) 키 입력을 받지 않는다 */
export const createInput = (active: () => boolean = () => true): Input => {
  const keys = new Set<string>()
  let interact = false
  const stick = { x: 0, z: 0 }

  addEventListener('keydown', (e) => {
    // 활성 상태가 아니거나, 조합키/한글 입력/입력창 안이면 무시한다
    if (!active() || e.isComposing || e.metaKey || e.altKey || e.ctrlKey || (e.target as HTMLElement | null)?.closest?.(TYPING)) return
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault()
    // 글자가 아니라 자판 위치로 읽는다. 한글 입력 상태에서도 WASD가 움직이게
    if (e.code === 'KeyE' && !e.repeat) interact = true
    keys.add(e.code)
  })
  addEventListener('keyup', (e) => keys.delete(e.code))

  const reset = () => {
    keys.clear()
    interact = false
    stick.x = stick.z = 0
  }
  addEventListener('blur', reset)
  // 입력창으로 포커스가 옮겨가면 눌려 있던 이동 키를 비워 캐릭터를 멈춘다
  addEventListener('focusin', (e) => {
    if ((e.target as HTMLElement | null)?.closest?.(TYPING)) reset()
  })

  return {
    reset,
    get x() {
      let v = stick.x
      if (keys.has('KeyA') || keys.has('ArrowLeft')) v -= 1
      if (keys.has('KeyD') || keys.has('ArrowRight')) v += 1
      return Math.max(-1, Math.min(1, v))
    },
    get z() {
      let v = stick.z
      if (keys.has('KeyW') || keys.has('ArrowUp')) v -= 1
      if (keys.has('KeyS') || keys.has('ArrowDown')) v += 1
      return Math.max(-1, Math.min(1, v))
    },
    get run() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(stick.x, stick.z) > 0.95
    },
    consumeInteract() {
      const was = interact
      interact = false
      return was
    },
    attachJoystick(el) {
      stick.x = stick.z = 0
      const knob = el.querySelector<HTMLElement>('.knob')!
      let id: number | null = null
      const center = { x: 0, y: 0 }
      const radius = 44

      const set = (cx: number, cy: number) => {
        let dx = cx - center.x
        let dy = cy - center.y
        const len = Math.hypot(dx, dy)
        if (len > radius) {
          dx = (dx / len) * radius
          dy = (dy / len) * radius
        }
        knob.style.transform = `translate(${dx}px, ${dy}px)`
        stick.x = dx / radius
        stick.z = dy / radius
      }

      el.addEventListener('pointerdown', (e) => {
        id = e.pointerId
        el.setPointerCapture(e.pointerId)
        const r = el.getBoundingClientRect()
        center.x = r.left + r.width / 2
        center.y = r.top + r.height / 2
        set(e.clientX, e.clientY)
      })
      el.addEventListener('pointermove', (e) => {
        if (id === e.pointerId) set(e.clientX, e.clientY)
      })
      const end = () => {
        id = null
        stick.x = 0
        stick.z = 0
        knob.style.transform = 'translate(0,0)'
      }
      el.addEventListener('pointerup', end)
      el.addEventListener('pointercancel', end)
      el.addEventListener('lostpointercapture', end)
    },
  }
}
