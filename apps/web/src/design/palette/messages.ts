// 팔레트 판정 쪽(개발 전용 · 납품 전 지움)의 글 — 이 폴더의 글은 모두 여기에 둔다
// 팔레트 만드는 법은 palettes.mjs(id가 같음) · 2차(2026-12-19 — 「파란색이 아니라 약간 회색 느낌」 · 참고 시안의 따뜻한 회색 · 금색)

export const page = {
  title: "팔레트 고르기",
  description:
    "지금 셸(D-038 — 옅은 사이드 · 상단 바 · 흰 본문)에 팔레트를 칠해 봅니다. 모두 kriedombu-ui 대비 · 면 검사를 통과했습니다. 청록은 흰 바탕에서 글자 대비를 맞추는 명도에서 채도를 크게 낼 수 없어(강조 채도 0.094 — 같은 명도 파랑 0.142) 회색빛으로 보입니다.",
  decideTitle: "정할 것 — 팔레트 하나",
  decide:
    "팔레트 하나를 고릅니다. 권고를 미리 골라 두었습니다. 이 칸은 화면을 내려도 따라옵니다. 오른쪽 위 틀은 고른 팔레트로 칠한 시안 화면(창 폭에 맞춰 줄임)이고, 그 아래 견본은 팔레트마다 실제 부품을 칠한 것입니다.",
  answerLabel: "보낼 줄",
  answer: (id: string) => `팔레트 판정: ${id}`,
  reset: "권고로",
  recommendedMark: "권고",
  why: "권고 까닭: 「회색 느낌」의 원인이 청록의 낮은 채도라 색상을 파랑으로 옮겨야 풀립니다. 파랑 가운데 브랜드 청록에 가장 가까운 하늘 파랑입니다(D-027의 브랜드 기반에서 가장 덜 벗어남).",
  pickLabel: "팔레트",
  modeLabel: "모드",
  modes: { light: "라이트", dark: "다크" },
  screenLabel: "화면",
  widthLabel: "화면 폭",
  frameLabel: (screen: string, width: string) => `${screen} · ${width}`,
  sample: {
    primary: "예약 만들기",
    secondary: "다시 시도",
    link: "자세히 보기",
    states: {
      on: "켜짐",
      info: "재실 있음",
      warning: "기준 넘음",
      danger: "시간 초과",
    },
  },
  notes: [
    "청록의 색상을 파랑 쪽으로 22° 옮긴 p4도 강조 채도가 거의 그대로라 회색빛이 남습니다 — 회색 느낌을 풀려면 파랑(색상 250° 넘어)까지 가야 합니다",
    "따뜻한 회색은 금색 시드가 낸 중립 역할을 빌려 만들었습니다(p3 · p8 · p11) — 1차 쪽의 「만들 수 없음」은 이 판에서 맞지 않습니다",
    "셸 기운(p2 · p7 · p12)은 사이드 · 상단 바만 강조 색상으로 옅게 물들입니다(명도 그대로 · 채도 0.016-0.018)",
  ],
  notesTitle: "만들며 알게 된 것",
} as const

export const palettes = {
  p1: { name: "p1 브랜드 청록(지금 앱)", help: "중립 셸 · 짙은 청록 강조" },
  p2: {
    name: "p2 브랜드 청록 + 청록 셸",
    help: "사이드 · 상단 바만 청록 기운",
  },
  p3: { name: "p3 브랜드 청록 + 따뜻한 회색", help: "참고 시안의 베이지 바탕" },
  p4: { name: "p4 파랑 쪽 청록", help: "색상 +22° — 여전히 청록빛" },
  p5: {
    name: "p5 하늘 파랑",
    help: "브랜드에 가장 가까운 파랑",
  },
  p6: { name: "p6 맑은 파랑", help: "보랏빛이 조금 도는 파랑" },
  p7: { name: "p7 맑은 파랑 + 파랑 셸", help: "사이드 · 상단 바만 파랑 기운" },
  p8: { name: "p8 맑은 파랑 + 따뜻한 회색", help: "파랑 강조 · 베이지 바탕" },
  p9: { name: "p9 앞 시드 파랑(D-024)", help: "하늘 파랑보다 조금 깊음" },
  p10: { name: "p10 남색", help: "깊고 무거움" },
  p11: { name: "p11 금색 + 따뜻한 회색", help: "참고 시안에 가장 가까움" },
  p12: { name: "p12 금색 + 금 셸", help: "사이드 · 상단 바가 더 따뜻함" },
  p13: { name: "p13 초록", help: "짙은 초록" },
  p14: { name: "p14 인디고", help: "파랑과 보라 사이" },
  p15: { name: "p15 보라", help: "부드러운 보라" },
} as const

export type PaletteId = keyof typeof palettes
export const RECOMMENDED_PALETTE: PaletteId = "p5"
