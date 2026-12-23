/**
 * 주소(#/…)와 뒤로 가기의 규칙. 브라우저를 모르는 계산만 둔다. 실제로 주소를 바꾸는 일은 ui/route.ts가 한다.
 * #/ 대시보드, #/p/프로젝트/탭, #/new/단계/쪽, #/campus, #/space/장소/창
 */

/** 새 프로젝트를 만드는 화면들 */
export const MAKING = ['landing', 'brief', 'survey', 'game', 'assign'] as const
export type Making = (typeof MAKING)[number]
export const isMaking = (s: string): s is Making => (MAKING as readonly string[]).includes(s)

export interface Route {
  screen: 'home' | 'project' | 'campus' | 'workspace' | Making
  /** 프로젝트의 id */
  quest?: string
  /** 프로젝트 화면의 탭. 3D 공간에서는 할 일 창의 탭 */
  page?: string
  /** 만드는 화면 안에서 보던 쪽. 화면에 보이는 숫자처럼 1부터 센다 */
  step?: number
  place?: string
  panel?: string
}

/** 손으로 고친 주소에 깨진 글자가 있어도 앱이 멈추지 않게 */
const decode = (s: string): string => {
  try {
    return decodeURIComponent(s)
  } catch {
    return ''
  }
}

/** 모르는 주소는 대시보드로 읽는다 */
export const readHash = (hash: string): Route => {
  const [head, a = '', b = '', c = ''] = hash.replace(/^#?\/?/, '').split('/').map(decode)
  if (head === 'p' && a) return { screen: 'project', quest: a, page: b }
  if (head === 'new' && isMaking(a)) return { screen: a, step: Math.max(0, Math.floor(Number(b)) || 0) }
  if (head === 'campus') return { screen: 'campus' }
  if (head === 'space' && (a === 'office' || a === 'room')) return { screen: 'workspace', place: a, panel: b, page: c }
  return { screen: 'home' }
}

export const writeHash = ({ screen, quest, page, step, place, panel }: Route): string => {
  const parts =
    screen === 'home' ? []
    : screen === 'project' ? ['p', quest, page]
    : screen === 'campus' ? ['campus']
    : screen === 'workspace' ? ['space', place, panel, page]
    : ['new', screen, step]
  return `#/${parts.filter((x) => !!x).map((x) => encodeURIComponent(String(x))).join('/')}`
}

/* ---------------- 뒤로 가기 ---------------- */

type Alive = (address: string) => boolean

/** 끝에서부터 이제 없는 화면이 몇 개 이어지는지: 지운 프로젝트, 이미 시작한 프로젝트를 만들던 단계 */
export const goneCount = (trail: string[], alive: Alive): number => {
  let n = 0
  while (n < trail.length && !alive(trail[trail.length - 1 - n])) n++
  return n
}

/**
 * 지나온 주소(trail, 마지막이 지금)에서 next로 갈 때 기록을 어떻게 남길지. 숫자면 그만큼 뒤로 돌아간다.
 * 새 화면은 쌓고, 닫거나 이전을 누른 것은 왔던 자리로 돌아간다. 그래야 뒤로 가기가 닫은 창을 다시 열지 않는다.
 */
export const moveTo = (trail: string[], next: string, alive: Alive = () => true): 'stay' | 'push' | 'replace' | number => {
  const [before, now] = [trail.at(-2), trail.at(-1)]
  if (now === next) return 'stay'
  if (now === undefined) return 'replace'

  // 되돌아가도 볼 것이 없는 화면은 걷어 낸다. 남는 자리가 없으면 맨 앞자리를 고쳐 쓴다
  const gone = goneCount(trail, alive)
  if (gone) return (gone < trail.length ? -gone : 1 - gone) || 'replace'

  const [from, to] = [readHash(now), readHash(next)]
  // 3D 공간의 창은 한 번에 하나만 열려서 한 겹으로 친다. 다른 창으로 바꿔도 뒤로 한 번이면 닫힌다
  const window = from.screen === 'workspace' && to.screen === 'workspace' && from.place === to.place && !!from.panel
  if (window && to.panel) return 'replace'
  if (before === next && (window || (isMaking(from.screen) && isMaking(to.screen)))) return -1
  return window ? 'replace' : 'push'
}
