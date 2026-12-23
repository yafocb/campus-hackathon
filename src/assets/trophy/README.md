# src/assets/trophy

| 파일 | 내용 | 출처 |
| --- | --- | --- |
| `sheet.png` | 트로피 파츠 40종을 묶은 무손실 스프라이트 시트. 한 칸 96×96, 가로 8칸(01~08) × 세로 5줄. 줄 순서는 `base, cup, handles, badge, top`(카탈로그 slots 순서) | `design-reference/modular-pixel-trophy/parts/*.png` 40장을 그대로 타일링. 픽셀은 원본과 같다(무손실) |

파츠가 바뀌면 `design-reference/modular-pixel-trophy`의 `parts`와 `catalog.json`을 먼저 갱신한 뒤, 같은 규격(96×96 RGBA, slot별 8종)으로 이 시트를 다시 만들고 `src/core/trophy.ts`의 이름·layer도 맞춘다. 시트를 그리는 코드는 `src/ui/trophyArt.ts`, 조합을 뽑는 규칙은 `src/core/trophy.ts`에 있다.
