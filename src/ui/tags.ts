import type * as THREE from 'three'
import { esc, pct } from './dom'
import { roleMeta } from '../state/roles'
import { badgeOf, emotes, growthOf } from '../state/growth'
import { isReal } from '../core/shared'
import { memberProgress, quest } from '../state/store'
import type { Member } from '../state/types'
import type { World } from '../scene/world'

/**
 * 캐릭터 머리 위 "상태창". 3D 좌표를 화면 좌표로 투영해 DOM으로 띄운다.
 * 카톡에서 얘기한 "무슨 작업 중 + 진척도 50%" 를 그대로 보여주는 부분.
 */
export class TagLayer {
  private layer: HTMLElement
  private nodes = new Map<string, HTMLElement>()
  private desk = document.createElement('button')
  /** 서 있을 때 내 책상 위에 뜨는 '내 자리' 표시(누를 수 없다) */
  private spot = document.createElement('div')
  /** 책상 위 [작업 시작]이나 포탈 앞 [나가기]를 눌렀을 때 */
  onAct = () => {}

  constructor(layer: HTMLElement, private world: World) {
    this.layer = layer
    this.desk.className = 'tag desk'
    this.desk.onclick = () => this.onAct()
    layer.appendChild(this.desk)
    this.spot.className = 'tag spot'
    layer.appendChild(this.spot)
  }

  sync(members: Member[]) {
    for (const m of members)
      if (!this.nodes.has(m.id)) {
        const el = document.createElement('div')
        el.className = 'tag'
        this.layer.appendChild(el)
        this.nodes.set(m.id, el)
      }
  }

  /** 앉을 수 있는 책상이나 나가는 포탈 위에 버튼을 띄운다. at이 없으면 숨긴다 */
  offer(at: THREE.Vector3 | null, title = '', action = '') {
    this.desk.hidden = !at
    if (at) this.place(this.desk, at, `<span>${title}</span><b><kbd>E</kbd> ${action}</b>`)
  }

  /** 서 있을 때 내 책상 위에 '내 자리'를 띄운다. at이 없으면 숨긴다 (가까이 가면 offer의 '작업 시작'으로 바뀐다) */
  mark(at: THREE.Vector3 | null, text = '') {
    this.spot.hidden = !at
    if (at) this.place(this.spot, at, `<b>${text}</b>`)
  }

  /** 화면 위치에 놓는다. 멀리 있는 것은 작게, 가까운 것은 앞에 */
  private place(el: HTMLElement, at: THREE.Vector3, html: string) {
    const p = this.world.project(at)
    el.style.display = p.visible ? '' : 'none'
    if (!p.visible) return
    const dist = this.world.camera.position.distanceTo(at)
    el.style.left = `${p.x}px`
    el.style.top = `${p.y}px`
    el.style.scale = String(Math.min(1, Math.max(0.7, 15.5 / dist)))
    el.style.zIndex = String(Math.round(1000 - dist * 10))
    if (el.dataset.sig === html) return
    el.innerHTML = html
    el.dataset.sig = html
  }

  /** members에 없는 사람의 이름표는 숨긴다 */
  update(members: Member[], anchors: Map<string, THREE.Vector3>) {
    for (const [id, el] of this.nodes) if (!members.some((m) => m.id === id)) el.style.display = 'none'
    let mine: HTMLElement | undefined
    for (const m of members) {
      const el = this.nodes.get(m.id)
      const anchor = anchors.get(m.id)
      if (m.isMe) mine = el
      if (!el || !anchor) continue

      const meta = m.role ? roleMeta(m.role) : undefined
      const mp = memberProgress(m.id)
      const ratio = mp.total ? mp.done / mp.total : 0
      const mood = emotes.get(m.id)
      // 함께 쓰는 프로젝트에서 가상 팀원은 이름 옆에 '가상' 칸을 붙여, 접속한 진짜 팀원과 구별한다(작아도 읽히게)
      const npc = !!quest().shared && !isReal(m.id) ? ' <span class="npc" title="가상 팀원">가상</span>' : ''
      // 긴 닉네임(새 로그인은 24자까지)은 이름 칸에서 끝을 …로 줄여, 이름표가 넓어져 옆 사람을 가리지 않게 한다
      this.place(el, anchor, `
        <div class="bubble ${m.isMe ? 'mine' : ''}">${mood && mood.until > Date.now() ? mood.text : esc(m.status)}</div><br />
        <span class="who" style="border-color:${m.avatarColor}">
          <i style="width:7px;height:7px;border-radius:50%;background:${m.avatarColor};display:inline-block"></i>
          Lv.${growthOf(m.id).level} ${badgeOf(m.id)} <span class="nm">${esc(m.name)}</span>${npc}${meta ? ` · ${meta.emoji}` : ''}
        </span>
        <div class="bar statusbar"><i style="width:${pct(ratio)}"></i></div>
      `)
      // 감정 표현 중일 때만 말풍선을 띄우고, 평소엔 숨긴다(마우스를 올리면 보임)
      el.classList.toggle('quiet', !mood || mood.until <= Date.now())
      el.title = m.status
    }
    this.stackDesk(mine)
  }

  /**
   * 책상·포탈 안내(this.desk)가 내 이름표를 덮지 않도록 위로 올린다.
   * 위에서부터 안내, 이름표, 얼굴 순서가 되게 하고, 화면 위 버튼과 겹치면 이름표 아래로 내린다.
   */
  private stackDesk(mine?: HTMLElement) {
    const d = this.desk
    if (d.hidden || !mine || mine.style.display === 'none') return
    const nr = mine.getBoundingClientRect()
    const dr = d.getBoundingClientRect()
    const hit = dr.left < nr.right && dr.right > nr.left && dr.top < nr.bottom && dr.bottom > nr.top
    if (!hit) return
    const safe = 86 // 화면 맨 위 버튼 띠
    const above = nr.top - 4 // 안내의 아랫변을 이름표 윗변보다 4px 위로
    const targetBottom = above - dr.height < safe ? nr.bottom + 4 + dr.height : above
    const nameCenter = nr.left + nr.width / 2
    const deskCenter = dr.left + dr.width / 2
    // .tag에는 translate(-50%,-100%)+scale이 걸려 있어 인라인 top/left와 실제 화면 위치가
    // 상수만큼 어긋난다. 그래서 실제 렌더 좌표의 차이만큼 인라인 값을 밀어 목표에 맞춘다.
    const curTop = parseFloat(d.style.top) || dr.bottom
    const curLeft = parseFloat(d.style.left) || deskCenter
    d.style.top = `${curTop + (targetBottom - dr.bottom)}px`
    d.style.left = `${curLeft + (nameCenter - deskCenter)}px`
  }
}
