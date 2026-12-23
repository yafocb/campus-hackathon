# 모각팀플

> 무임승차 없는 팀플.

과제 안내문에서 할 일을 뽑아 **똑같은 몫**으로 나누고, 결과물을 **서로 확인**하며 끝까지 가게 돕는 웹 서비스.
3D 작업실에 모여 서로의 진척도를 **캐릭터 상태창**으로 확인한다.

레퍼런스(`code-alone-together`)와 같은 결의 스택 — **Vite + TypeScript + three.js**, 프레임워크 없음.

## 실행

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # 타입체크 + 프로덕션 빌드
```

## 배포 (GitHub → Vercel)

`main` 에 push하면 Vercel이 자동으로 빌드·배포합니다. 설정은 `vercel.json` 에 들어 있어요.

| 항목 | 값 |
| --- | --- |
| Framework Preset | Vite (자동 감지) |
| Install Command | `npm ci` |
| Build Command | `npm run build` (타입체크 포함) |
| Output Directory | `dist` |
| Node | 20 이상 |

**최초 연결 1회만:**

1. [vercel.com/new](https://vercel.com/new) → GitHub 계정 연동 → 이 저장소 Import
2. 설정은 `vercel.json` 을 읽어서 자동으로 채워지므로 그대로 Deploy
3. 이후 `main` push → Production, 다른 브랜치/PR push → Preview URL 자동 생성

> 환경변수 없이도 배포된다. AI는 아래 [AI 연결하기](#ai-연결하기)를 본다. 나중에 Supabase 같은 것을 붙이면
> Vercel 프로젝트 Settings → Environment Variables 에 넣고,
> 클라이언트에서 쓸 값만 `VITE_` 접두사를 붙입니다 (접두사가 붙은 값은 번들에 그대로 노출되니 비밀키는 금지).

## AI 연결하기

AI는 두 가지를 돕는다. 안내문에서 할 일 · 날짜 · 제출 조건을 뽑고, 확인하기 전에 결과물을 먼저 살펴본다. **정하는 것은 늘 사람이다.** AI는 체크를 대신하지 않고, 누가 무엇을 맡을지는 AI가 아니라 계산으로 정한다.
연결하지 않았거나 AI가 답하지 못하면 정해진 규칙으로 뽑고, 누가 뽑은 목록인지 화면에 적는다. `npm run dev`와 파일 하나로 묶은 시연판에는 서버 함수가 없어서 늘 규칙으로 뽑는다.

브라우저 → `api/ai.js`(서버 함수) → [Vercel AI Gateway](https://vercel.com/docs/ai-gateway) 순서로 묻는다.

1. Vercel에 배포한다. 함수가 프로젝트의 신분증(OIDC)으로 묻기 때문에 **따로 넣을 열쇠가 없다**
2. 팀에 AI Gateway 크레딧이 있어야 한다. 처음이면 Vercel의 AI Gateway 화면에서 결제 수단을 등록해야 무료 크레딧이 열린다. 쓸 수 있는 금액(Budget)도 여기서 정해 둔다
3. 배포한 주소의 `/api/ai`를 열어 `{"ready":true}`가 나오는지 보고, 새 프로젝트를 하나 만들어 본다

| 환경 변수 (모두 안 넣어도 된다) | 쓰임 |
| --- | --- |
| `AI_MODEL` | 다른 모델을 쓸 때. 기본값은 `api/ai.js`의 `DEFAULT_MODEL` |
| `AI_GATEWAY_API_KEY` | OIDC 대신 열쇠로 물을 때 |
| `AI_BASE_URL` | 시험할 때 가짜 AI의 주소 |

열쇠는 Vercel의 환경 변수에만 넣는다. 저장소에도, `VITE_`로 시작하는 변수에도 넣지 않는다.

AI가 안 되면 `/api/ai` 응답의 `reason`과 Vercel의 Logs를 본다.

| `reason` | 까닭 |
| --- | --- |
| `not-ready` | OIDC가 꺼져 있거나 열쇠가 틀림 |
| `no-credit` | 크레딧을 다 썼거나 결제 수단을 등록하지 않음 |
| `too-many` | 한 곳에서 10분에 20번을 넘게 물었거나 AI Gateway의 한도에 걸림 |
| `too-slow`, `failed` | 45초 안에 답이 없음, 모델 이름이 틀렸거나 AI가 잘못 답함 |

이름 · 학번 · 연락처는 브라우저에서 가리고, 연락처는 서버에서 한 번 더 가린다. 안내문은 8,000자, 글 파일(txt · md · csv · json)은 6,000자까지만 보내고, 파일 이름은 보내지 않는다. 링크 안이나 PDF · PPT · 한글 파일은 AI가 보지 못하고, 화면에도 그렇게 적는다.

## 화면 흐름

```
닉네임 입장 (앱을 새로 열면 언제나 여기서 시작한다. 같은 탭에서 새로고침하면 보던 화면으로 돌아간다. 계정이나 비밀번호는 없다)
대시보드 (시연용 프로젝트 3개가 들어 있다)
  ├─ 지금 답할 것(확인 · 찬반 · 도움 · 맡을 사람 찾기) · 내 할 일 · 프로젝트 · 최근 활동
  ├─ 프로젝트: 내 할 일 · 전체 작업 · 팀 · 자료실 · 토론
  │            모두 끝나면 제출했다고 알리기 → 다른 팀원이 확인하고 마치기 → 조건을 채운 팀원에게 트로피
  ├─ + 새 프로젝트: 팀원과 안내문 → (AI가 읽기) → 날짜 · 제출 조건 · 할 일 확인(한 묶음씩) → 역량 테스트(한 문제씩) → 기피 업무 게임 → 배정과 이유 → 시작
  │                 (게임처럼 나누기를 고르면 역량 테스트를 건너뛴다)
  └─ 캠퍼스 입장: 지도를 걸어서 작업실이나 내 방 문으로 간다 (프로젝트 화면에서는 작업실로 바로 들어간다)
       ├─ 작업실: 공간(세계관) · 내 할 일 · 팀 · 채팅 · 옷장 · 시점
       └─ 내 방: 공간(세계관) · 꾸미기 · 트로피 · 옷장 · 시점
```

3D 공간은 처음 입장할 때 한 번 만든다. 3D가 안 되는 기기에서도 프로젝트 관리는 그대로 된다.

## 지금 동작하는 것

### 입장

| 기능 | 위치 |
| --- | --- |
| 닉네임으로 들어오기 (빈 이름, 다른 팀원과 같은 이름은 막는다) | `src/ui/gate.ts` |
| 캠퍼스 지도 걷기: 방향키, 지도 누르기, 문 앞에서 들어가기. 포털과 등불이 움직인다 | `src/ui/campus.ts`, `src/ui/campusMotion.ts` |
| 화면마다 주소가 있어서 뒤로 가기와 새로고침이 된다. 창 이름도 따라 바뀐다 | `src/core/route.ts`, `src/ui/route.ts` |
| 누른 결과를 한 줄로 알려 준다. 진척도가 움직였으면 얼마나 움직였는지도 | `src/ui/toast.ts`, `src/ui/news.ts` |
| 자판만으로 쓰기: 다시 그려도 초점이 제자리에 있고, 탭은 방향키로 옮긴다 | `src/ui/focus.ts`, `src/ui/tabs.ts` |

### 역할 분담

| 기능 | 위치 |
| --- | --- |
| 프로젝트마다 함께할 사람 고르기 (2~7명, 별명만) | `src/ui/landing.ts` |
| 안내문에서 할 일 뽑기, 안내문에 섞인 지시문 거르기 | `src/core/brief.ts`, `src/ui/brief.ts` |
| AI가 안내문을 읽기, 규칙으로 뽑은 것과 견주고 바꾸기 | `api/ai.js`, `src/ai/client.ts`, `src/ai/reading.ts`, `src/ui/aiRead.ts` |
| 최종 제출 · 중간 일정 · 발표를 시각까지 나눠 읽고, 제출일이 헷갈리면 묻기 | `src/core/dates.ts` |
| 분량 · 파일 이름 · 출처 같은 제출 조건을 안내문의 말 그대로 남기기 | `src/core/terms.ts` |
| 이름, 학번, 전화번호, 이메일 가리기 | `src/core/safety.ts` |
| 채팅, 메모, 작업 이름처럼 팀원이 적는 글의 연락처와 학번을 가리고 알리기 (링크와 별명은 그대로 둔다) | `src/state/hide.ts`, `src/ui/hidden.ts` |
| 상황 선택형 역량 테스트 (한 문제씩, 건너뛰기 가능) | `src/core/quiz.ts`, `src/ui/survey.ts` |
| 거부권 1장과 기피 업무 가산점 게임 | `src/core/auction.ts`, `src/ui/game.ts` |
| 똑같은 몫으로 배정, 이유, 못 하겠다는 말 2번, 몫 감면 신청, 큰 작업 둘로 나누기 | `src/core/fair.ts`, `src/ui/assignView.ts` |

### 프로젝트 관리 (2D)

| 기능 | 위치 |
| --- | --- |
| 대시보드: 모든 프로젝트의 답할 것, 할 일, 최근 활동 | `src/ui/dashboard.ts` |
| 프로젝트 하나 관리: 날짜, 안내문 다시 보기, 제출 확인, 마치기 | `src/ui/project.ts` |
| 파일 · 링크 · 메모로 내기 → 이어받는 사람이 조건을 하나씩 체크 → 진척도 | `src/core/progress.ts`, `src/ui/taskRow.ts` |
| 확인하기 전에 AI가 결과물을 먼저 살펴보기 (참고만 하고, 체크는 사람이 한다) | `src/core/check.ts`, `src/ui/aiCheck.ts` |
| 결과물을 앱 안에서 열어 보기 (그림 · 글 · PDF), 열어 본 뒤에만 확인하기, 잘못 누른 확인 되돌리기 | `src/ui/viewer.ts`, `src/ui/review.css` |
| 시작한 뒤에 작업의 이름 · 시간 · 완료 조건 고치기 | `src/ui/taskEdit.ts` |
| 진척도 요약, 단계별·사람별로 보는 칸, 대시보드 카드의 게이지 | `src/ui/progress.ts`, `src/ui/progress.css` |
| 날짜별로 보는 달력과, 목표일과 제출일을 내 달력에 넣는 파일(.ics) | `src/ui/calendar.ts`, `src/core/calendar.ts`, `src/core/ics.ts` |
| 종: 내가 답할 것 · 목표일 · 내 결과에 관한 소식. 창을 열어 둔 동안은 브라우저 알림으로도 | `src/core/notice.ts`, `src/ui/bell.ts`, `src/state/seen.ts` |
| 지금 누구 차례인지, 늦은 사람이 누구인지 | `turnOf()` in `src/core/progress.ts`, `lateOf()` in `src/state/store.ts` |
| 팀 제안과 찬반: 작업 지우기 · 고치기 · 되살리기 · 넘기기, 날짜 바꾸기, 프로젝트 지우기 | `src/core/vote.ts`, `src/ui/votes.ts` |
| 도움 요청 → 나서기 → 수락 · 거절, 맡을 사람 찾기 | `src/core/help.ts` |
| 단톡방에 알릴 글, 기여 기록 복사 | `src/ui/share.ts` |
| 일이 몰린 본인에게 도움 요청 권하기 (끝낸 일까지 합쳐서 비교) | `src/ai/assign.ts` |
| 이 브라우저에 저장 (새로고침해도 유지) | `src/state/save.ts` |

### 성장과 3D 공간

| 기능 | 위치 |
| --- | --- |
| 경험치, 레벨, 해금, 트로피 | `src/core/growth.ts`, `src/ui/growth.ts` |
| 세계관 6종 (작업실은 프로젝트마다, 내 방은 따로). 타일 그림 80장으로 방을 짓고, 가구 일부가 움직인다 | `src/core/worlds.ts`, `src/scene/tiles.ts`, `src/scene/tileMotion.ts` |
| 캐릭터 10종과 동작 6가지 (대기 · 걷기 · 달리기 · 노트북 작업 · 손 흔들기 · 작업 완료) | `src/scene/people.ts`, `src/scene/avatar.ts` |
| 옷장: 완성된 옷 10벌, 또는 얼굴 · 머리 · 모자 · 옷 · 소품을 파츠 194개로 하나씩 꾸미기 | `src/core/doll.ts`, `src/scene/doll.ts`, `src/scene/dollRig.ts`, `src/ui/growth.ts` |
| 책상에 앉아 작업 시작, 머리 위 이름표(상태는 감정 표현을 하거나 마우스를 올리면 보인다), 시점 3가지 | `src/scene/space.ts`, `src/ui/tags.ts` |
| 내 방 꾸미기, 트로피 놓기, 팀원 방 구경 | `src/core/room.ts`, `src/scene/myRoom.ts` |

## 팀 규칙

혼자 정할 수 없는 일과, 한 사람 때문에 멈추지 않게 하는 약속이다. 기다리는 날은 모두 `src/core/vote.ts`의 `WAIT_DAYS`(2일)를 쓴다.

- **팀 동의** — 작업을 지우거나 시간, 완료 조건, 날짜를 바꾸려면 과반이 찬성해야 한다. 제안한 사람 말고도 한 명은 찬성해야 하고, 찬반이 같으면 바꾸지 않는다. 2일이 지나면 답하지 않은 사람은 기권으로 본다
- **작업 고치기** — 담당자가 이름만 바꾸는 것은 바로 된다. 시간이 바뀌면 점수도 같은 비율로 바뀌고 목표일은 그대로다. 확인까지 끝난 작업은 고칠 수 없다
- **보고 확인하기** — 올린 결과물을 열어 보고 조건을 모두 체크해야 확인할 수 있다. 다시 부탁하는 데에는 열어 볼 필요가 없다
- **확인 취소** — 잘못 누른 확인은 누른 사람만 되돌린다. 오른 경험치와 밀린 목표일도 함께 돌아온다. 이어받은 작업에 결과물이 올라왔거나 제출을 알린 뒤에는 되돌릴 수 없다
- **지울 수 없는 것** — 확인까지 끝난 작업은 지울 수 없다. 지운 작업은 결과물까지 남아 있어 되살릴 수 있다
- **연락 끊긴 팀원** — 목표일이 2일 넘게 지난 작업은 그 담당자를 뺀 나머지가 정해 넘긴다. 담당자가 돌아오면 한 번만 2일을 더 받는다. 넘긴 작업을 그 사람이 바로 다시 맡을 수는 없고, 새 담당자를 도와서 돌아올 수 있다
- **지난 날짜** — 목표일과 제출일은 지난 날짜로 바꿀 수 없다. 남을 늦은 사람으로 만들어 일을 넘기는 데 쓰이지 않게
- **확인이 없을 때** — 결과물이 올라온 지 2일이 지나면 다른 팀원도 확인할 수 있다
- **의견이 갈릴 때** — 두 번 되돌아온 작업은 다른 팀원에게 판단을 맡길 수 있다. 되돌리려면 채우지 못한 완료 조건이 있어야 한다
- **늦음** — 지금 차례인 사람에게만 센다. 앞 작업이 늦게 올라온 만큼 뒤 작업의 목표일을 미룬다
- **더한 작업** — 담당자 없이 열리고, 나선 사람이 맡는다
- **몫 감면** — 나머지 모두의 몫이 늘어나는 일이라 나머지 전원이 동의해야 한다
- **마치기** — 실제로 낸 사람이 알리고, 다른 팀원이 확인해야 마친다
- 누가 무엇을 왜 제안했고 어떻게 정해졌는지는 활동 기록에 모두 남는다

규칙이 뚫렸던 자리는 `tests/rules.test.ts`에 하나씩 시험으로 남겨 두었다.

## 점수와 보상 규칙

```
부담 점수 = 표준 시간 × 기피 업무 가산점(1.0~1.3)
경험치    = 확인까지 끝난 작업의 부담 점수 × 10 + 트로피를 받으면 50
```

- 모두 같은 부담 점수를 맡는다. 참여 가능 시간과 역량을 낮게 적어도 몫은 줄지 않는다
- 맡은 점수는 시작할 때 정해지고, 나중에 작업을 지우거나 넘겨도 줄지 않는다
- 역량과 선호는 **무엇을** 맡을지에만 쓴다. 답한 점수는 본인에게만 보인다
- 진척도는 결과물을 올리고 **이어받는 사람이 확인**해야 오른다. 스스로 확인할 수 없다
- 작업은 담당자가 도움을 요청하고, 나선 사람을 담당자가 수락하면 넘어간다. 남을 지정해서 넘길 수 없다
- 도와준 일의 점수와 경험치는 실제로 한 사람이 받는다
- 트로피 조건: 팀원 3명 이상, 작업 5개 이상(둘로 나눈 것은 하나로 센다), 모든 작업 완료, 내 몫의 50% 이상을 직접 끝냄
- 레벨로 열리는 것은 캐릭터와 방뿐이다. 프로젝트 관리 기능은 잠그지 않는다

숫자와 해금표는 `src/core/growth.ts` 위쪽에서 바꾼다.

## 디자인을 바꿀 때

| 바꿀 것 | 위치 |
| --- | --- |
| 색, 글꼴, 버튼, 메뉴, 창 (UI 에셋) | `src/ui/theme.css` |
| 캐릭터 동작 그림 | `src/assets/people/` ([칸 규격](src/assets/README.md)) |
| 세계관의 색과 이름 | `src/core/worlds.ts` |
| 세계관마다 바닥과 가구를 놓는 자리 | `src/scene/tiles.ts` |
| 세계관마다 다른 빛과 하늘 | `src/scene/worlds.ts` |
| 바닥, 가구, 조명 그림 | `src/assets/tiles/` |
| 닉네임 화면과 캠퍼스 지도 | `src/ui/campus.css`, `public/campus/` |

## 구조

```
api/ai.js             AI에게 묻는 서버 함수 (Vercel)
src/
├─ main.ts            화면 라우팅과 단축키
├─ style.css          기본 스타일
├─ assets/            그림과 글꼴
├─ core/              화면 없이 돌아가는 규칙 (배정, 진척도, 경험치, 세계관, 방 배치 등)
│  └─ prompt.json     AI에게 보내는 요청문과 길이 한도. 서버 함수도 이것을 읽는다
├─ state/
│  ├─ types.ts        도메인 타입
│  ├─ roles.ts        역할 7종 정의
│  ├─ store.ts        전역 상태, 저장, 조회, 화면 이동
│  ├─ project.ts      프로젝트를 바꾸는 일: 배정, 결과물, 도움, 팀 제안, 마치기
│  ├─ hide.ts         함께 보는 글에서 연락처 가리기
│  ├─ growth.ts       경험치, 옷, 내 방
│  ├─ told.ts         방금 내가 한 일 (화면이 꺼내서 알린다)
│  ├─ demo.ts         시연용 데이터와 가상 팀원 (실제 서비스에서는 뺀다)
│  ├─ save.ts         브라우저 저장
│  └─ mock.ts         데모용 팀원
├─ ai/assign.ts       일이 몰렸는지 보기
├─ ai/client.ts       서버 함수에 묻기 · ai/reading.ts  규칙과 AI가 뽑은 두 목록
├─ scene/
│  ├─ space.ts        3D 공간 전체: 장소 전환, 캐릭터, 카메라
│  ├─ world.ts        three.js 씬·조명·렌더 루프
│  ├─ worlds.ts       세계관마다 다른 빛과 하늘
│  ├─ tiles.ts        그림 타일로 작업실과 내 방 짓기
│  ├─ tileMotion.ts   가구 그림의 일부를 움직이기
│  ├─ shapes.ts       발밑 고리 색
│  ├─ kit.ts          방을 다시 지을 때 치우기
│  ├─ room.ts         팀 작업실의 책상
│  ├─ myRoom.ts       내 방
│  ├─ people.ts       캐릭터 동작 그림
│  ├─ avatar.ts       캐릭터 움직임
│  ├─ doll.ts         파츠로 꾸민 차림의 동작 그림 (2D 동작 시트)
│  ├─ dollRig.ts      꾸민 차림을 관절별로 움직여 동작 그림을 만드는 리그
│  └─ controls.ts     키보드 + 모바일 조이스틱
└─ ui/                gate(닉네임) · campus(지도) · campusMotion(지도 움직임) · dashboard · project · progress(진척도) · panels(탭 내용) · taskRow(작업 한 줄) · votes(팀 제안) · share(복사할 글)
                      aiRead(AI가 안내문 읽기) · aiCheck(AI가 먼저 살펴보기) · ai.css
                      landing · brief · survey · game · assignView · workspace(3D 화면) · growth · worlds · portrait · tags · dom
                      route(주소와 뒤로 가기) · focus(초점) · tabs(탭) · toast · news(누른 결과 알림)
                      features.css(배치) · theme.css(디자인) · progress.css(진척도 화면) · campus.css(닉네임 화면과 지도)
avatar.html           관절형 3D 캐릭터와 의상 작업실. src/builder.ts · src/scene/rig.ts · src/scene/wardrobe.ts를 쓴다 (앱과는 아직 따로다)
tests/                npx tsx --test tests/*.test.ts
```

## 아직 안 된 것

- [ ] **함께 쓰기** — 이 브라우저에만 저장돼서 두 사람이 같은 프로젝트를 볼 수 없다. 서버를 붙일 때는 `src/state/save.ts`를 바꾼다
- [ ] 초대 코드로 입장 — 나를 뺀 팀원은 가상 팀원이고, `보는 사람`과 `시연 도구`로 움직인다
- [ ] AI가 PDF · PPT · 한글 파일과 링크 안을 읽기 — 지금은 메모와 짧은 글 파일만 읽는다
- [ ] `design-reference/`에만 있는 것 — 실내 가구 80종, 섬 이동 애니메이션, 음악 감상 방은 아직 앱에 연결하지 않았다
- [ ] 내 방의 수조, 오락기, 피아노, 받침대, 카펫, 트로피를 그림으로 바꾸기 — 지금은 상자를 쌓은 모양이다
- [ ] 팀원이 빠지거나 들어왔을 때 남은 일을 한꺼번에 다시 나누기 — 지금은 작업마다 넘겨받는다

저장 형식을 바꾸면 `src/state/save.ts`의 `KEY` 숫자를 올린다. 그대로 두면 예전에 저장된 내용 때문에 화면이 깨질 수 있다.

## 조작

- 이동: `W A S D` 또는 화살표 / 모바일은 왼쪽 아래 조이스틱
- `E` 또는 책상 위 버튼: 가까운 책상에 앉아 작업 시작 (멀리 있으면 "쉬는 중"). 움직이면 일어난다
- `1`~`4`: 감정 표현 (레벨 2) / `Shift`: 달리기 (레벨 3)
- `Esc`: 열린 창 닫기 → 캠퍼스 지도 → 대시보드 / `H`: 3D 공간이나 지도에서 바로 대시보드로

## 출처

- 글꼴: 픽셀로보로보체 (babaisyou531, SIL Open Font License 1.1)
- 그림: 팀 디자인 (`design-reference/`, [파일별 정리](src/assets/README.md))
- 3D: [three.js](https://threejs.org) (MIT)
- 안내문, 팀원, 시연용 프로젝트는 모두 만들어 낸 가상 데이터다
