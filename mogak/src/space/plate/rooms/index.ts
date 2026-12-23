import type { PlateDef } from '../types.ts'
import { cafe } from './cafe.ts'
import { cyber } from './cyber.ts'
import { fantasy } from './fantasy.ts'
import { modern } from './modern.ts'
import { sf } from './sf.ts'
import { steam } from './steam.ts'

/** 작업실로 쓰는 그림 룸. 세계관 이름으로 찾는다. */
export const PLATES: Record<string, PlateDef> = { cafe, modern, fantasy, steam, cyber, sf }

export const plateOf = (world: string) => PLATES[world] ?? cafe
