import { SUIT_ORDER } from '../domain/levels.js'
import { suitOf } from '../state/store.js'
import { esc } from './dom.js'

export const face = (n) =>
  `<i class="head" style="--i:${SUIT_ORDER.indexOf(suitOf(n.id))};background-color:${n.avatarColor}" title="${esc(n.name)}"></i>`
