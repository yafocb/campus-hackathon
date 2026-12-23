/**
 * 탭 버튼 줄(.tabs)을 화면 낭독기가 탭으로 알아듣게 하고 방향키로 옮겨 다니게 한다.
 * 다시 그릴 때마다 한 번 부른다. 내용은 탭 줄 바로 다음 칸(없으면 탭 줄을 담은 칸의 다음 칸)에 있다고 본다.
 */
export const dressTabs = (root: ParentNode): void =>
  root.querySelectorAll<HTMLElement>('.tabs').forEach((bar, n) => {
    const tabs = [...bar.querySelectorAll<HTMLButtonElement>('button')]
    const panel = (bar.nextElementSibling ?? bar.parentElement?.nextElementSibling) as HTMLElement | null
    bar.setAttribute('role', 'tablist')
    tabs.forEach((tab, i) => {
      const on = tab.getAttribute('aria-selected') === 'true'
      tab.setAttribute('role', 'tab')
      tab.id ||= `tab-${n}-${i}`
      // Tab 키로는 고른 탭에만 멈춘다. 나머지는 방향키로 간다
      tab.tabIndex = on ? 0 : -1
      if (!on || !panel) return
      panel.id ||= `tab-${n}-panel`
      panel.setAttribute('role', 'tabpanel')
      panel.setAttribute('aria-labelledby', tab.id)
      tab.setAttribute('aria-controls', panel.id)
    })
    bar.addEventListener('keydown', (e) => {
      const at = tabs.indexOf(e.target as HTMLButtonElement)
      const keys: Record<string, number> = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }
      const to = keys[e.key]
      if (at < 0 || to === undefined) return
      e.preventDefault()
      const next = tabs[(to + tabs.length) % tabs.length]
      next.focus()
      next.click()
    })
  })
