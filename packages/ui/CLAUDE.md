# packages/ui — 관제 전용 웹 부품

- 역할: kriedombu-ui 위에 관제 전용 부품(상태 색 · 실시간 수치 카드 · 도면 위 기기 표시)만 더한다. 웹 전용. 지금은 자리만 있다
- 가져다 써도 되는 것: packages/tokens. react · react-dom · kriedombu-ui는 peer(개발 의존은 catalog `web` 판)
- 건드리면 안 되는 곳: apps/* · tokens 밖의 packages/*
- 상태 색은 테마의 역할 색에서만 가져온다. 패키지 부품을 CSS로 덮지 않는다(컴포지션 린트가 본다)
