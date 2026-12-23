/**
 * 트로피 획득 장면. 프로젝트를 마쳐 트로피를 받는 순간, 받침대부터 꼭대기까지
 * 한 부위씩 위에서 내려와 툭 맞춰지고 다 맞춰지면 짧게 반짝인다(1.5초 안팎).
 * 누르면 바로 완성된 모습이 되고, 모션 감소 설정이면 완성된 모습만 바로 보여 준다.
 *
 * 화면을 다시 그려도 사라지지 않게 #app 바깥(body)에 붙이고, 상태로만 열고 닫는다.
 * 한 번 본 트로피는 revealed로 표시해 새로고침·화면 이동에도 다시 뜨지 않는다.
 * 여러 개를 한꺼번에 받으면 하나씩 차례로 보여 준다.
 */
import { partName, drawOrder } from '../core/trophy'
import type { Trophy } from '../core/growth'
import { esc } from './dom'
import { bookmark } from './focus'
import { state } from '../state/store'
import { markRevealed, pendingReveal } from '../state/trophy'
import { drawPart, loadTrophySheet, trophyAlt, TROPHY_SIZE } from './trophyArt'

/** 완성 그림의 배율(96의 정수배). 288px */
const SCALE = 3
/** 처음에 부위가 떨어지기 시작하는 높이(트로피 픽셀) */
const DROP = TROPHY_SIZE
/** 부위마다 시작을 늦추는 간격(ms)과 한 부위가 떨어지는 시간(ms) */
const STAGGER = 180
const FALL = 340
/** 다 맞춘 뒤 반짝이는 시간(ms) */
const SPARK = 320

let showingId: string | null = null
/** 장면을 닫은 뒤 초점이 돌아갈 자리 */
let back = (): void => {}
let host: HTMLDivElement | null = null
let raf = 0
/** 장면이 떠 있는 동안 키 입력을 가로채는 리스너를 한꺼번에 떼기 위한 것 */
let keyStop: AbortController | null = null

const reduceMotion = (): boolean => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/** 0~1을 부드럽게 (끝에서 천천히 멈춘다) */
const easeOut = (t: number): number => 1 - (1 - t) * (1 - t)

const close = (id: string): void => {
  cancelAnimationFrame(raf)
  raf = 0
  keyStop?.abort()
  keyStop = null
  host?.remove()
  host = null
  showingId = null
  // 다 그린 뒤에 본 것으로 표시한다. 저장되고, 다음 대기 중인 트로피가 있으면 이어서 뜬다
  markRevealed(id)
  if (!host) back()
}

const openReveal = (trophy: Trophy): void => {
  const parts = trophy.parts ?? []
  showingId = trophy.id
  back = bookmark()

  const box = document.createElement('div')
  box.className = 'trophy-reveal'
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-modal', 'true')
  box.setAttribute('aria-label', '새 트로피 획득')
  const names = parts.map(partName).filter(Boolean).join(' · ')
  box.innerHTML = `
    <div class="card pad trophy-reveal-card">
      <small class="trophy-reveal-tag">새 트로피 획득</small>
      <h2>🏆 ${esc(trophy.title)}</h2>
      <div class="trophy-stage">
        <canvas width="${TROPHY_SIZE * SCALE}" height="${TROPHY_SIZE * SCALE}" aria-label="${esc(trophyAlt(parts))}" role="img"></canvas>
      </div>
      <p class="trophy-reveal-parts">${esc(names)}</p>
      <button class="btn primary" type="button">확인</button>
    </div>`
  host = box
  document.body.appendChild(box)

  const canvas = box.querySelector('canvas')!
  const ctx = canvas.getContext('2d')!
  const layers = drawOrder(parts)
  let skipped = reduceMotion()

  // 애니메이션 도중 누르면 바로 완성된 모습으로
  box.querySelector('.trophy-stage')!.addEventListener('click', () => {
    skipped = true
  })
  box.querySelector('button')!.addEventListener('click', () => close(trophy.id))

  // 장면이 떠 있는 동안에는 키가 뒤의 방·섬으로 새지 않게 모두 가로챈다.
  // (Esc/Enter로 닫고, Space로 조립을 건너뛴다. 방향키·WASD·숫자는 아무 일도 하지 않는다)
  keyStop = new AbortController()
  // 브라우저 단축키(F5·Ctrl+R 등)는 기본 동작을 막지 않는다: Ctrl/Alt/Meta 조합이거나 F1~F12인 키
  const isBrowserShortcut = (e: KeyboardEvent): boolean =>
    e.ctrlKey || e.altKey || e.metaKey || /^F\d{1,2}$/.test(e.key)
  const guard = (e: KeyboardEvent) => {
    // 전파는 언제나 끊어 뒤의 방·섬으로 전달되지 않게 한다
    e.stopImmediatePropagation()
    // 단, 브라우저 단축키는 기본 동작(새로고침 등)을 그대로 둔다
    if (!isBrowserShortcut(e)) e.preventDefault()
  }
  addEventListener('keydown', (e) => {
    guard(e)
    if (e.repeat || isBrowserShortcut(e)) return
    if (e.key === 'Escape' || e.key === 'Enter') close(trophy.id)
    else if (e.key === ' ' || e.code === 'Space') skipped = true
  }, { capture: true, signal: keyStop.signal })
  addEventListener('keyup', guard, { capture: true, signal: keyStop.signal })
  // 창이 뜨면 확인 버튼에 초점을 둬 탭 이동이 뒤 화면으로 가지 않게 한다
  requestAnimationFrame(() => box.querySelector('button')?.focus())

  void loadTrophySheet()
    .then((sheet) => {
      const start = performance.now()
      const frame = (now: number): void => {
        const t = skipped ? Infinity : now - start
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        let allDown = true
        for (let i = 0; i < layers.length; i++) {
          const local = t - i * STAGGER
          if (local <= 0) {
            allDown = false
            continue
          }
          const p = Math.min(1, local / FALL)
          if (p < 1) allDown = false
          // 떨어지는 양은 트로피 픽셀 한 칸 단위로 반올림해 또렷하게 유지한다
          const offset = Math.round((1 - easeOut(p)) * DROP)
          drawPart(ctx, sheet, layers[i], SCALE, 0, -offset)
        }
        const settled = t - ((layers.length - 1) * STAGGER + FALL)
        if (!allDown) {
          raf = requestAnimationFrame(frame)
          return
        }
        // 다 맞춰졌다: 짧게 반짝인다 (완성 그림 위에 흰빛이 옅어진다)
        if (!skipped && settled < SPARK) {
          const a = 0.55 * (1 - settled / SPARK)
          ctx.save()
          ctx.globalCompositeOperation = 'source-atop'
          ctx.fillStyle = `rgba(255,255,255,${a})`
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.restore()
          raf = requestAnimationFrame(frame)
        }
      }
      raf = requestAnimationFrame(frame)
    })
    .catch((e) => {
      console.warn('트로피 그림을 불러오지 못했습니다', e)
    })
}

/**
 * 아직 보여 주지 않은 내 트로피가 있으면 획득 장면을 연다. 화면을 그릴 때마다 부른다.
 * 이미 열려 있거나 같은 트로피를 보여 주는 중이면 아무것도 하지 않는다.
 */
export const syncReveal = (): void => {
  if (host) return
  // 결과물이나 알림 창이 떠 있으면 그 뒤에 깔려 보이지 않는다. 창을 닫은 뒤에 연다
  const modal = document.querySelector('dialog[open]')
  if (modal) return modal.addEventListener('close', syncReveal, { once: true })
  // 아직 로그인(관문) 화면이면 띄우지 않는다. 획득 장면이 관문 버튼을 가리거나,
  // 누가 들어왔는지 정하기 전에 장면이 소비되는 일을 막는다. 로그인하면 바로 뜬다
  if (state.screen === 'login') return
  const trophy = pendingReveal()
  if (!trophy || trophy.id === showingId) return
  openReveal(trophy)
}
