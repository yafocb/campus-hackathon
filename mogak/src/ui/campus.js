import { PEOPLE } from '../assets/index.js'
import { enterSpace, go, goHome, me, quest, state, suitOf } from '../state/store.js'
import { el } from './dom.js'

export const PATH = [
  [197, 202],
  [200, 225],
  [232, 321],
  [250, 353],
  [284, 370],
  [424, 370],
  [556, 370],
  [589, 356],
  [610, 317],
  [637, 225],
  [661, 202],
]

export const PATH_LENGTHS = [0]

for (let n = 1; n < PATH.length; n++) {
  PATH_LENGTHS[n] = PATH_LENGTHS[n - 1] + Math.hypot(PATH[n][0] - PATH[n - 1][0], PATH[n][1] - PATH[n - 1][1])
}

export const PATH_END = PATH_LENGTHS.at(-1)

export const PATH_START = PATH_LENGTHS[5]

export const clamp = (n, e, t) => Math.max(e, Math.min(t, n))

export const pointAt = (n) => {
  const e = Math.max(
    1,
    PATH_LENGTHS.findIndex((r) => r >= n),
  )
  const t = PATH[e - 1]
  const i = PATH[e]
  const s = (n - PATH_LENGTHS[e - 1]) / (PATH_LENGTHS[e] - PATH_LENGTHS[e - 1])
  return [t[0] + s * (i[0] - t[0]), t[1] + s * (i[1] - t[1])]
}

export let walked = PATH_START

export function leaveToCampus() {
  walked = state.place === 'room' ? 0 : PATH_END
  state.panel = null
  go('campus')
}

export function enterCampus() {
  walked = PATH_START
  go('campus')
}

export let stopLoop = () => {}

export function stopCampus() {
  stopLoop()
  stopLoop = () => {}
}

export function campusView() {
  const n = el(
    'main',
    { class: 'isles' },
    `
    <div class="atlas">
      <button title="내 방으로 이동" class="portal left" aria-label="내 방 포털">내 방</button>
      <button title="팀 작업실로 이동" class="portal right" aria-label="팀 작업실 포털">팀 작업실</button>
      <div class="traveller"><span></span><i></i></div>
    </div>
    <nav class="isle-top"><button class="frame back">← 메인 <kbd>H</kbd></button><span class="frame"><i class="ico map"></i>모각 캠퍼스</span></nav>
    <aside class="map-choice">
      <button class="frame west"><i class="ico house"></i>내 방</button>
      <button class="frame east"><i class="ico tasks"></i>팀 작업실</button>
    </aside>
    <div class="route"><div class="route-help"></div><button class="btn primary visit"></button></div>`,
  )
  const e = n.querySelector('.atlas')
  const t = n.querySelector('.traveller')
  const i = t.querySelector('i')
  const s = n.querySelector('.visit')
  const r = n.querySelector('.route-help')
  t.querySelector('span').textContent = me().name
  i.style.backgroundImage = 'url(' + PEOPLE[suitOf(me().id)] + ')'
  const a = new AbortController()
  const o = new Set()
  let f = 0
  let l = 0
  let c = null
  let h = 1
  let p = ''
  let d = 1
  let v = 0
  let A = 0
  const m = (x) => {
    if (x && !quest().startedAt) {
      r.textContent = '메인에서 프로젝트를 먼저 시작해 주세요.'
      return
    }
    state.view = 0
    enterSpace(x ? 'office' : 'room')
  }
  const u = (x) => {
    const P = x ? PATH_END : 0
    if (Math.abs(walked - P) < 18) {
      m(x)
    } else {
      c = P
    }
  }
  n.querySelectorAll('.west,.left').forEach((x) => (x.onclick = () => u(false)))
  n.querySelectorAll('.east,.right').forEach((x) => (x.onclick = () => u(true)))
  n.querySelector('.back').onclick = goHome
  s.onclick = () => m(walked >= PATH_START)
  e.onpointerdown = (x) => {
    if (x.target.closest('button')) return
    const P = (x.clientX - v) / d
    const R = (x.clientY - A) / d
    let D = Infinity
    for (let y = 0; y <= PATH_END; y += 2) {
      const [S, w] = pointAt(y)
      const b = Math.hypot(S - P, w - R)
      if (b < D) {
        D = b
        c = y
      }
    }
  }
  window.addEventListener(
    'keydown',
    (x) => {
      if (!(x.isComposing || x.altKey || x.ctrlKey || x.metaKey)) {
        if (x.code === 'KeyE' && !x.repeat) {
          s.click()
          return
        }
        if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(x.code)) {
          o.add(x.code)
          c = null
          x.preventDefault()
        }
      }
    },
    { signal: a.signal },
  )
  window.addEventListener('keyup', (x) => o.delete(x.code), { signal: a.signal })
  window.addEventListener(
    'blur',
    () => {
      o.clear()
      c = null
    },
    { signal: a.signal },
  )
  const g = (x) => {
    const P = Math.min(0.05, (x - l) / 1e3)
    l = x
    const R = (K, ve) => Number(o.has(K) || o.has(ve))
    const D = R('KeyD', 'ArrowRight') - R('KeyA', 'ArrowLeft')
    const y = R('KeyW', 'ArrowUp') - R('KeyS', 'ArrowDown')
    const S = D || y * (walked >= PATH_START ? 1 : -1)
    const w = walked
    const b = P * 170
    if (c !== null) {
      walked += clamp(c - walked, -b, b)
      if (Math.abs(walked - c) < 0.1) {
        walked = c
        c = null
      }
    } else if (S) {
      walked = y < 0 && !D && Math.abs(PATH_START - walked) < b ? PATH_START : clamp(walked + S * b, 0, PATH_END)
    }
    const I = w !== walked
    if (I) {
      h = walked < w ? -1 : 1
    }
    const [k, O] = pointAt(walked)
    const G = n.clientWidth
    const Z = n.clientHeight
    const Q = clamp((370 - O) / 168, 0, 1)
    const V = G / Z > 1.28
    d = V ? Math.max(Z / 567, Math.min(G / 850, (Z - 144) / 370)) * (1 + Q * 0.15) : Math.max(G / 850, Z / 567) * 1.06
    v = 850 * d < G ? (G - 850 * d) / 2 : clamp(G / 2 - k * d, G - 850 * d, 0)
    const N = V ? Z - 134 : Math.min(Z * 0.61, Z - (Z < 530 ? 78 : 155))
    A = clamp(N - O * d, Z - 567 * d, 0)
    e.style.transform = 'translate(' + v + 'px,' + A + 'px) scale(' + d + ')'
    const _ = clamp((O - 202) / 168, 0, 1)
    const C = clamp(0.49 + 0.135 * _, 0.44, Math.max(0.45, 1.2 / d))
    t.style.transform = 'translate(' + k + 'px,' + O + 'px) scale(' + C + ')'
    t.style.setProperty('--label-size', String(clamp(1.04 / (C * d), 0.85, 1.6)))
    i.style.transform = 'scaleX(' + h + ')'
    i.style.backgroundPosition = (-Math.floor(x / (I ? 95 : 240)) % 8) * 64 + 'px ' + (I ? -96 : 0) + 'px'
    const j =
      walked < 18
        ? '내 방 입장'
        : walked > PATH_END - 18
          ? '작업실 입장'
          : '바로 입장 · ' + (walked < PATH_START ? '내 방' : '팀 작업실')
    e.classList.toggle('at-door', walked < 42 || walked > PATH_END - 42)
    if (j !== p) {
      p = j
      s.textContent = j + '  [E]'
      r.textContent =
        walked < 18
          ? '홈 섬에 도착했어요'
          : walked > PATH_END - 18
            ? state.project.name
            : '방향키로 이동하거나 목적지를 누르세요'
    }
    f = requestAnimationFrame(g)
  }
  f = requestAnimationFrame(g)
  stopLoop = () => {
    cancelAnimationFrame(f)
    a.abort()
  }
  return n
}
