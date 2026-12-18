// 팔레트 판정 쪽(개발 전용 · 납품 전 지움)의 글 — 이 폴더의 글은 모두 여기에 둔다
// 팔레트 만드는 법은 palettes.mjs(id가 같음) · 모두 브랜드 청록 기반(D-027)

export const page = {
  title: "팔레트 고르기",
  description:
    "판정된 시안(D-031 — 회색 위 흰 카드 · 빽빽 · 강조에만 · 글자 펼침 · 칠한 구역 · 모서리 작게)에 팔레트를 칠해 봅니다. 모두 브랜드 청록에서 나왔고 대비 · 면 검사를 통과했습니다.",
  decideTitle: "정할 것 — 팔레트 하나",
  decide:
    "팔레트 하나를 고릅니다. 권고를 미리 골라 두었습니다. 이 칸은 화면을 내려도 따라옵니다. 오른쪽 위 틀은 고른 팔레트로 칠한 시안 화면(창 폭에 맞춰 줄임)이고, 그 아래 견본은 팔레트마다 실제 부품을 칠한 것입니다.",
  answerLabel: "보낼 줄",
  answer: (id: string) => `팔레트 판정: ${id}`,
  reset: "권고로",
  recommendedMark: "권고",
  why: "권고 까닭: 브랜드 색 그대로이고, D-027에서 이 색을 본 뒤 「괜찮은거 같은데」로 정했습니다. 나머지는 같은 청록에서 회색 기운 · 단추 · 안내 색 · 색상만 한 가지씩 바꾼 것입니다.",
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
    "따뜻한 회색은 만들 수 없었습니다 — 생성기가 채도 낮은 시드를 순회색으로 바꿉니다",
    "청록의 명도만 바꾸거나 채도를 높인 시드는 생성기가 글자 대비를 맞추며 강조색이 p1과 거의 같아져 뺐습니다 — 깊은 청록(p13)만 강조 명도를 직접 낮췄습니다",
    "p2 · p4 · p5 · p11 · p12는 회색 본문에서 주의 글 대비가 4.5에 못 미쳐 그 글 색만 명도를 0.03 낮췄습니다",
  ],
  notesTitle: "만들며 알게 된 것",
} as const

export const palettes = {
  p1: {
    name: "p1 브랜드 청록 그대로(지금 앱)",
    help: "청록 기운 회색 · 안내는 파랑",
  },
  p2: { name: "p2 브랜드 청록 + 순회색", help: "회색에서 청록 기운을 뺌" },
  p3: {
    name: "p3 브랜드 청록 + 잉크 단추",
    help: "주 단추는 글자색 · 청록은 선택 · 링크 · 차트",
  },
  p4: {
    name: "p4 잉크 단추 + 순회색",
    help: "가장 무채 — 색은 상태와 선택에만",
  },
  p5: { name: "p5 초록 쪽 청록", help: "색상 −18°(민트에 가까움)" },
  p6: { name: "p6 파랑 쪽 청록", help: "색상 +14° · 안내도 같은 쪽 파랑" },
  p7: { name: "p7 하늘색", help: "색상 +30°" },
  p8: { name: "p8 낮은 채도 청록", help: "채도 60% — 차분함" },
  p9: { name: "p9 안내도 청록", help: "진행 · 안내 글을 파랑 대신 청록" },
  p10: { name: "p10 안내는 남색", help: "진행 · 안내 글을 남색(라이트)" },
  p11: { name: "p11 파랑 쪽 청록 + 순회색", help: "p6 + p2" },
  p12: { name: "p12 낮은 채도 + 순회색", help: "p8 + p2" },
  p13: { name: "p13 깊은 청록", help: "강조 명도 −0.08(라이트)" },
} as const

export type PaletteId = keyof typeof palettes
export const RECOMMENDED_PALETTE: PaletteId = "p1"
