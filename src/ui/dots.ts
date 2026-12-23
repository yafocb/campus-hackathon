/** 다른 그림과 결이 맞게 16칸짜리 도트로 그린 작은 그림. 색은 글자색을 따른다 */
const dots = (path: string) => `<svg class="dot-art" viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`

export const SUN = dots('M7 0h2v3H7zM7 13h2v3H7zM0 7h3v2H0zM13 7h3v2h-3zM2 2h2v2H2zM12 2h2v2h-2zM2 12h2v2H2zM12 12h2v2h-2zM6 4h4v1h1v1h1v4h-1v1h-1v1H6v-1H5v-1H4V6h1V5h1z')
export const MOON = dots('M6 1h3v1H8v1H7v2H6v3h1v2h1v1h2v1h3v-1h2v1h-1v1h-1v1h-2v1H5v-1H4v-1H3v-1H2v-2H1V6h1V4h1V3h1V2h2z')
export const EXIT = dots('M1 1h8v2H3v10h6v2H1zM6 7h5V4h1v1h1v1h1v1h1v2h-1v1h-1v1h-1v1h-1V9H6z')
