# src/assets

| 파일 | 내용 | 출처 |
| --- | --- | --- |
| `people/*.webp` | 캐릭터 10종의 동작. 한 장에 가로 8칸 × 세로 6줄(대기, 걷기, 달리기, 작업, 손 흔들기, 작업 완료), 한 칸 100×150 | 팀 디자인. `varsity`는 `design-reference/동작 애니메이션`, 나머지 9종은 `design-reference/캐릭터 시안`의 정면 그림을 머리, 몸, 팔, 다리로 잘라 관절별로 움직인 동작 |
| `people/desk.webp` | 빈 책상 (작업 동작과 같은 자리) | 팀 디자인 |
| `portraits.webp` | 캐릭터 정면 그림. 왼쪽부터 `src/core/growth.ts`의 `SUITS` 순서 | 팀 디자인 |
| `icons.webp` | 아이콘 16개 | `design-reference/UI 에셋` |
| `worlds/*.webp` | 세계관 그림 6장 | `design-reference/환경 팔레트` |
| `pixelroborobo.woff` | 픽셀로보로보체 (제목용 픽셀 글꼴). `@font-face`는 `pixelroborobo.css` 하나에 두고, 쓰는 페이지가 그 파일을 import 한다 | babaisyou531 (babaisyou531@gmail.com), SIL Open Font License 1.1. 제작자 페이지 https://babaisyou531.wixsite.com/pixelroborobo (라이선스 고지가 이미지로 들어 있어 텍스트 검색이 안 됨). 라이선스 전문은 같은 폴더의 `OFL.txt` |
| `pixelroborobo.css` | 위 글꼴의 `@font-face` 정의 하나. 앱(`src/ui/theme.css`)과 `avatar.html`(`src/builder.ts`) 모두 이 파일을 import 한다 | — |
| `OFL.txt` | 픽셀로보로보체의 SIL Open Font License 1.1 전문 | https://openfontlicense.org/documents/OFL.txt |

새 동작 그림이 나오면 같은 칸 크기로 정리해 `people/`의 같은 이름 파일만 바꾸면 된다.
