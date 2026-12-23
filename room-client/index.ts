/**
 * 모각팀플 공용 공간 연결 코드. 앱은 이 폴더에서 가져다 쓴다.
 *
 *   import { RoomClient, Interpolator } from '../room-client'
 *
 * 메시지 형식(protocol)·연결 코드(client)·보간 계산(interpolate)을 한곳에서 내보낸다.
 */
export * from './protocol'
export * from './interpolate'
export * from './client'
