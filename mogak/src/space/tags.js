import { roleOf } from '../domain/roles.js'
import { badgeOf, bubbles, levelOf, memberProgress } from '../state/store.js'
import { esc, percent } from '../ui/dom.js'

export class Tags {
  constructor(e, t) {
    this.nodes = new Map()
    this.desk = document.createElement('button')
    this.onSit = () => {}
    this.world = t
    this.layer = e
    this.desk.className = 'tag desk'
    this.desk.onclick = () => this.onSit()
    e.appendChild(this.desk)
  }
  sync(e) {
    for (const t of e)
      if (!this.nodes.has(t.id)) {
        const i = document.createElement('div')
        i.className = 'tag'
        this.layer.appendChild(i)
        this.nodes.set(t.id, i)
      }
  }
  offer(e, t = '') {
    this.desk.hidden = !e
    if (e) {
      this.place(this.desk, e, `<span>${t}</span><b><kbd>E</kbd> 작업 시작</b>`)
    }
  }
  place(e, t, i) {
    const s = this.world.project(t)
    e.style.display = s.visible ? '' : 'none'
    if (!s.visible) return
    const r = this.world.camera.position.distanceTo(t)
    e.style.left = `${s.x}px`
    e.style.top = `${s.y}px`
    e.style.scale = String(Math.min(1, Math.max(0.7, 15.5 / r)))
    e.style.zIndex = String(Math.round(1e3 - r * 10))
    if (e.dataset.sig !== i) {
      e.innerHTML = i
      e.dataset.sig = i
    }
  }
  update(e, t) {
    for (const [i, s] of this.nodes) {
      if (!e.some((r) => r.id === i)) {
        s.style.display = 'none'
      }
    }
    for (const i of e) {
      const s = this.nodes.get(i.id)
      const r = t.get(i.id)
      if (!s || !r) continue
      const a = i.role ? roleOf(i.role) : undefined
      const o = memberProgress(i.id)
      const f = o.total ? o.done / o.total : 0
      const l = bubbles.get(i.id)
      s.classList.toggle('quiet', !l || l.until <= Date.now())
      s.title = i.status
      this.place(
        s,
        r,
        `
        <div class="bubble ${i.isMe ? 'mine' : ''}">${l && l.until > Date.now() ? l.text : esc(i.status)}</div><br />
        <span class="who" style="border-color:${i.avatarColor}">
          <i style="width:7px;height:7px;border-radius:50%;background:${i.avatarColor};display:inline-block"></i>
          Lv.${levelOf(i.id).level} ${badgeOf(i.id)} ${esc(i.name)}${a ? ` · ${a.emoji}` : ''}
        </span>
        <div class="bar statusbar"><i style="width:${percent(f)}"></i></div>
      `,
      )
    }
  }
}
