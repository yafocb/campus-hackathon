# 모각팀플 실내 가구 확장팩

5개 테마, 각 16점. 아래 번호는 테마별로 왼쪽 위부터 가로로 읽는 순서다. 개별 PNG와 sheets의 시트는 투명 RGBA이며 preview는 이름을 넣은 소개용이다.

## 배치

- catalog.json의 items에서 id로 찾고 이 폴더 기준 path를 읽는다. 한글 경로는 UTF-8로 처리한다. theme은 테마, category는 분류, name은 표시명이다.
- pixelSize는 PNG 너비와 높이, footPx는 좌상단에서 오른쪽과 아래로 잰 발밑 중앙 경계 좌표다. 바깥 여백은 8px이다. 화면 기준점 (X,Y)에 그릴 때 좌상단은 (X − footPx[0] × s, Y − footPx[1] × s)다. s는 화면 확대율이며 권장 시작값은 화면상 캐릭터 키 × displayHeight / (3.4 × (pixelSize[1] − 16))이다. 최근접 보간과 알파 합성을 사용한다.
- placement는 방 바닥 x, z 방향의 권장 폭과 깊이, displayHeight는 여백 제외 표시 높이다. 모두 방 좌표 단위다. collision은 배치점을 중심으로 하는 타원 반경이다. (dx/rx)² + (dz/rz)² < 1이면 내부다. 기존 방의 기본 책상, 의자, 조명 반경을 참고했다.
- sheetRect는 sheets/{테마}.png의 [왼쪽, 위, 너비, 높이]다. 시트는 336px 정사각 칸 4×4, 각 칸 하단 중앙 정렬이다.
- interaction은 구현 아이디어다. 고정 시점 정지 이미지로 회전 프레임이나 동작 코드는 없다. 배치값은 시안 기준이며 앱 연결과 실제 보행·착석 조정은 별도로 한다.

## 중세 판타지

|번호|이름|분류|상호작용 예시|ID|
|---|---|---|---|---|
|01|왕실 지도 제작대|책상|지도 제작|mogak_interior_fa_01|
|02|꽃도감 독서대|책상|도감 열람|mogak_interior_fa_02|
|03|사슴뿔 왕좌|좌석|착석|mogak_interior_fa_03|
|04|금박 흔들의자|좌석|착석|mogak_interior_fa_04|
|05|약초상 약장|수납|열기|mogak_interior_fa_05|
|06|두루마리 분류장|수납|꺼내기|mogak_interior_fa_06|
|07|성물 유리장|수납|보관|mogak_interior_fa_07|
|08|초승달 수정등|조명|켜기·끄기|mogak_interior_fa_08|
|09|반딧불 버섯등|조명|켜기·끄기|mogak_interior_fa_09|
|10|등꽃 천개 침대|휴식|눕기|mogak_interior_fa_10|
|11|보랏빛 긴의자|휴식|착석|mogak_interior_fa_11|
|12|숲지기 해먹|휴식|눕기|mogak_interior_fa_12|
|13|마법 물레|작업 설비|실 잣기|mogak_interior_fa_13|
|14|룬 모루|작업 설비|단조|mogak_interior_fa_14|
|15|금실 베틀|작업 설비|직조|mogak_interior_fa_15|
|16|별점 수반|작업 설비|점술|mogak_interior_fa_16|

## 현대

|번호|이름|분류|상호작용 예시|ID|
|---|---|---|---|---|
|01|전동 높이 조절 책상|책상|높이 조절|mogak_interior_mo_01|
|02|흡음 집중 학습석|책상|집중 공부|mogak_interior_mo_02|
|03|크림 셸 체어|좌석|착석|mogak_interior_mo_03|
|04|메시 사무 의자|좌석|착석|mogak_interior_mo_04|
|05|파스텔 사물함|수납|열기|mogak_interior_mo_05|
|06|이동식 서류함|수납|꺼내기|mogak_interior_mo_06|
|07|목도리 옷걸이|수납|옷 걸기|mogak_interior_mo_07|
|08|아치형 독서등|조명|켜기·끄기|mogak_interior_mo_08|
|09|촬영용 소프트박스|조명|켜기·끄기|mogak_interior_mo_09|
|10|살구색 데이베드|휴식|눕기|mogak_interior_mo_10|
|11|등나무 그네 의자|휴식|착석|mogak_interior_mo_11|
|12|골덴 발받침|휴식|휴식|mogak_interior_mo_12|
|13|도예 전동 물레|작업 설비|도자기 성형|mogak_interior_mo_13|
|14|입체 프린터 수납대|작업 설비|입체 출력|mogak_interior_mo_14|
|15|재봉 작업대|작업 설비|바느질|mogak_interior_mo_15|
|16|대형 도면 출력기|작업 설비|도면 출력|mogak_interior_mo_16|

## 스팀펑크

|번호|이름|분류|상호작용 예시|ID|
|---|---|---|---|---|
|01|전신 기사 책상|책상|전신 송신|mogak_interior_st_01|
|02|타자기 사무대|책상|타자 입력|mogak_interior_st_02|
|03|비행선 선장석|좌석|착석|mogak_interior_st_03|
|04|용수철 안장 의자|좌석|착석|mogak_interior_st_04|
|05|황동 잠금 금고|수납|열기|mogak_interior_st_05|
|06|우편 분류함|수납|꺼내기|mogak_interior_st_06|
|07|도면통 거치대|수납|보관|mogak_interior_st_07|
|08|황동 지구본등|조명|켜기·끄기|mogak_interior_st_08|
|09|삼각대 탐조등|조명|켜기·끄기|mogak_interior_st_09|
|10|체스터필드 소파|휴식|착석|mogak_interior_st_10|
|11|기어식 안락의자|휴식|착석|mogak_interior_st_11|
|12|황동 난간 이층침대|휴식|취침|mogak_interior_st_12|
|13|페달식 금속 선반|작업 설비|금속 절삭|mogak_interior_st_13|
|14|윤전 인쇄기|작업 설비|인쇄|mogak_interior_st_14|
|15|구리 증류기|작업 설비|증류|mogak_interior_st_15|
|16|기송관 발송기|작업 설비|우편 발송|mogak_interior_st_16|

## 사이버펑크

|번호|이름|분류|상호작용 예시|ID|
|---|---|---|---|---|
|01|터치 제도대|책상|도면 그리기|mogak_interior_cy_01|
|02|차광 코딩 부스|책상|코딩|mogak_interior_cy_02|
|03|레이싱 버킷 시트|좌석|착석|mogak_interior_cy_03|
|04|네온 링 바 의자|좌석|착석|mogak_interior_cy_04|
|05|운동화 전시장|수납|열기|mogak_interior_cy_05|
|06|무인 택배함|수납|꺼내기|mogak_interior_cy_06|
|07|정비 공구 서랍차|수납|보관|mogak_interior_cy_07|
|08|번개 네온등|조명|켜기·끄기|mogak_interior_cy_08|
|09|삼색 광관등|조명|켜기·끄기|mogak_interior_cy_09|
|10|복층 수면 캡슐|휴식|눕기|mogak_interior_cy_10|
|11|전신 안마의자|휴식|안마|mogak_interior_cy_11|
|12|달빛 그네|휴식|휴식|mogak_interior_cy_12|
|13|대전 게임기|작업 설비|게임 대전|mogak_interior_cy_13|
|14|의수 보정 작업대|작업 설비|의수 보정|mogak_interior_cy_14|
|15|드론 정비 도크|작업 설비|드론 정비|mogak_interior_cy_15|
|16|심야 국수 조리대|작업 설비|국수 조리|mogak_interior_cy_16|

## SF 펑크

|번호|이름|분류|상호작용 예시|ID|
|---|---|---|---|---|
|01|궤도 항법 책상|책상|항로 설정|mogak_interior_sf_01|
|02|현미경 연구대|책상|표본 관찰|mogak_interior_sf_02|
|03|우주선 안전 좌석|좌석|착석|mogak_interior_sf_03|
|04|자이로 훈련석|좌석|회전 훈련|mogak_interior_sf_04|
|05|우주복 보관장|수납|열기|mogak_interior_sf_05|
|06|극저온 표본함|수납|꺼내기|mogak_interior_sf_06|
|07|헬멧 거치장|수납|보관|mogak_interior_sf_07|
|08|태양광 유도등|조명|켜기·끄기|mogak_interior_sf_08|
|09|플라스마 구체등|조명|켜기·끄기|mogak_interior_sf_09|
|10|의료 회복 캡슐|휴식|눕기|mogak_interior_sf_10|
|11|모듈 코너 소파|휴식|착석|mogak_interior_sf_11|
|12|기압 조절 빈백|휴식|휴식|mogak_interior_sf_12|
|13|수경 재배 타워|작업 설비|작물 수확|mogak_interior_sf_13|
|14|월석 절단대|작업 설비|월석 절단|mogak_interior_sf_14|
|15|시료 원심분리기|작업 설비|시료 분리|mogak_interior_sf_15|
|16|식품 합성기|작업 설비|식품 합성|mogak_interior_sf_16|

