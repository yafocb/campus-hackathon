# 내 방 · 달빛 턴테이블

[가구 16종](preview/list.png) · [어두운 배경](preview/night.png) · [내 방 합성](preview/room.png) · [동작 GIF](preview/motion.gif)

폴더 구조를 유지하고 다운로드한 preview/index.html을 브라우저에서 연다. LP를 클릭하거나 터치하면 장르 4종이 열린다. 한 곡을 선택하면 재생 표시가 켜진다. 아래 버튼으로 재생, 일시정지, 정지를 시험한다. 제목은 시연용이며 음원과 서비스 연결은 포함하지 않는다. 배치 예시는 원본 Mogak-Rooms.html에서 촬영한 내 방 위에 가구를 합성한 이미지다.

## 배치

catalog.json 경로는 이 폴더 기준이다. items의 png를 RGBA 그대로 읽고 최근접 보간으로 표시한다. size는 픽셀 너비와 높이, foot은 좌상단 기준 바닥 접점 [x,y]다. 그릴 위치는 목표 바닥점에서 foot × 배율을 뺀다. 배율은 widthWorld × 월드 단위당 화면 픽셀 수 ÷ 원본 너비다. 높이도 같은 비율로 조정한다.

feat/mogak-campus의 CELL 1.6 기준 권장값이다. cells는 점유 폭과 깊이(칸), collisionRadii는 배치 중심 기준 X,Z 타원의 반지름(월드 단위)이다. 축을 90도 돌릴 때 두 값을 맞바꾼다. 수납장 위에 LP를 올리면 수납장만 충돌 처리하고 LP를 나중에 그린다. hit은 원본 픽셀 [왼쪽, 위, 폭, 높이]다. 포인터를 로컬 좌표로 변환한 뒤 사각형 안의 불투명 픽셀을 판정한다.

## LP 동작

turntable의 size와 foot은 모든 레이어 및 각 프레임에 공통이다. states의 sheet에서 왼쪽부터 0번으로 한 줄씩 읽는다. play는 100ms × 18장 반복, stop과 pause는 각 1장 고정이다. ms가 0이면 타이머를 멈춘다. 기본 PNG는 stop과 같다.

레이어 방식은 base → disc → armLed 순으로 같은 위치에 합성한다. discFrames로 disc 시트의 열을 선택한다. 시연에서는 일시정지 때 0번 각도로 돌아온다. 마지막 각도를 유지하려면 재생 중인 열을 고정하고 pause의 armLed만 교체한다.

## 곡 연결

시연 페이지는 곡 선택 시 window에 mogak:bgm-change를 보내며 detail은 {trackId, state}다. trackId는 genres의 id이고 선택 시 state는 play다. 제어 버튼은 같은 구조의 mogak:bgm-state 이벤트를 보낸다. 실제 연결 시 각 ID를 사용 허가된 음원에 매핑하고 재생 성공 여부에 따라 표시를 갱신한다. 장르 아이콘은 재즈 계단, 로파이 찻잔, 어쿠스틱 산, 신스팝 행성이다.
