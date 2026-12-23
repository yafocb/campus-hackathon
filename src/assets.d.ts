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
}
