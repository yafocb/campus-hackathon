import { bubbles, commit, me, setStatus, state } from '../../state/store.js'
import { leaveToCampus } from '../campus.js'

export const useStation = (kind: string) => {
  if (kind === 'exit') return leaveToCampus()
  if (kind === 'rest') {
    bubbles.set(me().id, { text: '☕', until: Date.now() + 4000 })
    return setStatus('잠깐 쉬는 중 ☕')
  }
  ;(state as { panel: string | null }).panel = kind === 'desk' ? 'tasks' : kind === 'board' ? 'team' : kind
  commit()
}
