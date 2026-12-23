/*
 * 홈 섬에서 "진짜 다른 사람들"을 그리는 층. 내 캐릭터와 똑같이 .traveller DOM으로 그려,
 * 같은 크기·그림·날씨/밤 물듦·앞뒤 가림을 그대로 받는다 (campus.ts의 내 캐릭터 그리기와 짝을 이룬다).
 *
 * - 사람 목록·위치는 net/island.ts가 들고 있고, 여기서는 그 값으로 DOM만 맞춘다(만들고·옮기고·지운다).
 * - 닉네임은 글자(textContent)로만, 겉모습은 앱이 가진 그림(SHEETS)·옷장 그림(dollSheetUrl)으로만 그린다.
 * - 앞뒤 가림은 z-index가 아니라 DOM 순서로 맞춘다(z-index를 주면 날씨 층과 색이 안 섞인다).
 */
import { island } from '../net/island'
import { drawTraveller, defaultSheet } from './traveller'
import { canDress, dollSheetUrl } from '../scene/doll'
import type { Look } from '../../room-client/index'

// 꾸민 차림 그림(dollSheet)은 캔버스를 겹쳐 만들어 무겁다. 여러 명이 한꺼번에 들어오면
// 그 그림들을 동시에 만들다 화면이 길게 멈춘다(모바일에서 특히). 그래서 전역 대기줄로 "한 명씩"
// 만들고, 한 명을 만든 뒤 한 프레임 쉬어 브라우저가 그 사이에 화면을 그리게 한다.
let sheetBusy = false
const sheetQueue: (() => Promise<void>)[] = []
const pumpSheets = async (): Promise<void> => {
  if (sheetBusy) return
  sheetBusy = true
  while (sheetQueue.length) {
    const job = sheetQueue.shift()!
    try {
      await job()
    } catch {
      /* 한 명 실패해도 다음 사람은 만든다 */
    }
    await new Promise<void>((r) => requestAnimationFrame(() => r()))
  }
  sheetBusy = false
}
const queueSheet = (job: () => Promise<void>): void => {
  sheetQueue.push(job)
  void pumpSheets()
}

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
    pn.sprite.style.backgroundImage = `url(${defaultSheet(look.suit)})`
    if (look.doll && look.doll.length) {
      const want = pn.lookKey
      const doll = look.doll
      // 한 명씩 대기줄에 넣어 만든다(여러 명이 한꺼번에 들어와도 화면이 길게 멈추지 않게).
      // 아는 몸 파츠가 하나도 없으면(이상한 값) 꾸민 그림을 만들지 않고 기본 옷 그대로 둔다.
      queueSheet(async () => {
        if (pn.lookKey !== want) return // 그새 차림이 바뀌었으면 건너뛴다
        if (!(await canDress(doll)) || pn.lookKey !== want) return
        const u = await dollSheetUrl(doll)
        if (pn.lookKey === want) pn.sprite.style.backgroundImage = `url(${u})`
      })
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
      // 내 캐릭터와 똑같은 그리기 함수로 (걷는 모션·크기·이름표가 어긋나지 않게)
      drawTraveller(pn.node, pn.sprite, s.x, s.y, face, moving, now, scale)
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
    // y가 같으면 내 캐릭터(id '')를 뒤로 보내 맨 위에 그린다(남에게 완전히 가려지지 않게)
    const order = [
      { id: '', node: selfNode, y: selfY },
      ...[...nodes.entries()].map(([id, p]) => ({ id, node: p.node, y: p.y })),
    ].sort((a, b) => a.y - b.y || (a.id === '' ? 1 : b.id === '' ? -1 : 0))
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
