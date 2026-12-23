# 모각팀플 공용 공간 서버 (room-server)

실제 사람들이 **섬**과 **팀 작업실**에서 서로를 보며 걸어 다니게 하는 서버다.
Cloudflare Durable Objects로 장소마다 방 하나를 만든다. 무료 요금제 안에서 돈다.

서버는 이미 Cloudflare에 올라가 실제 이용자가 쓰고 있고, 앱의 **홈 섬**도 여기에 붙어 있다.
지금은 **팀 작업실**을 여기에 잇는 중이다(`src/net/team.ts`). 서버에 못 붙어도 앱은 그대로 혼자 돌아간다.

```
room-server/     ← 서버(Cloudflare Worker + Durable Object), 시험 페이지, 테스트, 이 문서
room-client/     ← 앱이 import 할 연결 코드 (브라우저용 TypeScript 모듈)
  protocol.ts      메시지 형식 — 앱·서버·시험 페이지가 함께 쓰는 단 하나의 정의
  client.ts        RoomClient — 입장·이동·감정표현·옷·나가기 + 자동 재접속
  interpolate.ts   초당 4번 오는 위치를 부드럽게 잇는 계산 (화면 코드와 분리)
  index.ts         위 셋을 한곳에서 내보냄
```

> 기존 앱(루트 `src/`, `package.json`, `tsconfig.json`, Vercel 빌드)은 **하나도 고치지 않았다**.
> 이 두 폴더는 전부 새 파일이라 루트의 설치·타입검사·테스트·빌드에 영향이 없다.

---

## 1. 이 컴퓨터에서 켜기

```bash
cd room-server
npm install
npm run dev
```

`npm run dev`는 두 가지를 함께 띄운다.

- **서버**: `wrangler dev` → `ws://localhost:8787`
- **시험 페이지**: Vite → `http://localhost:5174`

브라우저로 `http://localhost:5174`를 **두 창** 열고 닉네임을 다르게 적어 각각 입장하면,
한쪽에서 방향키(또는 WASD, 화면 누르기)로 걸을 때 다른 쪽에서 따라 움직이는 것이 보인다.
감정표현(👋👏❤️☕)과 "옷 갈아입기"도 바로 반영된다. 창을 닫으면 그 캐릭터는 사라진다.

시험 페이지는 **배포되는 앱에 들어가지 않고**, 기본으로 이 컴퓨터에서만 연다.
그림은 레포의 캐릭터 그림을 고치지 않으려고 단순한 도형으로만 그린다(꾸미기는 다음 작업).

### 검사

```bash
npm test                 # 메시지 형식·보간 계산 단위 테스트 (서버 불필요)
npm run typecheck        # 서버 + 시험 페이지/연결 코드 타입 검사

# 통합 테스트 (작은 정원으로 띄운 서버가 필요)
npx wrangler dev --port 8788 --var ISLAND_CAP:3 --var MAX_ISLANDS:2 --var TEAM_CAP:2
npm run test:integration

# 로드 테스트 (기본 정원 서버가 필요: npm run dev:worker 또는 wrangler dev --port 8787)
npm run load             # N·DURATION_S 환경변수로 사람 수·시간 조절
```

---

## 2. Cloudflare에 올리기 (이미 올라가 있다)

서버는 이미 배포돼 실제 이용자가 쓰고 있다. 이 컴퓨터는 Cloudflare에 로그인돼 있어 다시 배포만 하면 된다.

1. (한 번만) Cloudflare 계정 로그인: `npx wrangler login` — 이 컴퓨터는 이미 되어 있다.
2. `room-server/`에서 배포한다: `npm run deploy` (= `wrangler deploy`)
   - 무료 요금제에서 쓸 수 있는 **SQLite 기반 Durable Object**로 설정돼 있다
     (`wrangler.jsonc`의 `migrations: new_sqlite_classes`). 키-값 기반은 유료라 쓰지 않는다.
3. 배포 후 받은 주소(`wss://mogak-room-server.<계정>.workers.dev`)를 앱에 알려 준다(아래 3번).
4. 허용할 주소를 설정값으로 둔다(아래). 기본값은 운영 주소 하나이고,
   Vercel 프리뷰와 localhost는 코드가 형태로 허용한다.

### 설정값 (`wrangler.jsonc`의 `vars`, 배포 시 덮어쓸 수 있음)

| 이름 | 뜻 | 기본값 |
| --- | --- | --- |
| `ALLOWED_ORIGINS` | 연결을 받을 웹페이지 주소 (쉼표로 여러 개) | `https://campus-hackathon-wine.vercel.app` |
| `PREVIEW_ORIGIN_RE` | Vercel 프리뷰 주소 형태(정규식) | `^https://campus-hackathon-[a-z0-9-]+\.vercel\.app$` |
| `ISLAND_CAP` | 섬 하나 정원 | `30` |
| `TEAM_CAP` | 팀 작업실 연결 정원 (책상은 7개지만 한 사람이 여러 기기로 붙어도 막히지 않게 넉넉히) | `20` |
| `MAX_ISLANDS` | 섬 번호 상한 | `50` |

- localhost(`http://localhost:*`, `127.0.0.1`, `[::1]`)는 포트를 가리지 않고 항상 허용한다.
- IP당 접속 수는 제한하지 않는다(같은 학교 와이파이에서 여럿이 들어오는 것이 기본).
- `send_metrics: false`와 scripts의 `WRANGLER_SEND_METRICS=false`로 wrangler 사용 통계 전송을 끈다.
- 로그·추적은 `observability.enabled: false`로 꺼 둔다. 닉네임·위치·IP를 로그나 저장소에 남기지 않는다.

---

## 3. 앱에 서버 주소 알려 주기

앱은 `room-client`를 가져다 이렇게 쓴다(섬은 `src/net/island.ts`, 팀 작업실은 `src/net/team.ts`가 이미 이렇게 쓴다).

```ts
import { RoomClient, Interpolator } from '../room-client'

const room = new RoomClient({
  url: import.meta.env.VITE_ROOM_URL ?? '',   // 예: wss://mogak-room-server.<계정>.workers.dev
  target: { kind: 'island' },                 // 또는 { kind: 'team', code: project.inviteCode }
  nick,                                        // 닉네임 (1~24자)
  look: { suit, color, badge, doll },          // main의 Profile.wear / Profile.doll 에서
})
room.on('ready', ({ self, peers, island }) => { /* 전원 그리기 */ })
room.on('join',  (peer) => {})
room.on('move',  ({ id, x, y, dir, a }) => {})  // 보간은 Interpolator로
room.on('emote', ({ id, e }) => {})
room.on('dress', ({ id, look }) => {})
room.on('leave', (id) => {})
room.on('state', (s) => {})                   // offline이면 혼자 사용 중 (앱은 멈추지 않는다)
room.connect()

// 내 캐릭터가 움직일 때마다 (연결 코드가 초당 4번으로 묶고, 멈추면 바로 보낸다)
room.move(x, y, dir, 'walk')
```

- **서버 주소는 앱의 환경변수** 하나로 둔다(예: Vercel 프로젝트의 `VITE_ROOM_URL`).
  값이 비어 있거나 서버에 못 붙어도 `room.state === 'offline'`이 될 뿐, 앱은 지금처럼 혼자 돌아간다.
- 앱의 운영/프리뷰 주소가 위 `ALLOWED_ORIGINS`/`PREVIEW_ORIGIN_RE`에 들어가야 연결을 받는다.

---

## 4. 메시지 형식 (버전 `PROTOCOL_VERSION = 2`)

정의는 **`room-client/protocol.ts` 한 파일**에만 있고 앱·서버·시험 페이지가 같이 쓴다.
버전은 처음 주고받는 `hello`/`welcome`에만 담아, 앱과 서버 버전이 다르면 바로 알 수 있게 한다.
없어도 되는 선택 칸(예: 팀 방의 `uid`)은 버전을 올리지 않고 더한다 — 옛 앱·옛 서버가 서로 그대로 붙게.

**앱 → 서버**

| `t` | 내용 |
| --- | --- |
| `hello` | `{ v, nick, look, at?, resume?, uid? }` 입장(또는 재접속). 겉모습 `look = { suit, color?, badge?, doll? }`. `uid`는 팀 방에서만(섬엔 없음) |
| `move` | `{ x, y, dir, a }` 위치·방향·동작. 좌표 단위는 장소마다 다르고 서버는 해석하지 않는다 |
| `emote` | `{ e }` 감정표현 (👋 👏 ❤️ ☕ — main과 같음) |
| `dress` | `{ look }` 옷 갈아입기 |
| `bye` | 스스로 나가기 |
| `"ping"` | 살아 있다는 신호(평범한 글자). 서버가 자동 응답(`"pong"`)으로 받아 방을 깨우지 않는다 |

**서버 → 앱**

| `t` | 내용 |
| --- | --- |
| `welcome` | `{ v, id, key, island, cap, self, peers }` 임시 id·재접속 비밀값(본인만)·전원 상태 |
| `joined` | `{ peer }` 새 사람 |
| `moves` | `{ items:[{id,x,y,dir,a}] }` 여러 사람의 이동을 ~120ms마다 묶어서 |
| `emote` / `dress` / `left` | 감정표현 / 옷 갈아입기 / 나감 |
| `full` | `{ kind, exhausted? }` 섬이면 앱이 다음 섬으로 다시 붙고, 팀이면 가득 참 |
| `error` | `{ code, msg? }` 버전·형식 오류 (이어서 연결을 닫음) |

- **동작(action)**: `idle walk run work wave joy` — main `src/scene/people.ts`의 `Pose`와 같다.
- **감정표현(emote)**: `👋 👏 ❤️ ☕` — main `src/state/growth.ts`의 `EMOTES`와 같다.
- **겉모습(look)**: 다른 사람 화면에 같은 캐릭터를 그리는 데 필요한 최소 id만. main의 `Profile.wear`(suit/color/badge)와 `Profile.doll`(옷장 파츠)을 따른다.
- **팀원 id(uid)**: 팀 작업실에서만 함께 오는, 그 사람이 프로젝트의 누구인지 가리키는 바뀌지 않는 id(`welcome`·`joined`의 `PeerState.uid`에 실려 돌아온다). 앱은 이 값으로 "진짜 팀원 목록에 있을 때만 그린다 / 한 사람의 여러 기기를 하나로 본다 / 이름·옷은 프로젝트의 그 팀원 것을 쓴다"를 한다. **섬에는 모르는 사람이 있고 id가 바뀌지 않는 값이라, 섬에는 절대 담기지 않는다.** 서버는 뜻을 풀지 않고 형식·길이만 본다(`cleanUid`).
- **보낸 사람은 서버가 연결을 보고 붙인다.** 메시지에 남의 id를 넣어도 남을 움직이거나 남 이름으로 보낼 수 없다.
- 받은 메시지는 전부 형식·크기(최대 4KB)·횟수를 검사한다. 이상·과다 메시지는 버리고, 계속되면 그 연결만 끊는다. 한 사람의 이상한 메시지가 방 전체를 멈추지 않는다.

### 장소와 주소

- 섬: `wss://…/island` (기본 1번) 또는 `/island/<번호>`. **한 섬 30명.** 차면 서버가 `full`로 알리고 앱이 다음 섬으로 붙는다. 새로 온 사람은 앞 섬의 빈자리부터 채운다(앱이 항상 1번부터 시도).
- 팀 작업실: `wss://…/team/<초대코드>`. main이 만드는 6자리 코드 형식(`[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}`)만 받는다. **책상 7개**지만 한 사람이 여러 기기로 붙어도(화면엔 한 명으로 묶여 보인다) 막히지 않게 **연결 정원은 넉넉히(기본 20)** 둔다. 차면 새로 열지 않고 `full`로 알린다.

### 구역 (실제 방과 시험용 방)

연결이 **온 웹페이지 주소(Origin)** 로 방을 나눈다(`src/origin.ts`의 `realmOf`, `src/route.ts`의 `roomName`). 섬·팀 작업실 모두 그렇다.

- **실제 사이트**(`ALLOWED_ORIGINS`에 적힌 주소, 지금은 `https://campus-hackathon-wine.vercel.app`)에서 온 연결 → 지금까지 쓰던 방 이름 그대로(`island-<버전>-<번호>`). 진짜 이용자의 방이다.
- **localhost·Vercel 프리뷰**에서 온 연결 → 이름에 `test-`를 붙인 **시험용 방**(`island-<버전>-test-<번호>`)으로 보낸다.

이름이 다르면 다른 Durable Object라서 두 구역은 **서로 보이지 않는다.** 이 컴퓨터에서 작업자 여럿이 화면을 시험해도 시험용 캐릭터가 실제 이용자에게 섞이지 않고, 작업자끼리의 화면 비교에도 실제 이용자가 끼지 않는다.

> **실제 섬(진짜 이용자가 들어오는 방)을 시험하려면 실제 사이트(`https://campus-hackathon-wine.vercel.app`)에서 해야 한다.** localhost나 프리뷰로 열면 시험용 방에만 들어가므로 실제 섬에서 어떻게 보이는지는 알 수 없다.

### 방 위치 (지연)

- 방(Durable Object)의 데이터·실행 위치는 **처음 만들어질 때의 `locationHint`로만** 정해지고 그 뒤에는 바꿀 수 없다. `src/index.ts`의 `ROOM_HINT`가 그 힌트다.
- 위치를 옮기려면 `ROOM_HINT`를 바꾸고 **`ROOM_VERSION`을 올린다.** 그러면 방 이름(`island-<버전>-<번호>`)이 달라져 그 버전의 방이 **새 위치에서 처음** 만들어진다. (버전을 올리지 않고 힌트만 바꾸면 이미 만들어진 방은 옛 위치 그대로다.)
- **지금은 `wnam`(북미 서부)으로 둔다.** 아래는 **이 개발용 컴퓨터에서** 잰 값이라, 접속하는 곳에 따라 결과가 다르다. 이 컴퓨터는 Cloudflare에 **로스앤젤레스(`colo=LAX`)로 들어가서**, 한국과 가까운 `apac-ne`로 두면 오히려 더 느렸다.

  | 힌트 | 전달 지연 중간값 | 95% | 비고 |
  |---|---|---|---|
  | `apac-ne` (동북아시아) | 409.7 ms | 456.9 ms | 이 컴퓨터→아시아 왕복이 멀다 |
  | `wnam` (북미 서부) | 328.5 ms | 375.3 ms | 이 컴퓨터와 가깝다 → 채택 |

  (12명이 40초 동안 초당 4번 걷기, 실제 인터넷, 끊김 0. 지연에는 서버가 묶어 보내는 ~125 ms가 함께 들어 있어 위치 차이보다 크다.)
- **실제 이용자가 한국에 몰려 있다면** `ROOM_HINT`를 `apac-ne`로 바꾸고 `ROOM_VERSION`을 올려 다시 배포하면 된다. 그쪽에서 재어 더 빠른 쪽을 고르는 것이 맞다.

### 끊김과 재접속

- 스스로 나가면 바로 사라진다. 조용히 끊기면(와이파이·폰 잠금) **30초 안에** 사라진다(자동 응답 신호가 끊긴 것을 알람이 보고 치운다).
- 새로고침하거나 잠깐 끊겼다 돌아와도 한 명으로 보인다. 재접속 비밀값(`key`)은 본인에게만 준다.
- 탭을 복제해 둘이 같은 비밀값을 가지면, 나중에 붙은 쪽이 자리를 이어받고 먼저 있던 쪽은 "이어받김(replaced)" 상태가 되어 **다시 비밀값으로 붙지 않는다**(서로 뺏는 반복이 없다).

---

## 5. 무료 한도

- **SQLite 기반 Durable Object**(무료 요금제에서 쓸 수 있는 종류)로 만든다.
- **WebSocket Hibernation API**를 쓴다. 아무도 움직이지 않으면 방은 잠들 수 있다.
- 살아 있는지 확인하는 신호는 **자동 응답(ping→pong)**으로 처리해 방을 깨우지 않는다(요금도 없다).
- **위치가 바뀔 때마다 저장소에 쓰지 않는다.** 사람 목록과 마지막 위치는 연결에 붙여 둔 값(attachment)에 담아, 방이 잠들었다 깨어나도 남는다.
- 위치는 초당 4번씩 들어오지만 서버가 ~120ms마다 한 번만 묶어 보내, 30명이 모두 걸어도 한 사람이 받는 메시지가 사람 수만큼 늘지 않는다.
- 방이 비면 **알람도 멈춰** 완전히 잠든다.

### 참고한 Cloudflare 무료 요금(2026-12 기준, 배포 전 대시보드에서 확인 권장)

- 하루 요청 **100,000개**(HTTP·RPC·WebSocket 메시지·알람 호출 포함). 들어오는 WebSocket 메시지는 **20:1**로 묶여 센다. 나가는 메시지와 프로토콜 ping은 무료.
- 하루 지속시간 13,000 GB-s(객체당 128MB로 계산). 하루 행 읽기 500만/쓰기 10만. 매일 00:00 UTC 초기화.
- 자는 동안에는 지속시간 요금이 없다. 자동 응답 메시지는 시간을 쓰지 않아 요금이 없다.

실측값은 아래 "확인 결과"를 보라.

---

## 6. 로그인을 붙일 때 바꿀 곳

딱 한 곳이다 — `room-server/src/room.ts`의 **`identify()`** 메서드.
지금은 닉네임만 본다. 나중에 `hello`에 토큰을 실어 보내고, `identify()`에서 그 토큰을 확인해
진짜 사용자를 알아내면 된다. 서버의 다른 곳은 그대로 둔다.

```ts
// 지금
private identify(msg) {
  const nick = cleanNick(msg.nick)
  return nick == null ? { error: 'bad-nick' } : { nick }
}
// 나중 (예시)
private async identify(msg) {
  const user = await verifyToken(msg.token)   // 네이버 로그인 등
  return user ? { nick: user.name } : { error: 'auth' }
}
```

앱 쪽에서는 `RoomClient`가 보내는 `hello`에 토큰을 더하면 된다(프로토콜에 `token` 필드 추가 + 버전 올림).
