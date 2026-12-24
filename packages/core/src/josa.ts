// 조사 고르기 — 바뀌는 글(시각 · 방 이름 · 제목 · 계정 라벨) 뒤에 조사를 박아 두면 「00:16로」 · 「입주 상담를」처럼 틀린다(D-091 · 검증기록 16 §5).
// 끝 글자를 읽는 소리의 받침으로 고른다: 한글 음절 · 숫자(0 영 · 1 일 · 2 이 · 3 삼 · 4 사 · 5 오 · 6 육 · 7 칠 · 8 팔 · 9 구 — 두 자리 이상의 끝 0은 십 · 백처럼 받침) ·
// 영문 글자(L 엘 · M 엠 · N 엔 · R 알만 받침). 그 밖(기호 · 빈 글)은 받침 없음으로 친다

/** 끝소리 — 받침 없음 · ㄹ 받침 · 그 밖의 받침 */
export type FinalSound = "none" | "rieul" | "other"

const DIGIT: Readonly<Record<string, FinalSound>> = {
  "0": "other",
  "1": "rieul",
  "2": "none",
  "3": "other",
  "4": "none",
  "5": "none",
  "6": "other",
  "7": "rieul",
  "8": "rieul",
  "9": "none",
}

const LATIN: Readonly<Record<string, FinalSound>> = {
  l: "rieul",
  r: "rieul",
  m: "other",
  n: "other",
}

export function finalSound(word: string): FinalSound {
  // 문구 시험이 가짜 인자(숫자 등)로 부르므로 글로 바꿔 본다
  const t = String(word).trimEnd()
  const last = t.at(-1)
  if (last === undefined) return "none"
  const code = last.charCodeAt(0) - 0xac00
  if (code >= 0 && code <= 11171) {
    const f = code % 28
    return f === 0 ? "none" : f === 8 ? "rieul" : "other"
  }
  if (last in DIGIT) return DIGIT[last]!
  return LATIN[last.toLowerCase()] ?? "none"
}

/** 「(으)로」 — 받침 없음 · ㄹ 받침이면 「로」 */
export const josaRo = (word: string): string =>
  finalSound(word) === "other" ? "으로" : "로"

/** 「을/를」 */
export const josaEul = (word: string): string =>
  finalSound(word) === "none" ? "를" : "을"

/** 「이/가」 */
export const josaGa = (word: string): string =>
  finalSound(word) === "none" ? "가" : "이"
