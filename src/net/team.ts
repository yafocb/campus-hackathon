/*
 * 팀 작업실에서 "함께 쓰는 프로젝트의 진짜 팀원들"과 연결하는 가운데 지점.
 *
 * 연결 자체는 섬·방이 함께 쓰는 roomNet.ts에 있다. 여기서는 두 가지만 더 한다.
 *  1) 언제 붙을지: 함께 쓰는 프로젝트(quest().shared)의 작업실(office)에 있을 때만. 다른 화면·방이면 끊는다.
 *  2) 누구를 그릴지: 받은 팀원 id(uid)가 이 프로젝트의 진짜 팀원일 때만. 한 사람이 여러 기기로 붙으면 하나로 묶는다.
 *
 * 섬과 달리 팀 방에서는 내가 이 프로젝트의 누구인지(me().id)를 uid로 보낸다. 그래야 다른 팀원 화면이
 * 나를 알아보고 제자리의 가상 팀원 대신 진짜 나로 그린다. 이 id는 같은 프로젝트를 함께 쓰는 사람끼리만 오간다.
 *
 * 이름과 옷은 서버가 전해 준 값이 아니라 이 프로젝트에 있는 그 팀원의 것을 쓴다(화면 쪽에서). 그래서
 * 서버가 보내는 닉네임·겉모습을 그대로 믿지 않아도 되고, 가상 팀원과 같은 모습으로 자연스럽게 이어진다.
 */
import type { Look } from '../../room-client/index'
import { isReal } from '../core/shared'
import type { Member } from '../state/types'
import { me, quest, state, teamOf } from '../state/store'
import { pickTeamPeers } from './pickPeers'
import { myLook, RoomNet, type NetPeer } from './roomNet'

export { pickTeamPeers } from './pickPeers'

class TeamNet extends RoomNet {
  /** 함께 쓰는 프로젝트의 작업실에 들어올 때 붙는다. 내가 이 프로젝트의 누구인지(uid)를 함께 보낸다 */
  connect(code: string, nick: string, look: Look, uid: string): void {
    this.ensure({ kind: 'team', code }, nick, look, uid)
  }
}

export const team = new TeamNet()

/**
 * 이 기기의 주인 id. 서버에 보내는 uid와 "내 것 빼기"의 기준이다.
 * me()는 "지금 보는 사람"이라 가상 팀원으로 바꿀 수 있어, 그걸 쓰면 다른 사람 화면에서 내가 사라진다.
 * 주인은 언제나 state.people[0]이다.
 */
export const ownUid = (): string => state.people[0].id

/** 이 프로젝트의 진짜 팀원 id 집합 (가상 팀원과 나간 사람은 뺀다) */
export const realTeamIds = (): Set<string> => new Set(teamOf(quest()).filter((m) => isReal(m.id)).map((m) => m.id))

export interface TeamDrawPeer {
  /** 그릴 연결(서버 임시 id) */
  peerId: string
  /** 그 연결이 이 프로젝트의 어느 팀원인지. 이름·옷은 이 팀원 것을 쓴다 */
  member: Member
  peer: NetPeer
}

/**
 * 지금 화면에 그릴 팀원들. team.peers(연결)와 이 프로젝트의 팀원 목록을 맞춰,
 * 접속한 진짜 팀원만 그 사람의 member 정보와 함께 돌려준다. 화면 쪽은 이것만 보고 그린다.
 */
export const teamDrawList = (): TeamDrawPeer[] => {
  const q = quest()
  const rows = [...team.peers.values()].map((p) => ({ id: p.state.id, uid: p.state.uid, lastMoveAt: p.lastMoveAt }))
  const chosen = pickTeamPeers(rows, realTeamIds(), ownUid())
  const out: TeamDrawPeer[] = []
  for (const [peerId, uid] of chosen) {
    const member = q.team.includes(uid) ? teamOf(q).find((m) => m.id === uid) : undefined
    const peer = team.peers.get(peerId)
    if (member && peer) out.push({ peerId, member, peer })
  }
  return out
}

/** 지금 접속해 있는 진짜 팀원의 id 집합. 화면 쪽이 "이 사람은 그리지 말고 책상을 비워 둬라"에 쓴다 */
export const onlineTeamIds = (): Set<string> => new Set(teamDrawList().map((d) => d.member.id))

/** 함께 쓰는 프로젝트의 작업실에 있는지. 혼자 쓰는 프로젝트·내 방·다른 화면이면 아니다 */
export const inSharedOffice = (): boolean =>
  state.screen === 'workspace' && state.place === 'office' && !!quest().shared

/** 화면에 맞춰 팀 작업실 연결을 켜고 끈다. main의 render가 그릴 때마다 한 번 부른다 (syncIsland와 같은 방식) */
export const syncTeam = (): void => {
  if (inSharedOffice()) {
    const code = quest().project.inviteCode
    // uid는 이 기기의 주인(ownUid). 이름·옷은 보는 사람(me)의 것으로 보내되, 다른 사람은 그리기에
    // 쓰지 않고(프로젝트의 그 팀원 것을 쓴다) 참고만 한다.
    team.connect(code, me().name, myLook(), ownUid())
    team.setLook(myLook())
  } else {
    team.disconnect()
  }
}
