import { commit } from '../state/store.js'
import { saveHealth } from '../state/storage.js'
import { el } from './dom.js'

let box: HTMLElement | null = null

/** 저장이 막혔을 때만 화면 위에 뜨는 알림 */
export const saveAlert = () => {
  const bad = saveHealth.failed || saveHealth.files
  if (!bad) {
    box?.remove()
    box = null
    return
  }
  if (!box) {
    box = el('div', { class: 'save-alert', role: 'alert' }) as HTMLElement
    document.body.appendChild(box)
  }
  box.innerHTML = saveHealth.failed
    ? '<p><b>바꾼 내용을 저장하지 못했어요.</b> 브라우저 저장 공간이 가득 찼거나 막혀 있어요. 이 창을 닫으면 방금 바꾼 내용이 사라져요.</p><button class="btn sm">다시 저장</button>'
    : '<p><b>파일을 저장하지 못했어요.</b> 파일 이름은 남지만 새로고침하면 내용을 다시 받을 수 없어요.</p><button class="btn sm">알겠어요</button>'
  box.querySelector('button')!.onclick = () => {
    saveHealth.files = false
    commit()
  }
}
