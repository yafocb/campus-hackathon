/*
 * 홈 섬에서 "진짜 다른 사람들"과 연결하는 가운데 지점.
 *
 * 연결 자체는 섬·방이 함께 쓰는 roomNet.ts에 있고, 여기서는 "섬 화면일 때만 붙는다"는 판단만 한다.
 * 섬을 떠나면(방·대시보드 등) 끊는다. 못 붙거나 한도가 차도 섬은 혼자 잘 돌아간다.
 *
 * 섬에는 모르는 사람이 많고 팀원 id(uid)는 바뀌지 않는 값이라, 섬에는 uid를 절대 보내지 않는다.
 */
import type { Look } from '../../room-client/index'
import { me, state } from '../state/store'
import { myLook, ROOM_URL, RoomNet, type NetPeer } from './roomNet'

export { ROOM_URL }
/** 예전 이름 (campusPeers 등이 쓰던 형태). roomNet의 NetPeer와 같다 */
export type IslandPeer = NetPeer

class IslandNet extends RoomNet {
  /** 섬에 들어올 때 붙는다. uid는 넣지 않는다(섬에서는 서로 모르는 사이) */
  connect(nick: string, look: Look): void {
    this.ensure({ kind: 'island' }, nick, look)
  }
}

export const island = new IslandNet()

/** 화면에 맞춰 섬 연결을 켜고 끈다. main의 render가 그릴 때마다 한 번 부른다 (ambience와 같은 방식) */
export const syncIsland = (): void => {
  if (state.screen === 'campus') {
    island.connect(me().name, myLook())
    island.setLook(myLook())
  } else {
    island.disconnect()
  }
}
