# 팀퀘스트 (TeamQuest)

> 무임승차 없는 팀플, 역할은 AI가 공정하게.

팀원의 **강점·약점·경험·가용 시간·기피 업무**를 분석해 역할을 나누고,
3D 작업실에 모여 서로의 진척도를 **캐릭터 상태창**으로 확인하는 웹 서비스.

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

> 환경변수는 아직 없음. 나중에 Supabase나 LLM API 키를 붙이면
> Vercel 프로젝트 Settings → Environment Variables 에 넣고,
> 클라이언트에서 쓸 값만 `VITE_` 접두사를 붙입니다 (접두사가 붙은 값은 번들에 그대로 노출되니 비밀키는 금지).

## 화면 흐름

```
대시보드 (처음 뜨는 화면. 시연용 프로젝트 3개가 들어 있다)
  ├─ 지금 답할 것 · 내 할 일 · 프로젝트 · 최근 활동
  ├─ 프로젝트: 내 할 일 · 전체 작업 · 팀 · 자료실 · 토론 · 마치기 → 조건을 채운 팀원에게 트로피
  ├─ + 새 프로젝트: 안내문 붙여넣기 → 할 일 확인(한 묶음씩) → 역량 테스트(한 문제씩) → 기피 업무 게임 → 배정과 이의 제기 → 시작
  │                 (게임처럼 나누기를 고르면 역량 테스트를 건너뛴다)
  └─ 3D 공간 입장 (아래쪽 메뉴로 창을 여닫는다)
       ├─ 작업실: 공간(세계관) · 내 할 일 · 팀 · 채팅 · 옷장 · 시점
       └─ 내 방: 공간(세계관) · 꾸미기 · 트로피 · 옷장 · 시점
```

3D(three.js)는 입장할 때 처음 불러온다. 3D가 안 되는 기기에서도 프로젝트 관리는 그대로 된다.

## 지금 동작하는 것

### 역할 분담

| 기능 | 위치 |
| --- | --- |
| 안내문에서 할 일과 마감일 뽑기, 개인정보 가리기, 안내문에 섞인 지시문 거르기 | `src/core/brief.ts`, `src/core/safety.ts`, `src/ui/brief.ts` |
| 상황 선택형 역량 테스트 (한 문제씩, 건너뛰기 가능) | `src/core/quiz.ts`, `src/ui/survey.ts` |
| 거부권 1장과 기피 업무 가산점 게임 | `src/core/auction.ts`, `src/ui/game.ts` |
| 똑같은 몫으로 배정, 이유, 이의 2번, 감면 신청 | `src/core/fair.ts`, `src/ui/assignView.ts` |

### 프로젝트 관리 (2D)

| 기능 | 위치 |
| --- | --- |
| 대시보드: 모든 프로젝트의 답할 것, 할 일, 최근 활동 | `src/ui/dashboard.ts` |
| 프로젝트 하나 관리: 내 할 일, 목표일, 자료실, 토론, 마치기 | `src/ui/project.ts` |
| 결과물 올리기 → 이어받는 사람 확인 → 진척도 | `src/core/progress.ts`, `src/ui/workspace.ts` |
| 도움 요청 → 나서기 → 수락 · 거절 | `src/core/help.ts` |
| 일이 몰린 본인에게 도움 요청 권하기 (끝낸 일까지 합쳐서 비교) | `src/ai/assign.ts` |
| 이 브라우저에 저장 (새로고침해도 유지) | `src/state/save.ts` |

### 성장과 3D 공간

| 기능 | 위치 |
| --- | --- |
| 경험치, 레벨, 해금, 트로피 | `src/core/growth.ts`, `src/ui/growth.ts` |
| 세계관 6종 (작업실은 프로젝트마다, 내 방은 따로) | `src/core/worlds.ts`, `src/scene/worlds.ts` |
| 캐릭터 10종과 동작 6가지 (대기 · 걷기 · 달리기 · 노트북 작업 · 손 흔들기 · 작업 완료) | `src/scene/people.ts`, `src/scene/avatar.ts` |
| 책상에 앉아 작업 시작, 머리 위 상태창, 시점 3가지 | `src/scene/space.ts`, `src/ui/tags.ts` |
| 내 방 꾸미기, 트로피 놓기, 팀원 방 구경 | `src/core/room.ts`, `src/scene/myRoom.ts` |

## 점수와 보상 규칙

```
부담 점수 = 표준 시간 × 기피 업무 가산점(1.0~1.3)
경험치    = 확인까지 끝난 작업의 부담 점수 × 10 + 트로피를 받으면 50
```

- 모두 같은 부담 점수를 맡는다. 참여 가능 시간과 역량을 낮게 적어도 몫은 줄지 않는다
- 역량과 선호는 **무엇을** 맡을지에만 쓴다
- 진척도는 결과물을 올리고 **이어받는 사람이 확인**해야 오른다. 스스로 확인할 수 없다
- 작업은 담당자가 도움을 요청하고, 나선 사람을 담당자가 수락해야만 넘어간다. 남을 지정해서 넘길 수 없다
- 도와준 일의 점수와 경험치는 실제로 한 사람이 받는다
- 트로피 조건: 팀원 3명 이상, 작업 5개 이상, 모든 작업 완료, 내 몫의 50% 이상을 직접 끝냄
- 레벨로 열리는 것은 캐릭터와 방뿐이다. 프로젝트 관리 기능은 잠그지 않는다

숫자와 해금표는 `src/core/growth.ts` 위쪽에서 바꾼다.

## 디자인을 바꿀 때

| 바꿀 것 | 위치 |
| --- | --- |
| 색, 글꼴, 버튼, 메뉴, 창 (UI 에셋) | `src/ui/theme.css` |
| 캐릭터 동작 그림 | `src/assets/people/` ([칸 규격](src/assets/README.md)) |
| 세계관의 색과 이름 | `src/core/worlds.ts` |
| 세계관마다 놓인 구조물과 조명 | `src/scene/worlds.ts` |
| 내 방 가구 모양 (지금은 상자와 공. `design-reference/가구 에셋`으로 바꿀 자리) | `src/scene/shapes.ts` |

## 구조

```
src/
├─ main.ts            화면 라우팅. 3D는 입장할 때 불러온다
├─ style.css          기본 스타일
├─ assets/            그림과 글꼴
├─ core/              화면 없이 돌아가는 규칙 (배정, 진척도, 경험치, 세계관, 방 배치 등)
├─ state/
│  ├─ types.ts        도메인 타입
│  ├─ roles.ts        역할 7종 정의
│  ├─ store.ts        전역 상태 + 액션
│  ├─ demo.ts         시연용 데이터와 가상 팀원 (실제 서비스에서는 뺀다)
│  ├─ save.ts         브라우저 저장
│  └─ mock.ts         데모용 팀원
├─ ai/assign.ts       일이 몰렸는지 보기
├─ scene/
│  ├─ space.ts        3D 공간 전체: 장소 전환, 캐릭터, 카메라
│  ├─ world.ts        three.js 씬·조명·렌더 루프
│  ├─ worlds.ts       세계관 6종 짓기
│  ├─ kit.ts          같은 모양을 한 번에 그리는 도구
│  ├─ room.ts         팀 작업실의 책상
│  ├─ myRoom.ts       내 방
│  ├─ shapes.ts       가구 모양
│  ├─ people.ts       캐릭터 동작 그림
│  ├─ avatar.ts       캐릭터 움직임
│  └─ controls.ts     키보드 + 모바일 조이스틱
└─ ui/                dashboard · project · landing · brief · survey · game · assignView · workspace · growth · worlds · portrait · tags · dom
                      features.css(배치) · theme.css(디자인)
tests/                npx tsx --test tests/*.test.ts
```

## 아직 안 된 것

- [ ] **AI 연결** — 할 일 뽑기는 정해진 규칙으로 한다. ChatGPT나 Claude의 답변을 붙여 넣으면 검사해서 반영한다 (`readAiAnswer()`)
- [ ] **실시간 동기화** — 이 브라우저에만 저장된다. 붙일 때는 `src/state/save.ts`를 바꾼다
- [ ] 로그인, 초대 코드로 입장 — 나머지 팀원 3명은 가상 팀원이고, `보는 사람`과 `시연 도구`로 움직인다
- [ ] 캐릭터 9종의 동작 그림 — 야구 점퍼만 동작 그림이 있고, 나머지는 정면 그림으로 만든 임시 동작이다
- [ ] 내 방 가구를 디자인 에셋으로 바꾸기
- [ ] 마감 임박 알림, 종료 후 개인 리포트

저장 형식을 바꾸면 `src/state/save.ts`의 `KEY` 숫자를 올린다. 그대로 두면 예전에 저장된 내용 때문에 화면이 깨질 수 있다.

## 조작

- 이동: `W A S D` 또는 화살표 / 모바일은 왼쪽 아래 조이스틱
- `E` 또는 책상 위 버튼: 가까운 책상에 앉아 작업 시작 (멀리 있으면 "쉬는 중"). 움직이면 일어난다
- `1`~`4`: 감정 표현 (레벨 2) / `Shift`: 달리기 (레벨 3)

## 출처

- 글꼴: 픽셀로보로보체 (babaisyou531, SIL Open Font License 1.1)
- 그림: 팀 디자인 (`design-reference/`, [파일별 정리](src/assets/README.md))
- 3D: [three.js](https://threejs.org) (MIT)
- 안내문, 팀원, 시연용 프로젝트는 모두 만들어 낸 가상 데이터다
