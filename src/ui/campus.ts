import { h } from './dom'
import { soundButton } from './soundButton'
import { startCampusMotion } from './campusMotion'
import { startCampusSea } from './campusSea'
import { createPeerLayer } from './campusPeers'
import { drawTraveller, defaultSheet } from './traveller'
import { island } from '../net/island'
import { glide, route, scatter, type Point } from './campusLand'
import { dollIn } from '../core/doll'
import { dollSheetUrl } from '../scene/doll'
import { lookFor, suitOf } from '../state/growth'
import { enterSpace, go, goHome, joined, me, state } from '../state/store'

/**
 * 홈 섬(캠퍼스 지도)의 주요 지점. 850×567 지도 그림(public/campus/atlas.webp) 기준 좌표다.
 * 캐릭터는 길에 묶이지 않고 잔디·길·다리·부두를 자유롭게 걷는다(걸을 수 있는 땅은 campusLand.ts).
 */
const ROOM_DOOR: Point = [197, 202] // 내 방 문 앞
const OFFICE_DOOR: Point = [661, 202] // 팀 작업실 문 앞
const PLAZA: Point = [424, 370] // 광장 가운데
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

/** 지금 캐릭터가 서 있는 지도 좌표. 화면을 다시 그려도 유지된다 */
let pos: Point = [...PLAZA]

/** 이전 홈 섬 화면의 애니메이션/입력을 정리한다. main의 render가 매번 먼저 부른다 */
export let cleanupCampus = () => {}

/** 대시보드에서 홈 섬으로 들어간다. 광장 안 빈자리에서 시작한다(여럿이 들어와도 한 점에 겹치지 않게) */
export const enterCampus = () => {
  pos = scatter(PLAZA[0], PLAZA[1], 64)
  go('campus')
}

/** 3D 공간에서 나와 홈 섬으로 돌아온다. 방금 나온 문 앞에서 조금씩 흩어져 시작한다 */
export const backToCampus = () => {
  const door = state.place === 'room' ? ROOM_DOOR : OFFICE_DOOR
  pos = scatter(door[0], door[1], 30)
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
    <nav class="isle-top"><button class="frame back">← 메인 <kbd>H</kbd></button><span class="frame"><i class="ico map"></i>모각 캠퍼스</span><span class="frame isle-count" hidden></span></nav>
    <aside class="map-choice">
      <button class="frame west"><i class="ico house"></i>내 방</button>
      <button class="frame east"><i class="ico tasks"></i>팀 작업실</button>
    </aside>
    <div class="route"><div class="route-help"></div><button class="btn primary visit"></button></div>`,
  )

  // 위쪽 버튼 줄에 소리 버튼 하나 (기존 버튼과 같은 모양)
  main.querySelector<HTMLElement>('.isle-top')!.appendChild(soundButton())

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
  // 진짜 다른 사람들을 그리는 층과, 몇 번 섬·몇 명인지 보여 줄 칸
  const peerLayer = createPeerLayer(atlas)
  const countEl = main.querySelector<HTMLElement>('.isle-count')!
  let lastCount = ''
  traveller.querySelector('span')!.textContent = me().name
  // 꾸민 차림이면 파츠를 겹친 시트로 바꾼다. 준비될 때까지는 원래 옷 그림을 보여 준다
  sprite.style.backgroundImage = `url(${defaultSheet(suitOf(me().id))})`
  const dollIds = dollIn(lookFor(me().id))
  if (dollIds) void dollSheetUrl(dollIds).then((u) => (sprite.style.backgroundImage = `url(${u})`)).catch(() => {})

  /** 자판이 없는 기기에는 방향키와 E를 안내하지 않는다 */
  const touch = matchMedia('(hover: none)').matches
  const stop = new AbortController()
  const keys = new Set<string>()
  // raf id, 직전 시각, 눌러서 걸어갈 길(꺾이는 점들), 바라보는 쪽, 직전 안내문, 지도 배율/이동량
  let raf = 0
  let lastT = 0
  let goal: Point[] | null = null
  let face = 1
  let lastLabel = ''
  let scale = 1
  let offX = 0
  let offY = 0
  // 먼 수면 바탕을 다시 맞출 기준값. 지도 배율/이동이 바뀔 때만 갱신한다
  let bgScale = -1
  let bgOffX = NaN
  let bgOffY = NaN
  // 들어온 직후 다른 사람과 겹쳐 서 있으면 한 번 떨어뜨린다. 내가 움직이기 시작하면 그만둔다
  let settled = false
  let bornAt = 0

  /** 공간으로 들어간다. toOffice=true면 팀 작업실, false면 내 방 */
  const enter = (toOffice: boolean) => {
    if (toOffice && !joined()) {
      help.textContent = '메인에서 프로젝트를 먼저 시작해 주세요.'
      return
    }
    state.view = 0
    enterSpace(toOffice ? 'office' : 'room')
  }

  /** 두 지점 사이 직선 거리 */
  const far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

  /** 포털/목적지 버튼: 문 가까이면 바로 들어가고, 멀면 그 문 앞까지 걸어간다 */
  const toward = (toOffice: boolean) => {
    const door = toOffice ? OFFICE_DOOR : ROOM_DOOR
    if (far(pos, door) < 18) enter(toOffice)
    else goal = route(pos, door)
  }

  main.querySelectorAll<HTMLElement>('.west,.left').forEach((b) => (b.onclick = () => toward(false)))
  main.querySelectorAll<HTMLElement>('.east,.right').forEach((b) => (b.onclick = () => toward(true)))
  main.querySelector<HTMLButtonElement>('.back')!.onclick = goHome
  visit.onclick = () => enter(pos[0] >= PLAZA[0])

  // 지도를 누르면(또는 터치하면) 그 자리로 길을 찾아 걸어간다. 바다·물건 위면 가장 가까운 땅까지 간다
  atlas.onpointerdown = (e) => {
    if ((e.target as HTMLElement).closest('button')) return
    const px = (e.clientX - offX) / scale
    const py = (e.clientY - offY) / scale
    const path = route(pos, [px, py])
    goal = path.length ? path : null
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
        goal = null
        e.preventDefault()
      }
    },
    { signal: stop.signal },
  )
  addEventListener('keyup', (e) => keys.delete(e.code), { signal: stop.signal })
  addEventListener('blur', () => {
    keys.clear()
    goal = null
  }, { signal: stop.signal })

  const frame = (now: number) => {
    if (!bornAt) bornAt = now
    // 들어온 직후, 다른 사람과 겹쳐 서 있으면 떨어진 빈자리로 한 번 옮긴다(가만히 있어도 서로 구분되게).
    // 내가 조작을 시작하면(키·목적지) 더는 자리를 건드리지 않는다. 잠깐(2.5초) 안에만 맞춘다.
    if (!settled && island.online) {
      if (keys.size || goal) settled = true
      else {
        const others = [...island.peers.values()].map((p) => p.interp.sample(now) ?? { x: p.state.x, y: p.state.y })
        const clash = (x: number, y: number) => others.some((o) => Math.hypot(o.x - x, o.y - y) < 40)
        if (others.length && clash(pos[0], pos[1])) {
          for (let i = 0; i < 40; i++) {
            const c = scatter(PLAZA[0], PLAZA[1], 90)
            if (!clash(c[0], c[1])) {
              pos = c
              break
            }
          }
        } else if (now - bornAt > 2500) settled = true
      }
    }
    const dt = Math.min(0.05, (now - lastT) / 1000)
    lastT = now
    const on = (a: string, b: string) => Number(keys.has(a) || keys.has(b))
    const dx = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft')
    // 화면 그대로: 위 키는 y가 줄고(위로), 아래 키는 y가 는다(아래로)
    const dy = on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp')
    const [px, py] = pos
    const step = dt * 170
    if (dx || dy) {
      // 방향키/WASD 8방향. 대각선도 같은 속도로, 막히면 가장자리를 따라 미끄러진다
      goal = null
      const len = Math.hypot(dx, dy)
      pos = glide(px, py, (dx / len) * step, (dy / len) * step)
    } else if (goal && goal.length) {
      // 눌러서 정한 길의 꺾이는 점들을 차례로 지난다
      let rem = step
      let cx = px
      let cy = py
      while (rem > 0 && goal.length) {
        const [tx, ty] = goal[0]
        const d = Math.hypot(tx - cx, ty - cy)
        if (d <= rem || d < 1e-6) {
          cx = tx
          cy = ty
          rem -= d
          goal.shift()
        } else {
          cx += ((tx - cx) / d) * rem
          cy += ((ty - cy) / d) * rem
          rem = 0
        }
      }
      pos = [cx, cy]
      if (!goal.length) goal = null
    }
    const [mx, my] = pos
    const mdx = mx - px
    const mdy = my - py
    const moving = mdx !== 0 || mdy !== 0
    // 바라보는 쪽은 가로로 움직인 쪽. 거의 세로로만 움직이면 그대로 둬 다리에서 좌우로 깜빡이지 않게 한다
    if (Math.abs(mdx) > 0.05 && Math.abs(mdx) >= Math.abs(mdy) * 0.5) face = mdx < 0 ? -1 : 1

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
    // 아래로 내려가도(부두 끝 등) 캐릭터가 아래 버튼 막대에 가리지 않게 지도를 더 올린다.
    // 지도 아래 끝이 드러나면 먼 수면(.sea-bg)이 뒤를 받치고 아래 마스크가 이음새 없이 잇는다
    offY = Math.min(0, anchor - my * scale)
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

    // 내 캐릭터를 그린다 (다른 사람도 campusPeers가 똑같은 함수로 그린다)
    drawTraveller(traveller, sprite, mx, my, face, moving, now, scale)

    // 진짜 다른 사람들에게 지금 내 자리를 알리고(기다리지 않는다), 그들을 그린다
    island.send(mx, my, face, moving)
    peerLayer.render(now, scale, traveller, my)
    // 몇 번 섬·몇 명인지 (붙어 있을 때만. 혼자거나 못 붙으면 숨겨 메인과 같아 보인다)
    const countText = island.online ? `${island.islandNo}번 섬 · ${island.count}명` : ''
    if (countText !== lastCount) {
      lastCount = countText
      countEl.textContent = countText
      countEl.hidden = !countText
    }

    const dRoom = far(pos, ROOM_DOOR)
    const dOffice = far(pos, OFFICE_DOOR)
    const label = dRoom < 18 ? '내 방 입장' : dOffice < 18 ? '작업실 입장' : `바로 입장 · ${mx < PLAZA[0] ? '내 방' : '팀 작업실'}`
    atlas.classList.toggle('at-door', dRoom < 42 || dOffice < 42)
    if (label !== lastLabel) {
      lastLabel = label
      visit.textContent = touch ? label : `${label}  [E]`
      help.textContent = dRoom < 18 ? '홈 섬에 도착했어요' : dOffice < 18 ? state.project.name : touch ? '가고 싶은 곳을 누르면 걸어가요' : '방향키로 이동하거나 목적지를 누르세요'
    }
    raf = requestAnimationFrame(frame)
  }

  raf = requestAnimationFrame(frame)
  cleanupCampus = () => {
    cancelAnimationFrame(raf)
    stop.abort()
    stopMotion()
    sea.destroy()
    peerLayer.destroy()
    cleanupCampus = () => {}
  }
  return main
}
