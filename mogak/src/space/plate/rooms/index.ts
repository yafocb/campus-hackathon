import type { PlateDef } from '../types.ts'
import { cafe } from './cafe.ts'

/** 작업실로 쓰는 그림 룸. 세계관 이름으로 찾는다. */
export const PLATES: Record<string, PlateDef> = { cafe }

export const plateOf = (world: string) => PLATES[world] ?? cafe
