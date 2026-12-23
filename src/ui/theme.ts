import { h } from './dom'
import { MOON, SUN } from './dots'
import { pickTheme, themeFor, themePicked } from '../state/prefs'
import { state } from '../state/store'

/** 밝은 화면과 어두운 화면. 색은 theme.css(어두운 값)와 light.css(밝은 값)에 있다 */

/** 화면을 그릴 때마다 부른다. 휴대폰 주소창 색도 바탕색에 맞춘다 */
export const paintTheme = (): void => {
  const root = document.documentElement
  const theme = themeFor(state.screen)
  if (root.dataset.theme === theme) return
  root.dataset.theme = theme
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim())
}

/** 누르면 바뀔 화면의 이름을 적는다. 휴대폰에서는 그림만 보인다 */
export const themeButton = (): HTMLElement => {
  const next = themePicked() === 'light' ? 'dark' : 'light'
  const label = next === 'light' ? '밝은 화면' : '어두운 화면'
  const b = h('button', { class: 'btn sm', id: 'theme', title: label, 'aria-label': label }, `${next === 'light' ? SUN : MOON}<span class="wide">${label}</span>`)
  b.onclick = () => {
    pickTheme(next)
    paintTheme()
    const swapped = themeButton()
    b.replaceWith(swapped)
    swapped.focus()
  }
  return b
}
