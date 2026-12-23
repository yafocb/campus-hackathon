import type { Vector3 } from 'three'
import { esc } from '../ui/dom.js'
import type { Station } from './plate/types.ts'

export interface Prompt {
  at: Vector3
  title: string
  /** E 를 누르면 하는 일. 없으면 안내만 한다 */
  verb?: string
  /** Q 로 여는 보조 기능 */
  also?: string
}

type Project = (v: Vector3) => { x: number; y: number; visible: boolean }

/** 시설물 이름표와 'E 로 무엇을 할 수 있는지' 안내. 키보드와 터치가 같은 버튼을 쓴다. */
export class Signs {
  private ask = document.createElement('div')
  private spots = new Map<string, { node: HTMLButtonElement; at: Vector3 }>()
  private now: Prompt | null = null
  private drawn = ''
  onUse = () => {}
  onAlso = () => {}

  constructor(
    private layer: HTMLElement,
    private project: Project,
  ) {
    this.ask.className = 'tag ask'
    this.ask.setAttribute('role', 'status')
    this.ask.hidden = true
    this.ask.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button')
      if (b) (b.dataset.key === 'Q' ? this.onAlso : this.onUse)()
    })
    layer.appendChild(this.ask)
  }

  setStations(list: readonly Station[], locate: (s: Station) => Vector3, onTap: (s: Station) => void) {
    for (const { node } of this.spots.values()) node.remove()
    this.spots.clear()
    for (const s of list) {
      const node = document.createElement('button')
      node.className = 'tag spot'
      node.dataset.station = s.id
      node.innerHTML = `<i class="ico ${s.icon}"></i>${esc(s.name)}`
      node.setAttribute('aria-label', `${s.name}(으)로 걸어가기`)
      node.onclick = () => onTap(s)
      this.layer.appendChild(node)
      this.spots.set(s.id, { node, at: locate(s) })
    }
  }

  /** 이름 뒤에 지금 값을 붙인다 (칠판의 진행률) */
  setValue(id: string, value: string) {
    const node = this.spots.get(id)?.node
    if (!node || node.dataset.value === value) return
    node.dataset.value = value
    let b = node.querySelector('b')
    if (!b) node.append((b = document.createElement('b')))
    b.textContent = value
  }

  prompt(p: Prompt | null) {
    this.now = p
    const text = p
      ? `<b>${esc(p.title)}</b>${p.verb ? `<button type="button" data-key="E"><kbd>E</kbd> ${esc(p.verb)}</button>` : ''}${p.also ? `<button type="button" data-key="Q"><kbd>Q</kbd> ${esc(p.also)}</button>` : ''}`
      : ''
    if (text === this.drawn) return
    this.drawn = text
    this.ask.innerHTML = text
    this.ask.hidden = !p
  }

  /** near: 지금 쓸 수 있는 시설물은 이름표 대신 안내를 보여 준다. body: 내 캐릭터가 차지한 화면 자리 */
  update(on: boolean, near?: string, body?: { x: number; top: number; bottom: number; half: number }) {
    for (const [id, { node, at }] of this.spots) {
      const p = this.project(at)
      node.hidden = !on || !p.visible || id === near
      if (node.hidden) continue
      node.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`
      // 이름표가 내 캐릭터를 가리면 비쳐 보이게 한다
      const over = !!body && Math.abs(p.x - body.x) < body.half + 52 && p.y > body.top && p.y - 30 < body.bottom
      if (node.classList.contains('faint') !== over) node.classList.toggle('faint', over)
    }
    this.ask.hidden = !on || !this.now
    if (on && this.now) {
      const p = this.project(this.now.at)
      // 화면 밖으로 나가지 않게 안쪽으로 당긴다
      const w = this.ask.offsetWidth / 2 + 8
      const x = Math.min(innerWidth - w, Math.max(w, p.x))
      const y = Math.max(this.ask.offsetHeight + 64, p.y)
      this.ask.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`
    }
  }
}
