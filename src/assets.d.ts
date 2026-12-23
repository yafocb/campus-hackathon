declare module '*.webp' {
  const url: string
  export default url
}

declare module '*.png' {
  const url: string
  export default url
}

interface ImportMeta {
  /** Vite가 여러 파일을 한꺼번에 묶어 준다 (src/assets/tiles/*.webp) */
  glob: (pattern: string, options?: { eager?: boolean; query?: string; import?: string }) => Record<string, string>
  /** 빌드 환경변수 (VITE_ 로 시작하는 것만 노출된다) */
  readonly env: Record<string, string | undefined>
}
