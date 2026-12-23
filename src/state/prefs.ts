import type { Screen } from './types'

/**
 * 이 기기에서만 기억하는 작은 설정: 밝은 화면, 닫은 안내.
 * 프로젝트 자료(save.ts)와 섞이지 않게 따로 둔다. 저장이 막힌 브라우저에서는 창을 닫을 때까지만 기억한다.
 */
const held = new Map<string, string>()
const keyOf = (name: string) => `teamquest:${name}`

export const recall = (name: string): string => {
  try {
    return localStorage.getItem(keyOf(name)) ?? held.get(name) ?? ''
  } catch {
    return held.get(name) ?? ''
  }
}

export const remember = (name: string, value: string): void => {
  held.set(name, value)
  try {
    localStorage.setItem(keyOf(name), value)
  } catch {
    // held에만 남긴다
  }
}

/* ---------------- 밝은 화면 ---------------- */

export type Theme = 'dark' | 'light'

/** 고르지 않았으면 어두운 화면이다. 기기 설정을 따라 저절로 바뀌지 않는다 */
export const themePicked = (): Theme => (recall('theme') === 'light' ? 'light' : 'dark')

export const pickTheme = (theme: Theme): void => remember('theme', theme)

/** 3D 공간과 캠퍼스 지도는 그림이 어두운 틀에 맞춰져 있어서 밝은 화면을 골라도 그대로 둔다 */
export const themeFor = (screen: Screen): Theme => (screen === 'workspace' || screen === 'campus' ? 'dark' : themePicked())
