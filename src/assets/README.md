# src/assets

| 파일 | 내용 | 출처 |
| --- | --- | --- |
| `people/*.webp` | 캐릭터 10종의 동작. 한 장에 가로 8칸 × 세로 6줄(대기, 걷기, 달리기, 작업, 손 흔들기, 작업 완료), 한 칸 100×150 | 팀 디자인. `varsity`는 `design-reference/동작 애니메이션`, 나머지 9종은 `design-reference/캐릭터 시안`의 정면 그림을 머리, 몸, 팔, 다리로 잘라 관절별로 움직인 동작 |
| `people/desk.webp` | 빈 책상 (작업 동작과 같은 자리) | 팀 디자인 |
| `portraits.webp` | 캐릭터 정면 그림. 왼쪽부터 `src/core/growth.ts`의 `SUITS` 순서 | 팀 디자인 |
| `icons.webp` | 아이콘 16개 | `design-reference/UI 에셋` |
| `worlds/*.webp` | 세계관 그림 6장 | `design-reference/환경 팔레트` |
| `tiles/<장소>-<번호>.webp` | 장소 다섯 곳의 벽과 가구 그림(2~15번). 어디에 놓을지는 `src/scene/layouts.ts`에 적는다 | `design-reference/가구 에셋`의 장소별 시트에서 한 개씩 오려 냈다 |
| `furniture/<묶음>-<이름>.webp` | 새 가구 80종(`fa` 판타지, `mo` 현대, `st` 스팀, `cy` 사이버, `sp` 우주)과 개인 공간 가구 16종(`my`) | `design-reference/실내 가구 확장팩`, `design-reference/my-room-music` |
| `floor/floor-*.webp`, `floor/carpet-*.webp` | 이음매 없이 이어지는 바닥과 양탄자 | `design-reference/가구 에셋`의 바닥 타일(0, 1번)을 펴서 이었다 |
| `floor/portal-*.webp` | 섬으로 나가는 포탈의 동작. 가로 6칸 × 세로 4줄. `office`는 작업실, `room`은 내 방 | `design-reference/포털과 가구 애니메이션` |
| `pixelroborobo.woff` | 픽셀로보로보체 (제목용 픽셀 글꼴). `@font-face`는 `pixelroborobo.css` 하나에 두고, 쓰는 페이지가 그 파일을 import 한다 | babaisyou531 (babaisyou531@gmail.com), SIL Open Font License 1.1. 제작자 페이지 https://babaisyou531.wixsite.com/pixelroborobo (라이선스 고지가 이미지로 들어 있어 텍스트 검색이 안 됨). 라이선스 전문은 같은 폴더의 `OFL.txt` |
| `pixelroborobo.css` | 위 글꼴의 `@font-face` 정의 하나. 앱(`src/ui/theme.css`)과 `avatar.html`(`src/builder.ts`) 모두 이 파일을 import 한다 | — |
| `OFL.txt` | 픽셀로보로보체의 SIL Open Font License 1.1 전문 | https://openfontlicense.org/documents/OFL.txt |
| `games/joker.webp` (720×1116), `games/atlas.webp` (1254×1254), `games/hand.webp` (760×382), `games/art.webp` (736×1104), `games/back.webp` (736×1050) | '게임처럼 나누기'(운명의 카드·룰렛·타로)의 그림. 조커 카드, 카드·타로 앞면 아틀라스, 섞는 손, 룰렛·타로 배경, 타로 뒷면. 게임을 열 때만 받도록 `src/ui/miniPlay.ts`에서 늦게 불러온다 | 팀원 포크 `github.com/khgood611-commits/campus-hackathon` 커밋 `8c7587a`의 `public/Mogak-Landing-Naver.html`에 base64로 박혀 있던 webp를 그대로 꺼냈다(다시 압축·수정하지 않음) |
| `games/thumb-card.webp`, `thumb-wheel.webp`, `thumb-tarot.webp` (각 160px 높이, 수 KB) | 새 프로젝트 화면의 게임 고르기 썸네일. 큰 그림을 받지 않고 미리 보여 주려고 따로 만든 작은 그림 | 위 `atlas`·`art`·`back`에서 오려 줄였다 |

새 동작 그림이 나오면 같은 칸 크기로 정리해 `people/`의 같은 이름 파일만 바꾸면 된다.
