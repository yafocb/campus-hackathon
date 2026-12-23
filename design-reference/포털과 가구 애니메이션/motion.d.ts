import type { Group } from 'three'
export type AssetId = 'home' | 'project' | 'street' | 'lantern' | 'crystal' | 'gear' | 'city' | 'arm'
export type Mode = 'idle' | 'near' | 'active'
export const catalog: Record<AssetId, [string, string, number]>
export function createAsset(id: AssetId, options?: {
  low?: boolean
  reduced?: boolean
  lights?: boolean
}): {
  root: Group
  update(seconds: number, mode?: Mode): void
  dispose(): void
}
