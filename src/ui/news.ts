import { pct } from './dom'
import { autoToast, readyToasts } from './toast'
import { overallProgress, state, subscribe } from '../state/store'
import { takeTold } from '../state/told'

/** 내가 방금 한 일을 알린다. 누르고 나면 목록에서 사라지기만 해서, 잘 된 것인지 알 수 없었다 */

/** 기록 뒤에 붙은 이유나 내용은 떼고, 진척도가 움직였으면 얼마나 움직였는지 붙인다 */
export const newsText = (said: string, was = '', now = ''): string =>
  `${said.split(': ')[0]}${was && was !== now ? ` · 진척도 ${was} → ${now}` : ''}`

/** 지난번에 그렸을 때의 프로젝트별 진척도 */
let rates: Record<string, string> = {}
const ratesNow = () => Object.fromEntries(state.quests.filter((q) => q.startedAt).map((q) => [q.id, pct(overallProgress(q))]))

/** 앱을 열 때 한 번. 그다음부터는 상태가 바뀔 때마다 방금 내가 한 일이 있는지 본다 */
export const watchNews = () => {
  readyToasts()
  takeTold()
  rates = ratesNow()
  subscribe(() => {
    const said = takeTold()
    const was = rates[state.current]
    rates = ratesNow()
    const now = rates[state.current]
    // 화면을 다 그린 뒤에 띄운다. 새 화면의 버튼을 보고 비켜 갈 자리를 정한다
    if (said) queueMicrotask(() => autoToast(newsText(said, was, now)))
  })
}
