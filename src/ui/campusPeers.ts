/*
 * 홈 섬에서 "진짜 다른 사람들"을 그리는 층. 내 캐릭터와 똑같이 .traveller DOM으로 그려,
 * 같은 크기·그림·날씨/밤 물듦·앞뒤 가림을 그대로 받는다 (campus.ts의 내 캐릭터 그리기와 짝을 이룬다).
 *
 * - 사람 목록·위치는 net/island.ts가 들고 있고, 여기서는 그 값으로 DOM만 맞춘다(만들고·옮기고·지운다).
 * - 닉네임은 글자(textContent)로만, 겉모습은 앱이 가진 그림(SHEETS)·옷장 그림(dollSheetUrl)으로만 그린다.
 * - 앞뒤 가림은 z-index가 아니라 DOM 순서로 맞춘다(z-index를 주면 날씨 층과 색이 안 섞인다).
 */
import { island } from '../net/island'
import { canDress, dollSheetUrl } from '../scene/doll'
import type { Look } from '../../room-client/index'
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

const SHEETS: Record<string, string> = { astro, cat, cyborg, elf, hoodie, mechanic, neon, pilot, varsity, witch }
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

interface PeerNode {
  node: HTMLElement
  sprite: HTMLElement
  span: HTMLElement
  emo: HTMLElement
  nick: string
  lookKey: string
  y: number
}

export interface PeerLayer {
  /** 매 프레임: 다른 사람들을 지금 자리·동작으로 그린다. selfNode/selfY는 앞뒤 가림에 함께 쓴다 */
  render(now: number, scale: number, selfNode: HTMLElement, selfY: number): void
  destroy(): void
}

export const createPeerLayer = (atlas: HTMLElement): PeerLayer => {
  const nodes = new Map<string, PeerNode>()
  let orderSig = ''

  // 날씨 층(.atlas의 마지막 자식)보다 앞에 둬야 어둡게 물든다
  const anchor = (): Element | null => atlas.querySelector('.weather-layer')

  const makeNode = (): PeerNode => {
    const node = document.createElement('div')
    node.className = 'traveller peer'
    const span = document.createElement('span')
    const sprite = document.createElement('i')
    const emo = document.createElement('b')
    emo.className = 'emo'
    node.append(span, sprite, emo)
    atlas.insertBefore(node, anchor())
    return { node, sprite, span, emo, nick: '', lookKey: '', y: 0 }
  }

  const applySheet = (pn: PeerNode, look: Look): void => {
    // 바로 보여 줄 기본 옷 그림. 꾸민 차림이면 준비되는 대로 바꿔 끼운다
    pn.sprite.style.backgroundImage = `url(${SHEETS[look.suit] ?? varsity})`
    if (look.doll && look.doll.length) {
      const want = pn.lookKey
      const doll = look.doll
      // 아는 몸 파츠가 하나도 없으면(이상한 값) 꾸민 그림을 만들지 않고 기본 옷 그대로 둔다
      void canDress(doll)
        .then((ok) => (ok ? dollSheetUrl(doll) : null))
        .then((u) => {
          if (u && pn.lookKey === want) pn.sprite.style.backgroundImage = `url(${u})`
        })
        .catch(() => {})
    }
  }

  const render = (now: number, scale: number, selfNode: HTMLElement, selfY: number): void => {
    const seen = new Set<string>()
    for (const [id, peer] of island.peers) {
      seen.add(id)
      let pn = nodes.get(id)
      if (!pn) {
        pn = makeNode()
        nodes.set(id, pn)
      }
      const s = peer.interp.sample(now) ?? { x: peer.state.x, y: peer.state.y }
      const moving = peer.state.a === 'walk' || peer.state.a === 'run'
      const face = peer.state.dir < 0 ? -1 : 1
      // 내 캐릭터와 똑같은 깊이별 크기·이름표 크기 계산
      const grow = clamp((s.y - 202) / 168, 0, 1)
      const ts = clamp(0.49 + 0.135 * grow, 0.44, Math.max(0.45, 1.2 / scale))
      pn.node.style.transform = `translate(${s.x}px,${s.y}px) scale(${ts})`
      pn.node.style.setProperty('--label-size', String(clamp(1.04 / (ts * scale), 0.85, 1.6)))
      pn.sprite.style.transform = `scaleX(${face})`
      pn.sprite.style.backgroundPosition = `${(-Math.floor(now / (moving ? 95 : 240)) % 8) * 64}px ${moving ? -96 : 0}px`
      if (pn.nick !== peer.state.nick) {
        pn.nick = peer.state.nick
        pn.span.textContent = peer.state.nick // 글자로만 (HTML 아님)
      }
      const lookKey = peer.state.look.suit + '|' + (peer.state.look.doll?.join(',') ?? '')
      if (pn.lookKey !== lookKey) {
        pn.lookKey = lookKey
        applySheet(pn, peer.state.look)
      }
      const em = island.emotes.get(id)
      pn.emo.textContent = em && em.until > now ? em.e : ''
      pn.y = s.y
    }
    // 떠난 사람의 그림을 지운다
    for (const [id, pn] of nodes) {
      if (!seen.has(id)) {
        pn.node.remove()
        nodes.delete(id)
      }
    }
    // 앞뒤 가림: y가 작은(먼) 사람부터 그려 큰(가까운) 사람이 위에 오게 DOM 순서를 맞춘다.
    // 순서가 바뀔 때만 다시 꽂는다(매 프레임 옮기지 않는다)
    const order = [
      { id: '', node: selfNode, y: selfY },
      ...[...nodes.entries()].map(([id, p]) => ({ id, node: p.node, y: p.y })),
    ].sort((a, b) => a.y - b.y)
    const sig = order.map((o) => o.id).join(',')
    if (sig !== orderSig) {
      orderSig = sig
      const before = anchor()
      for (const o of order) atlas.insertBefore(o.node, before)
    }
  }

  const destroy = (): void => {
    for (const pn of nodes.values()) pn.node.remove()
    nodes.clear()
  }

  return { render, destroy }
}
