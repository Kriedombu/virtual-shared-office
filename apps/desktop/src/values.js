// 승인 값 — 근거는 docs/decisions.md D-010 2번 · 5번 · 판정 표 12 「사람이 정할 것」(D-029 권고대로). 값을 바꾸려면 결정 기록부터 고친다

const SECOND = 1000

/** 다시 붙기 간격 1 · 2 · 4 · 8 · 16 · 30초, 그 뒤 30초마다 · ±20% 흔들기 — D-010 2번(안내 쪽 다시 열기 · 이어 죽을 때 다시 띄우기 — 정할 것 6 · 7번) */
export const RETRY_STEPS_MS = [1, 2, 4, 8, 16, 30].map((s) => s * SECOND)
export const RETRY_JITTER = 0.2

/** 멈춤(unresponsive)이 이만큼 이어지면 다시 띄움 — 화면 끊김 판정 10초(D-010 2번)를 다시 씀(정할 것 6번) */
export const UNRESPONSIVE_MS = 10 * SECOND

/**
 * 다시 띄운 뒤 이만큼 살아 있으면 「이어 죽음」 셈을 처음으로 — 다시 붙기 간격의 가장 긴 값(30초)을 다시 씀.
 * 정한 값 없음(정할 것 6번은 「이어 죽으면 간격대로」만 정함) — 검증 기록에 근사로 적음
 */
export const CRASH_STREAK_RESET_MS = 30 * SECOND

/** 갱신 자격 꼴의 길이 — simulator `src/tokens.ts` newRefreshCredential(32바이트 base64url = 43자 · 정할 것 4번) */
export const CREDENTIAL_MAX = 43

/** preload가 내보내는 이름 하나 · 함수 셋(정할 것 4번) */
export const BRIDGE_NAME = "vsoDesktop"
export const BRIDGE_FUNCTIONS = /** @type {const} */ ([
  "saveCredential",
  "loadCredential",
  "clearCredential",
])

/** IPC 채널 — 함수 하나에 채널 하나(preload.cjs가 같은 글을 따로 적음 · 시험이 맞춰 봄) */
export const CHANNELS = /** @type {const} */ ({
  saveCredential: "vso:credential:save",
  loadCredential: "vso:credential:load",
  clearCredential: "vso:credential:clear",
})

/** 앱 안 사용자 프로토콜(안내 쪽 — file:// 대신 · 체크리스트 18 · 정할 것 7번) */
export const NOTICE_SCHEME = "vso-desktop"
export const NOTICE_ORIGIN = `${NOTICE_SCHEME}://notice`

/** 보안 저장소의 암호문 파일(앱 데이터 폴더 안) */
export const CREDENTIAL_FILE = "refresh-credential.bin"
