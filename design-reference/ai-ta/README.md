# 모각팀플 AI 조교 6명

폴더를 유지한 채 demo.html을 열면 오프라인으로 재생됩니다. motion.gif는 배경을 합성한 미리보기이며 states.png는 상태별 대표 장면입니다. 데모는 카탈로그와 같은 타이밍을 내장합니다.

1. catalog.json의 characters에서 id를 찾아 animations의 상태 키를 선택합니다. 모든 경로는 이 폴더 기준입니다. 정지 그림은 file, 원본은 original, atlas.png 내 위치는 frame입니다. 기존 목록은 catalog-static.json에 보존했습니다.
2. 상태의 file에서 frames 순서대로 rect [x,y,width,height]를 잘라 durationMs만큼 표시합니다. 좌상단 기준 128×128 RGBA이며 화면의 발 위치에서 anchorPx [64,122]를 빼서 그립니다. 정수 배율과 최근접 보간을 권장합니다.
3. idle, thinking, speaking은 반복합니다. greet, success, error는 한 번 재생 후 idle로 돌아갑니다. 모션 감소 시 reducedMotionFrame(0)을 유지하고 상태는 텍스트로도 전달합니다.

각 시트는 9열 6행입니다. 정면의 작은 고개·상체 동작에 맞춰 손과 소품이 함께 움직입니다. speaking은 음성 동기화 없이 반복합니다.
