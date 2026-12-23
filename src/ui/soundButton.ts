/*
 * 소리 버튼 하나. 섬 지도와 방의 위쪽 버튼 줄에 같은 모양(.frame)으로 들어간다.
 * 끄면 배경음악과 날씨 효과음이 함께 꺼진다 (날씨 그림은 계속 나온다).
 * 기본은 켜짐. 선택은 저장되어 새로고침해도 유지된다. aria-pressed와 한국어 이름을 붙인다.
 */
import { h } from './dom'
import { soundOn, unlock } from '../audio/context'

const label = (on: boolean) => (on ? '소리 끄기' : '소리 켜기')

/** 화면에 올라와 있는 모든 소리 버튼의 상태를 지금 값에 맞춘다 */
const refresh = () => {
  for (const el of document.querySelectorAll<HTMLButtonElement>('.sound-btn')) {
    const on = soundOn.get()
    el.setAttribute('aria-pressed', String(on))
    el.title = label(on)
    el.setAttribute('aria-label', label(on))
  }
}
soundOn.subscribe(refresh)

/** 소리 버튼 요소를 만든다. 위쪽 버튼 줄에 그대로 넣으면 된다 */
export const soundButton = (): HTMLButtonElement => {
  const on = soundOn.get()
  const btn = h('button', {
    class: 'frame sound-btn',
    'aria-pressed': String(on),
    'aria-label': label(on),
    title: label(on),
  }, '<i class="ico-sound" aria-hidden="true"></i>') as HTMLButtonElement
  btn.onclick = () => {
    unlock() // 첫 클릭에 브라우저의 소리 차단을 푼다
    soundOn.toggle()
  }
  return btn
}
