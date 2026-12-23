/*
 * Node에서 브라우저 WebSocket처럼 보이게 하는 얇은 어댑터.
 * 테스트·로드 스크립트가 실제 연결 코드(RoomClient)를 그대로 돌려 보기 위해 쓴다.
 * 브라우저 WebSocket과 달리 Node의 ws는 Origin 헤더를 직접 넣을 수 있고, 텍스트 프레임을 문자열로 바꿔 준다.
 */
import WS from 'ws'

export function makeNodeWS(origin: string): typeof WebSocket {
  class NodeWS {
    static readonly OPEN = 1
    readonly OPEN = 1
    onopen: ((ev: unknown) => void) | null = null
    onmessage: ((ev: { data: unknown }) => void) | null = null
    onclose: ((ev: { code: number; reason: string }) => void) | null = null
    onerror: ((ev: unknown) => void) | null = null
    private sock: WS

    constructor(url: string) {
      this.sock = new WS(url, { headers: { Origin: origin } })
      this.sock.on('open', () => this.onopen?.({}))
      this.sock.on('message', (d: WS.RawData, isBinary: boolean) => {
        this.onmessage?.({ data: isBinary ? d : d.toString() })
      })
      this.sock.on('close', (code: number, reason: Buffer) => this.onclose?.({ code, reason: reason?.toString() ?? '' }))
      this.sock.on('error', (e: unknown) => this.onerror?.(e))
    }

    get readyState(): number {
      return this.sock.readyState
    }

    send(data: string): void {
      this.sock.send(data)
    }

    close(code?: number, reason?: string): void {
      try {
        this.sock.close(code, reason)
      } catch {
        this.sock.terminate()
      }
    }
  }
  return NodeWS as unknown as typeof WebSocket
}

/** 날 것의 ws 연결 (일부러 잘못된 메시지를 보내는 테스트용) */
export function rawWS(url: string, origin: string): WS {
  return new WS(url, { headers: { Origin: origin } })
}
