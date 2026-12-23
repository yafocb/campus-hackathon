declare module '*.webp' {
  const url: string
  export default url
}

/** 빌드할 때 build.mjs 가 채워 넣는 정보 */
declare const __BUILD__: { source: string; commit: string; branch: string; builtAt: string }

/** --debug 빌드에서만 참. 자동 테스트가 내부 상태를 읽을 때 쓴다 */
declare const __DEBUG__: boolean
