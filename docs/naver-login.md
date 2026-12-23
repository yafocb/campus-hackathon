# 네이버 로그인 켜기 (소유자용)

로그인 화면에는 **네이버로 로그인** 버튼이 있지만, 지금은 설정이 없어 꺼져 있다("네이버 로그인 준비 중").
설정을 넣기 전에도 **게스트 로그인(닉네임)** 으로 앱 전체를 끝까지 쓸 수 있다.

네이버 로그인은 Supabase 가 중개한다(앱이 네이버와 직접 토큰을 주고받지 않는다). 네이버의 비밀값
(client secret)은 Supabase 대시보드에만 두고, 공개 레포인 이 코드에는 절대 넣지 않는다.
앱은 접속 정보를 **빌드 환경변수**로만 읽는다(`src/state/auth.ts`).

원본: 포크 `design/mogak-landing` 커밋 `a7d4b94`(네이버 로그인 추가). 포크 HTML 에는 Supabase
URL·공개키가 직접 박혀 있었지만(공개 레포에 부적절), 여기서는 환경변수로만 읽도록 바꿨다.

## 1. 네이버 개발자센터에 앱 등록

1. https://developers.naver.com → 애플리케이션 등록
2. 사용 API: **네이버 로그인**, 제공 정보는 최소(이름·식별자 정도)만.
3. 서비스 URL: 배포 주소(예: `https://<우리-도메인>`)
4. **Callback URL**: Supabase 가 받는 주소를 넣는다 — 앱 주소가 아니다.
   ```
   https://<프로젝트-ref>.supabase.co/auth/v1/callback
   ```
   (`<프로젝트-ref>` 는 Supabase 프로젝트 주소의 앞부분)
5. 발급된 **Client ID / Client Secret** 을 복사해 둔다(코드에 넣지 말 것).

## 2. Supabase 에 네이버를 커스텀 OAuth 공급자로 등록

앱은 `signInWithOAuth({ provider: 'custom:naver' })` 를 쓴다. Supabase 프로젝트에서 네이버를
커스텀 공급자로 설정하고, 위의 네이버 Client ID/Secret 을 Supabase 대시보드에 넣는다.
(Supabase Auth → Providers / Custom OAuth. 네이버 authorize/token/userinfo 엔드포인트는
`https://nid.naver.com/oauth2.0/authorize`, `.../token`, `https://openapi.naver.com/v1/nid/me`.)

Supabase 의 **Redirect URLs(허용 목록)** 에 우리 배포 주소(`https://<우리-도메인>/`)를 넣는다.
앱은 로그인 후 `location.origin + location.pathname` 으로 되돌아온다.

## 3. Vercel 환경변수 넣기

Vercel 프로젝트 → Settings → Environment Variables 에 둘을 넣는다(Production/Preview):

| 이름 | 값 |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://<프로젝트-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Supabase 의 **publishable/anon** 키 (`sb_publishable_...` 또는 `anon` JWT) |

> anon/publishable 키는 클라이언트에 노출돼도 되는 공개 키다. **service_role 키나 네이버
> Client Secret 은 절대 넣지 않는다.** 그 값들은 Supabase 대시보드에만 둔다.

넣고 다시 배포하면 버튼이 자동으로 켜진다(코드 변경 없음). 로컬에서 시험하려면 프로젝트
루트에 `.env.local` 을 만들어 같은 두 값을 넣는다(`.env.local` 은 커밋하지 않는다).

## 동작 방식(참고)

- 설정이 없으면: 네이버 버튼 비활성, "네이버 로그인 준비 중". 게스트만으로 끝까지 사용 가능.
- 설정이 있으면: 버튼 클릭 → 네이버 PKCE OAuth → 돌아와서 세션 확인. 닉네임이 없으면
  닉네임 등록 화면을 한 번 보여 주고, 그 닉네임을 앱 전체(나)의 이름으로 쓴다.
- 공용 서버(room-server)는 지금처럼 **닉네임**으로 입장한다. 네이버를 서버 입장 확인에
  붙이는 일은 이 작업 범위가 아니다(서버 코드는 바꾸지 않았다).

## 아직 소유자가 해야 할 일 (요약)

1. 네이버 개발자센터 앱 등록 + Callback URL 설정
2. Supabase 에 네이버 커스텀 공급자 등록 + Client ID/Secret 입력 + Redirect URL 허용
3. Vercel 에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` 입력 후 재배포
4. 실제 네이버 계정으로 로그인 확인 (이 작업에서는 하지 않았다)
