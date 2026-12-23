# 섬 이동 애니메이션

[전체 미리보기](섬%20이동.gif) · [빌드 카탈로그](catalog.json)

이 폴더를 정적 서버에 올리고 지도 요소의 배경에 atlas.webp를 100% 100%로 맞춥니다. 지도는 position: relative 또는 absolute로 지정합니다. 미리보기의 캐릭터는 앱에서 별도로 표시합니다.

~~~js
import { mount } from './bridges.js'

const fx = await mount(atlas)

// 기존 이동 프레임에서 호출합니다.
fx.draw(now, mx, my)

// 화면을 닫을 때 호출합니다.
fx.destroy()
~~~

now는 밀리초, mx와 my는 850×567 지도에서의 발 위치입니다. 로더는 1536×1024 캔버스를 지도 내부 맨 앞에 삽입하며 별도 프레임 루프를 만들지 않습니다. 기존 물결 효과가 있다면 중복 실행을 피하세요.

기본 Tide는 tide.png와 위치별 복원 시트를 사용합니다. water-mask.png의 흰 영역이 수면이며 마스크는 이미지 알파에 이미 반영되어 있습니다. sprites 안의 각 시트는 8열 4행으로 6.4초마다 반복됩니다.

- fx.configure({ tide: false })로 이전 밝은 청록 수면을 표시합니다.
- fx.configure({ brightSea: false })로 원본 남색을 표시합니다.
- fx.configure({ brightSea: true, tide: true })로 Tide를 복원합니다.
- background와 lighting은 각각 배경 움직임과 조명을 제어합니다. low는 절전 모드입니다. reduced 또는 운영체제 모션 감소 설정은 정적 수면만 유지합니다.
