export const ROLES = [
  { key: 'planning', label: '기획 · 리서치', emoji: '🔍', dreaded: false, color: '#8ab4ff' },
  { key: 'design', label: '디자인 · UI', emoji: '🎨', dreaded: false, color: '#c89bff' },
  { key: 'frontend', label: '프론트엔드', emoji: '🧩', dreaded: false, color: '#7cf3c4' },
  { key: 'backend', label: '백엔드 · 데이터', emoji: '🗄️', dreaded: false, color: '#6fd8e8' },
  { key: 'deck', label: 'PPT · 문서', emoji: '📑', dreaded: true, color: '#ffb86b' },
  { key: 'present', label: '발표', emoji: '🎤', dreaded: true, color: '#ff6b8a' },
  { key: 'pm', label: '일정 · 조율', emoji: '🗓️', dreaded: false, color: '#f7e36b' },
]

export const roleOf = (n) => ROLES.find((e) => e.key === n) ?? ROLES[0]

export const zeroByRole = () => Object.fromEntries(ROLES.map((n) => [n.key, 0]))
