/*
 * 팀 작업실에서 "누구를 그릴지" 정하는 순수 계산. DOM도 앱 상태도 쓰지 않아 따로 시험할 수 있다.
 * team.ts가 이 함수를 team.peers(연결)와 이 프로젝트의 팀원 목록에 맞춰 부른다.
 */

/** 그릴지 정할 때 보는 연결 한 건의 최소 정보 */
export interface PeerRow {
  /** 서버가 준 임시 연결 id */
  id: string
  /** 이 연결이 프로젝트의 누구인지(팀원 id). 섬에서 잘못 흘러온 연결 등은 없을 수 있다 */
  uid?: string
  /** 마지막으로 움직인 때(ms). 같은 사람이 여러 기기로 붙었을 때 고르는 데 쓴다 */
  lastMoveAt: number
}

/**
 * 받은 연결 가운데 화면에 그릴 것을 고른다.
 *  - uid가 없는 연결은 그리지 않는다.
 *  - 이 프로젝트의 진짜 팀원 목록(teamReal)에 있는 uid만 그린다. (목록에 없으면, 방금 들어와 아직
 *    목록이 안 맞춰졌거나 모르는 연결이다. 어느 쪽이든 목록이 그 사람을 담기 전에는 그리지 않는다.)
 *  - 내 uid(myUid)는 뺀다. 내 다른 기기가 내 화면에 따로 나오지 않게 한다.
 *  - 한 사람(uid)이 여러 기기로 붙었으면 마지막에 움직인 연결 하나만 남긴다.
 * 돌려주는 값: 그릴 연결 id → 그 사람의 팀원 id(uid).
 */
export const pickTeamPeers = (
  peers: Iterable<PeerRow>,
  teamReal: ReadonlySet<string>,
  myUid: string,
): Map<string, string> => {
  const best = new Map<string, { id: string; at: number }>() // uid → 고른 연결
  for (const p of peers) {
    if (!p.uid || p.uid === myUid || !teamReal.has(p.uid)) continue
    const cur = best.get(p.uid)
    if (!cur || p.lastMoveAt > cur.at) best.set(p.uid, { id: p.id, at: p.lastMoveAt })
  }
  const out = new Map<string, string>()
  for (const [uid, { id }] of best) out.set(id, uid)
  return out
}
