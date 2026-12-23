import { bubbles, commit, me, setStatus, state } from '../../state/store.js'
import { leaveToCampus } from '../campus.js'
import { archiveView } from './archive.ts'
import { boardView } from './board.ts'
import { deskView } from './desk.ts'
import { meetingView } from './meeting.ts'
import { noticeView } from './notice.ts'
import { stageView } from './stage.ts'

/** 시설물이 여는 화면. 방마다 그림은 달라도 기능은 여기 하나로 같다. */
export const FACILITIES: Record<string, { icon: string; title: string; view: () => HTMLElement }> = {
  desk: { icon: 'tasks', title: '내 책상', view: deskView },
  board: { icon: 'team', title: '팀 칠판', view: boardView },
  notice: { icon: 'bell', title: '안내판', view: noticeView },
  meeting: { icon: 'chat', title: '회의 테이블', view: meetingView },
  archive: { icon: 'bag', title: '자료실', view: archiveView },
  stage: { icon: 'star', title: '발표 공간', view: stageView },
}

/** 시설물 하나를 쓴다. 내 방 진열장은 기존 트로피 화면을 연다. */
export const useStation = (kind: string) => {
  if (kind === 'exit') return leaveToCampus()
  if (kind === 'rest') {
    bubbles.set(me().id, { text: '☕', until: Date.now() + 4000 })
    return setStatus('잠깐 쉬는 중 ☕')
  }
  if (!FACILITIES[kind] && kind !== 'trophy') return
  ;(state as { panel: string | null }).panel = kind
  commit()
}
