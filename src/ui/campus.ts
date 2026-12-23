import { h } from './dom'
import { startCampusMotion } from './campusMotion'
import { startCampusSea } from './campusSea'
import { dollIn } from '../core/doll'
import { dollSheetUrl } from '../scene/doll'
import { lookFor, suitOf } from '../state/growth'
import { enterSpace, go, goHome, joined, me, state } from '../state/store'
import astro from '../assets/people/astro.webp'
import cat from '../assets/people/cat.webp'
import cyborg from '../assets/people/cyborg.webp'
import elf from '../assets/people/elf.webp'
import hoodie from '../assets/people/hoodie.webp'
import mechanic from '../assets/people/mechanic.webp'
import neon from '../assets/people/neon.webp'
import pilot from '../assets/people/pilot.webp'
import varsity from '../assets/people/varsity.webp'
import witch from '../assets/people/witch.webp'

/** 캐릭터 동작 그림(2D). 홈 섬에서는 걷기/대기 두 줄만 쓴다. id는 core/growth.ts의 옷 id와 같다 */
const SHEETS: Record<string, string> = { astro, cat, cyborg, elf, hoodie, mechanic, neon, pilot, varsity, witch }

/**
 * 홈 섬(캠퍼스 지도) 위를 걷는 길. 850×567 지도 그림(public/campus/atlas.webp) 기준 픽셀 좌표다.
 * 왼쪽 끝(거리 0)이 내 방 문, 오른쪽 끝(거리 TOTAL)이 팀 작업실 문, 가운데(MID)가 광장이다.
 */
const PATH: [number, number][] = [
  [197, 202], [200, 225], [232, 321], [250, 353], [284, 370],
  [424, 370], [556, 370], [589, 356], [610, 317], [637, 225], [661, 202],
]
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

/** 각 분기점까지의 누적 거리 */
const CUM = [0]
for (let i = 1; i < PATH.length; i++) {
  CUM[i] = CUM[i - 1] + Math.hypot(PATH[i][0] - PATH[i - 1][0], PATH[i][1] - PATH[i - 1][1])
}
const TOTAL = CUM[CUM.length - 1]
/** 광장(가운데) 지점의 거리. 세로 조작의 방향 기준이 된다 */
const MID = CUM[5]

/** 길 위 거리 n 지점의 지도 좌표 */
const at = (n: number): [number, number] => {
  const seg = Math.max(1, CUM.findIndex((c) => c >= n))
  const a = PATH[seg - 1]
  const b = PATH[seg]
  const t = (n - CUM[seg - 1]) / (CUM[seg] - CUM[seg - 1])
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
}

/** 지금 여행자(traveller)가 길 위에서 서 있는 거리. 화면을 다시 그려도 유지된다 */
let dist = MID

/** 이전 홈 섬 화면의 애니메이션/입력을 정리한다. main의 render가 매번 먼저 부른다 */
export let cleanupCampus = () => {}

/** 대시보드에서 홈 섬으로 들어간다. 광장 가운데에서 시작한다 */
export const enterCampus = () => {
  dist = MID
  go('campus')
}

/** 3D 공간에서 나와 홈 섬으로 돌아온다. 방금 나온 문 앞에서 시작한다 */
export const backToCampus = () => {
  dist = state.place === 'room' ? 0 : TOTAL
  state.panel = null
  go('campus')
}

export const renderCampus = (): HTMLElement => {
  const main = h(
    'main',
    { class: 'isles', 'aria-label': '모각 캠퍼스 지도' },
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

  const atlas = main.querySelector<HTMLElement>('.atlas')!
  // 넓은 화면에서 지도 양옆을 메울 먼 수면 바탕. .isles 맨 뒤(지도 뒤)에 깐다
  const seaBg = h('div', { class: 'sea-bg', 'aria-hidden': 'true' })
  main.insertBefore(seaBg, main.firstChild)
  const stopMotion = startCampusMotion(atlas)
  // 바다 층은 campusMotion보다 먼저가 아니라 나중에 얹어 .atlas의 첫 자식(맨 아래)이 되게 한다
  const sea = startCampusSea(atlas, seaBg)
  // 지도 그림을 마스크 가능한 맨 아래 층으로 분리한다(양끝 14칸을 풀어도 버튼·캐릭터에는 안 걸리게)
  const mapLayer = h('div', { class: 'atlas-map', 'aria-hidden': 'true' })
  atlas.insertBefore(mapLayer, atlas.firstChild)
  const traveller = main.querySelector<HTMLElement>('.traveller')!
  const sprite = traveller.querySelector<HTMLElement>('i')!
  const visit = main.querySelector<HTMLButtonElement>('.visit')!
  const help = main.querySelector<HTMLElement>('.route-help')!
  traveller.querySelector('span')!.textContent = me().name
  // 꾸민 차림이면 파츠를 겹친 시트로 바꾼다. 준비될 때까지는 원래 옷 그림을 보여 준다
  sprite.style.backgroundImage = `url(${SHEETS[suitOf(me().id)] ?? varsity})`
  const dollIds = dollIn(lookFor(me().id))
  if (dollIds) void dollSheetUrl(dollIds).then((u) => (sprite.style.backgroundImage = `url(${u})`)).catch(() => {})

  /** 자판이 없는 기기에는 방향키와 E를 안내하지 않는다 */
  const touch = matchMedia('(hover: none)').matches
  const stop = new AbortController()
  const keys = new Set<string>()
  // raf id, 직전 시각, 목표 거리, 바라보는 쪽, 직전 안내문, 지도 배율/이동량
  let raf = 0
  let lastT = 0
  let target: number | null = null
  let face = 1
  let lastLabel = ''
  let scale = 1
  let offX = 0
  let offY = 0
  // 먼 수면 바탕을 다시 맞출 기준값. 지도 배율/이동이 바뀔 때만 갱신한다
  let bgScale = -1
  let bgOffX = NaN
  let bgOffY = NaN

  /** 공간으로 들어간다. toOffice=true면 팀 작업실, false면 내 방 */
  const enter = (toOffice: boolean) => {
    if (toOffice && !joined()) {
      help.textContent = '메인에서 프로젝트를 먼저 시작해 주세요.'
      return
    }
    state.view = 0
    enterSpace(toOffice ? 'office' : 'room')
  }

  /** 포털/목적지 버튼: 문 가까이면 바로 들어가고, 멀면 그 문으로 걸어간다 */
  const toward = (toOffice: boolean) => {
    const dest = toOffice ? TOTAL : 0
    if (Math.abs(dist - dest) < 18) enter(toOffice)
    else target = dest
  }

  main.querySelectorAll<HTMLElement>('.west,.left').forEach((b) => (b.onclick = () => toward(false)))
  main.querySelectorAll<HTMLElement>('.east,.right').forEach((b) => (b.onclick = () => toward(true)))
  main.querySelector<HTMLButtonElement>('.back')!.onclick = goHome
  visit.onclick = () => enter(dist >= MID)

  // 지도를 누르면 그 지점으로 걸어간다
  atlas.onpointerdown = (e) => {
    if ((e.target as HTMLElement).closest('button')) return
    const px = (e.clientX - offX) / scale
    const py = (e.clientY - offY) / scale
    let best = Infinity
    for (let n = 0; n <= TOTAL; n += 2) {
      const [x, y] = at(n)
      const d = Math.hypot(x - px, y - py)
      if (d < best) {
        best = d
        target = n
      }
    }
  }

  const MOVE = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'KeyW', 'KeyA', 'KeyS', 'KeyD']
  addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.code === 'KeyE' && !e.repeat) {
        visit.click()
        return
      }
      if (MOVE.includes(e.code)) {
        keys.add(e.code)
        target = null
        e.preventDefault()
      }
    },
    { signal: stop.signal },
  )
  addEventListener('keyup', (e) => keys.delete(e.code), { signal: stop.signal })
  addEventListener('blur', () => {
    keys.clear()
    target = null
  }, { signal: stop.signal })

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - lastT) / 1000)
    lastT = now
    const on = (a: string, b: string) => Number(keys.has(a) || keys.has(b))
    const dx = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft')
    const dy = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown')
    // 세로키는 어느 쪽 반인지에 따라 길을 따라 앞/뒤로 간다
    const drive = dx || dy * (dist >= MID ? 1 : -1)
    const prev = dist
    const step = dt * 170
    if (target !== null) {
      dist += clamp(target - dist, -step, step)
      if (Math.abs(dist - target) < 0.1) {
        dist = target
        target = null
      }
    } else if (drive) {
      dist = dy < 0 && !dx && Math.abs(MID - dist) < step ? MID : clamp(dist + drive * step, 0, TOTAL)
    }
    const moving = prev !== dist
    if (moving) face = dist < prev ? -1 : 1

    const [mx, my] = at(dist)
    sea.draw(now, mx, my)
    const w = main.clientWidth
    const hh = main.clientHeight
    const lift = clamp((370 - my) / 168, 0, 1)
    const wide = w / hh > 1.28
    scale = wide
      ? Math.max(hh / 567, Math.min(w / 850, (hh - 144) / 370)) * (1 + lift * 0.15)
      : Math.max(w / 850, hh / 567) * 1.06
    offX = 850 * scale < w ? (w - 850 * scale) / 2 : clamp(w / 2 - mx * scale, w - 850 * scale, 0)
    const anchor = wide ? hh - 134 : Math.min(hh * 0.61, hh - (hh < 530 ? 78 : 155))
    offY = clamp(anchor - my * scale, hh - 567 * scale, 0)
    atlas.style.transform = `translate(${offX}px,${offY}px) scale(${scale})`

    // 먼 수면 바탕을 지도와 같은 배율·위치로 맞춘다. 지도 원점(offX,offY)에 묶어 지도와 함께 움직이고 따로 미끄러지지 않는다
    if (scale !== bgScale || offX !== bgOffX || offY !== bgOffY) {
      bgScale = scale
      bgOffX = offX
      bgOffY = offY
      const u = (scale * 850) / 1536 // far.webp 1픽셀 = 지도 850/1536칸 → 화면 픽셀
      seaBg.style.backgroundSize = `${460 * u}px ${236 * u}px`
      seaBg.style.backgroundPosition = `${offX}px ${offY}px`
    }

    const grow = clamp((my - 202) / 168, 0, 1)
    const ts = clamp(0.49 + 0.135 * grow, 0.44, Math.max(0.45, 1.2 / scale))
    traveller.style.transform = `translate(${mx}px,${my}px) scale(${ts})`
    traveller.style.setProperty('--label-size', String(clamp(1.04 / (ts * scale), 0.85, 1.6)))
    sprite.style.transform = `scaleX(${face})`
    sprite.style.backgroundPosition = `${(-Math.floor(now / (moving ? 95 : 240)) % 8) * 64}px ${moving ? -96 : 0}px`

    const label = dist < 18 ? '내 방 입장' : dist > TOTAL - 18 ? '작업실 입장' : `바로 입장 · ${dist < MID ? '내 방' : '팀 작업실'}`
    atlas.classList.toggle('at-door', dist < 42 || dist > TOTAL - 42)
    if (label !== lastLabel) {
      lastLabel = label
      visit.textContent = touch ? label : `${label}  [E]`
      help.textContent = dist < 18 ? '홈 섬에 도착했어요' : dist > TOTAL - 18 ? state.project.name : touch ? '가고 싶은 곳을 누르면 걸어가요' : '방향키로 이동하거나 목적지를 누르세요'
    }
    raf = requestAnimationFrame(frame)
  }

  raf = requestAnimationFrame(frame)
  cleanupCampus = () => {
    cancelAnimationFrame(raf)
    stop.abort()
    stopMotion()
    sea.destroy()
    cleanupCampus = () => {}
  }
  return main
}
