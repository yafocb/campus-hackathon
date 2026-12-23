# 모각팀플 트로피 · v1.0.0

이 폴더를 내려받아 index.html을 Edge 또는 Chrome에서 여세요. 새 트로피 획득을 누르면 자동 저장됩니다. 보관함에서 선택하고 PNG 저장을 누르면 투명 384×384 파일을 받습니다. 같은 브라우저 프로필과 경로에서 새로고침하면 최근 획득 순으로 복원합니다. file URL 저장 정책은 브라우저별로 다르고 파일 이동, 시크릿 모드 종료, 데이터 삭제 시 기록이 사라질 수 있습니다.

01-collection.png와 02-layers.png는 배경이 있는 소개용입니다. examples는 같은 순서의 투명 완성본 16개입니다. parts는 알파 정리 및 공통 규격 정렬을 마친 실제 파츠입니다. assets.js에는 catalog.json과 PNG data URL이 들어 있어 로컬 fetch가 필요 없습니다. 파츠 교체 시 두 사본을 함께 갱신하세요.

## 연결

assets.js 다음 trophy.js를 일반 script로 로드합니다. 보상 확정 시 앱에서 이미 발급한 고유 트로피 ID를 사용하세요.

```js
const trophies = createTrophies(TrophyAssets)
async function showReward(trophy, canvas) {
  const record = trophies.award(trophy.id)
  await trophies.render(record, canvas, 1)
  return record
}
```

방에서는 trophies.get(id)로 기존 기록을 읽고 render로 그리세요. list()는 최신순입니다. 96×96 원점에 layer 오름차순으로 받침대, 손잡이, 컵, 문장, 꼭대기를 그립니다. 바닥 기준점은 좌상단 기준 (48,93)입니다. CSS image-rendering: pixelated와 정수 배율을 권장합니다.

신규 ID는 슬롯마다 무작위 1바이트의 나머지 0~7로 균등 선택합니다. 서로 다른 이벤트에서 같은 디자인이 나올 수 있습니다. 저장 필드는 id, version, time(ms), parts(카탈로그 slots 순서)입니다. 단일 탭 기준이며 탭 간 동시 쓰기는 보장하지 않습니다. 서버에서는 권한과 수상 조건을 확인한 후 서버에서 추첨하고 사용자와 획득 ID의 복합 고유 키로 원자적 삽입 후 충돌 시 기존 기록을 반환하세요. 이전 버전 카탈로그와 PNG도 보존해 버전별 렌더러로 읽으세요.

## 검수

40개 RGBA 파츠의 경계 여백과 연결성, 컵 8종과 각 슬롯의 교차 겹침을 확인했습니다. 좌우 손잡이 상하단 각각 최소 11픽셀이 겹칩니다. 전 조합 32,768개에서 8방향 연결 성분이 하나이며 합성 RGBA 해시가 모두 다릅니다. 밝고 어두운 배경의 16개 예시를 육안 확인했습니다. Edge 로컬 실행에서 3회 획득, 동일 ID 재시도, 보관함 재선택, 새로고침 전후 동일 PNG 및 다운로드 알파 범위 0~255를 확인했습니다.
