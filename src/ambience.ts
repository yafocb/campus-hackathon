/*
 * 소리·날씨를 화면 상태에 맞춰 켜고 끄는 가운데 지휘자.
 * main의 render가 그릴 때마다 sync()를 한 번 부른다. 안에서 '지금 무엇이 켜져야 하는지'를
 * 직전과 비교해(diff) 실제로 바뀔 때만 움직이므로, 같은 화면을 여러 번 다시 그려도 소리가 끊기지 않는다.
 *
 *  - 섬 지도(campus): 날씨 그림·효과음을 켠다. 배경음악은 끈다.
 *  - 방(workspace): 지금 컨셉(세계관)의 배경음악을 켠다 (컨셉이 바뀌면 겹치며 넘어간다). 날씨는 끈다.
 *  - 그 밖(메인·로그인 등): 모두 끈다.
 */
import { armAutoStart } from './audio/context'
import { playConcept, stopMusic } from './audio/music'
import { createWeather } from './weather/engine'
import { state, worldHere } from './state/store'
import type { WorldId } from './core/worlds'

const weather = createWeather()
let musicWorld: WorldId | null = null

export const syncAmbience = (): void => {
  armAutoStart()

  // ── 날씨 (섬에서만) ──
  // .atlas 안에 넣어 지도와 함께 움직이고 커지게 한다 (좌표를 NAT 고정값으로 쓸 수 있다)
  if (state.screen === 'campus') {
    const host = document.querySelector<HTMLElement>('.isles .atlas')
    if (host) weather.attach(host)
  } else {
    weather.detach()
  }

  // ── 배경음악 (방에서만) ──
  if (state.screen === 'workspace') {
    const world = worldHere().id
    if (world !== musicWorld) {
      musicWorld = world
      playConcept(world)
    }
  } else if (musicWorld !== null) {
    musicWorld = null
    stopMusic()
  }
}
