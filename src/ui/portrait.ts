import { esc } from './dom'
import { SUITS } from '../core/growth'
import { suitOf } from '../state/growth'
import type { Member } from '../state/types'

/** 팀원의 얼굴. 3D 공간에서 입은 옷의 정면 그림에서 머리만 보여 준다 */
export const portrait = (m: Member): string =>
  `<i class="head" style="--i:${SUITS.indexOf(suitOf(m.id))};background-color:${m.avatarColor}" title="${esc(m.name)}"></i>`
