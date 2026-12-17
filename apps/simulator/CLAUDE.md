# apps/simulator — 모의 기기 서버

- 역할: MQTT 브로커 + 기기 시뮬레이터 + 상태 저장소 + REST(Node). 지금은 자리만 있다 — 브로커 · 서버 기능은 아직 넣지 않는다
- 가져다 써도 되는 것: packages/core만(개발 의존: packages/config)
- 건드리면 안 되는 곳: 다른 apps/* · packages/*
