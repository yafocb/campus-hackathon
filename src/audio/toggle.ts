/*
 * 저장되는 켜짐/꺼짐 상태 한 조각. 소리 버튼(음악+날씨 효과음)이 이걸 쓴다.
 * DOM·Web Audio와 무관한 순수 모듈이라 그대로 테스트한다. 저장소는 밖에서 주입한다.
 */

/** localStorage와 모양이 같은, 최소한의 저장소 */
export interface Store {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface Toggle {
  /** 지금 켜져 있는지 */
  get(): boolean
  /** 값을 정하고, 바뀌면 저장하고 구독자에게 알린다 */
  set(on: boolean): void
  /** 켜짐↔꺼짐 */
  toggle(): boolean
  /** 값이 바뀔 때 부른다. 끊는 함수를 돌려준다 */
  subscribe(fn: (on: boolean) => void): () => void
}

/**
 * 저장되는 토글을 만든다. 저장소가 없거나(테스트/SSR) 깨져 있으면 기본값으로 동작한다.
 * 저장 값은 '1'(켜짐)/'0'(꺼짐)만 쓴다. 그 밖의 값은 기본값으로 본다.
 */
export const createToggle = (store: Store | null, key: string, dflt = true): Toggle => {
  const read = (): boolean => {
    try {
      const v = store?.getItem(key)
      return v === '1' ? true : v === '0' ? false : dflt
    } catch {
      return dflt
    }
  }
  let on = read()
  const subs = new Set<(on: boolean) => void>()
  const set = (next: boolean) => {
    if (next === on) return
    on = next
    try {
      store?.setItem(key, on ? '1' : '0')
    } catch {
      /* 저장 못 해도 그 세션 동안은 동작한다 */
    }
    subs.forEach((fn) => fn(on))
  }
  return {
    get: () => on,
    set,
    toggle: () => {
      set(!on)
      return on
    },
    subscribe: (fn) => {
      subs.add(fn)
      return () => subs.delete(fn)
    },
  }
}
