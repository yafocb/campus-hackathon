import { esc } from './dom'
import { SUITS } from '../core/growth'
import { dollIn } from '../core/doll'
import { lookFor, suitOf } from '../state/growth'
import { dollFaceUrl } from '../scene/doll'
import type { Member } from '../state/types'

/** 팀원의 얼굴. 3D 공간에서 입은 옷의 정면 그림에서 머리만 보여 준다. 꾸민 차림이면 data-doll에 파츠 id를 적어 둔다 */
export const portrait = (m: Member): string => {
  const ids = dollIn(lookFor(m.id))
  return `<i class="head" style="--i:${SUITS.indexOf(suitOf(m.id))};background-color:${m.avatarColor}" title="${esc(m.name)}"${
    ids ? ` data-doll="${esc(ids.join(','))}"` : ''
  }></i>`
}

/** 꾸민 얼굴 그림이 준비되면 배경만 바꿔 끼운다. 다시 그리지 않는다. 준비 전에는 원래 옷 얼굴이 보인다 */
export const hydratePortraits = (root: ParentNode): void => {
  root.querySelectorAll<HTMLElement>('i.head[data-doll]').forEach((el) => {
    const ids = el.dataset.doll!.split(',')
    void dollFaceUrl(ids)
      .then((u) => {
        el.style.backgroundImage = `url(${u})`
        el.style.backgroundSize = '100% 100%'
        el.style.backgroundPosition = '0 0'
      })
      .catch(() => {})
  })
}
