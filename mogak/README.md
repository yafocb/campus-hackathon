# 모각팀플 소스

`design-reference/Mogak-Rooms.html` 을 만드는 소스다. HTML 은 빌드 결과이므로 직접 고치지 않는다.

저장소에 있던 HTML 은 압축된 빌드 파일뿐이라 여기서 소스를 되살렸다. 원래 소스가 있으면 그쪽을 기준으로 합치는 편이 낫다.

## 실행과 빌드

저장소 맨 위에서 `npm ci` 를 한 번 한 뒤:

| 할 일 | 명령 |
| --- | --- |
| 로컬에서 보며 고치기 | `node mogak/dev.mjs` → http://localhost:5174 |
| HTML 새로 만들기 | `node mogak/build.mjs` |
| HTML 이 최신인지 확인 | `node mogak/build.mjs --check` |
| 타입 검사 | `npx tsc -p mogak` |

빌드한 HTML 의 `<meta name="mogak-build">` 와 대시보드의 시연 도구 안에 소스 지문, 커밋, 빌드 시각이 적힌다. 소스를 고쳤으면 HTML 도 새로 만들어 같이 커밋한다.

## 폴더

- `src/state` 저장과 업무 데이터. 화면은 모두 `store.js` 하나를 읽고 쓴다. 시설물 기록은 `extras.ts`, 다른 창 반영은 `sync.ts`.
- `src/domain` 역할 배정, 일정, 기여도 같은 계산. 화면과 저장을 모른다.
- `src/ui` 페이지. 시설물이 여는 화면은 `src/ui/facilities`.
- `src/space` 3D 화면. 팀 작업실은 `office.ts` 와 `plate/`, 내 방은 `room.js`.
- `assets` 그림과 글꼴, `vendor` 원본 HTML 에 들어 있던 three.js r171.

`.js` 는 되살린 코드, `.ts` 는 새로 쓴 코드다.

## 작업실 방

방 하나는 그림 한 장과 배치 파일 하나다 (`src/space/plate/rooms/*.ts`). 좌표는 모두 그림 픽셀이다.

- `floor`, `solids` 걸을 수 있는 바닥과 막힌 곳
- `covers` 캐릭터를 가리는 가구의 윤곽(`cut`)과 바닥에 닿는 선(`base`)
- `seats` 앉는 자리, `stations` 시설물 (고유 ID, 자리, 쓸 수 있는 거리, 기능)

시설물이 여는 기능은 `kind` 로 `src/ui/facilities/index.ts` 와 이어진다.

## 데이터

- 업무와 기록은 브라우저 `localStorage` 의 `teamquest:2`, 파일은 IndexedDB `teamquest` 에 있다. 서버가 없어서 다른 기기와는 공유되지 않는다.
- 진척도는 검토가 끝난 업무의 예상 시간으로만 오른다. 올리기만 한 결과물은 세지 않는다.
- 역할 추천은 `src/domain/split.js` 의 규칙 계산이다. 외부 AI 를 부르지 않으며 API 키도 없다.
