// 공용 린트 선택자 — 웹(eslint-web.js)과 모바일이 함께 쓴다. kriedombu-ui에 기대지 않는다(모바일은 kriedombu-ui를 쓰지 않음)
// 웹 앱 · ui의 값 · 문구 검사(판정 표 06 U-10 · U-14 · 07 W1-14 · W1-15)를 모바일로 넓힌 것이 mobileParts(판정 표 15 MB-11 · MB-12)
import { nodeBuiltinPattern } from "./eslint.js"

const COLOR_HEX = String.raw`#[0-9a-fA-F]{3,8}\b`
const COLOR_FN = String.raw`\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(`
const SIZE_UNIT = String.raw`(?:^|[^\w-])-?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|pt|vh|vw|vmin|vmax|dvh|svh|ch|ex)\b`
// Tailwind 임의 값 「유틸-[값]」(w-[3px] · bg-[#fff]) · 임의 속성 「[속성:값]」 — CSS 속성 선택자([role="status"])는 걸지 않는다
const TW_ARBITRARY = String.raw`(?:^|[\s:])!?-?[a-z][\w-]*-\[[^\]\s]+\]|(?:^|[\s:])\[[a-z-]+:[^\]\s]+\]`

/** 색 · 크기 숫자 · 임의 값 Tailwind — 안내 글만 받아 만든다(ui · 앱이 같은 꼴) */
export function valueSelectors(message) {
  return [
    ...[COLOR_HEX, COLOR_FN, SIZE_UNIT, TW_ARBITRARY].flatMap((re) => [
      { selector: `Literal[value=/${re}/]`, message },
      { selector: `TemplateElement[value.raw=/${re}/]`, message },
    ]),
    // style 객체의 맨 숫자는 React가 px로 붙인다 — 0만 허용
    {
      selector: String.raw`JSXAttribute[name.name="style"] Property > Literal.value[raw=/^(?:[1-9]\d*(?:\.\d+)?|0?\.\d*[1-9]\d*)$/]`,
      message,
    },
    {
      selector: `JSXAttribute[name.name="style"] Property > UnaryExpression.value > Literal`,
      message,
    },
  ]
}

/** 화면 문구 — 한글 글 리터럴 · JSX 안 글. 형 자리의 글(TS 리터럴 형 — 형 오류 안내)은 화면에 나오지 않아 뺀다 */
export function textSelectors(message) {
  return [
    {
      selector: `Literal[value=/[가-힣]/]:not(TSLiteralType > Literal)`,
      message,
    },
    { selector: `TemplateElement[value.raw=/[가-힣]/]`, message },
    { selector: `JSXText[value=/[A-Za-z0-9가-힣]/]`, message },
  ]
}

// ── 모바일(React Native — 판정 표 15 MB-11 · MB-12 · 정할 것 6) ─────────────────
// React Native 스타일은 맨 숫자(밀도 독립 화소)다 — StyleSheet.create · style 속성 · 숫자 속성의 숫자는 0 · 1(테두리)만 · flex 값 · 「100%」만 허용.
// 나머지 여백 · 높이 · 반경 · 글자 크기 · 시간 숫자와 색은 모두 @vso/tokens에서
const MOBILE_VALUE_MESSAGE =
  "모바일은 색 · 크기 · 시간 숫자를 코드에 쓰지 않는다 — @vso/tokens 값으로(0 · 1 · flex 값 · 100%만 허용 — 판정 표 15 MB-12)"
const MOBILE_TEXT_MESSAGE =
  "화면 문구는 src/messages.ts 한 파일에 둔다(레포 CLAUDE.md 「디자인」 · 판정 표 15 MB-11)"
/** 0 · 1이 아닌 수(소수 포함) */
const NUMBER_NOT_01 = String.raw`/^(?:[2-9]\d*|1\d+|\d*\.\d+)(?:e\d+)?$/`
/** 퍼센트 글 — 「100%」만 허용 */
const PERCENT = String.raw`/^-?\d+(?:\.\d+)?%$/`
const STYLE_SCOPES = [
  'CallExpression[callee.object.name="StyleSheet"][callee.property.name="create"]',
  "JSXAttribute[name.name=/(?:^s|S)tyle$/]",
]

export function mobileValueSelectors(message = MOBILE_VALUE_MESSAGE) {
  const inStyle = STYLE_SCOPES.flatMap((scope) => [
    {
      selector: `${scope} Property:not([key.name=/^(?:flex|flexGrow|flexShrink)$/]) > Literal.value[raw=${NUMBER_NOT_01}]`,
      message,
    },
    {
      selector: `${scope} Property > UnaryExpression.value > Literal`,
      message,
    },
    {
      selector: `${scope} Property > Literal.value[value=${PERCENT}]:not([value="100%"])`,
      message,
    },
  ])
  return [
    ...valueSelectors(message).filter(
      (s) => !s.selector.includes('name.name="style"')
    ),
    ...inStyle,
    // 색 이름(「white」 · 「red」) — 색 자리의 글은 모두 tokens에서
    {
      selector: `Property[key.name=/[cC]olor$/] > Literal.value[value=/^[a-z]+$/]`,
      message,
    },
    // 숫자 속성(size={160} 등) — 줄 수(numberOfLines)만 허용
    {
      selector: `JSXAttribute:not([name.name="numberOfLines"]) > JSXExpressionContainer > Literal[raw=${NUMBER_NOT_01}]`,
      message,
    },
    // 시간 숫자 — 기다림 · 주기는 core 승인 값 · tokens 모션으로
    {
      selector: `CallExpression[callee.name=/^set(?:Timeout|Interval)$/] > Literal[raw=${NUMBER_NOT_01}]`,
      message,
    },
  ]
}

/** 모바일이 가져오면 안 되는 것(판정 표 15 MB-1 · MB-4) — api 훅 진입점 · 웹 부품 · kriedombu-ui(React 판이 다름) · Node 내장 모듈 */
const MOBILE_IMPORT_MESSAGE =
  "모바일은 api `.`만 · packages/ui · kriedombu-ui · Node 내장 모듈을 가져오지 않는다(판정 표 15 MB-1 · MB-4 · apps/mobile/CLAUDE.md)"
export const mobileImportPatterns = [
  { regex: String.raw`^@vso/api/hooks$`, message: MOBILE_IMPORT_MESSAGE },
  { regex: String.raw`^@vso/ui(?:/.*)?$`, message: MOBILE_IMPORT_MESSAGE },
  { regex: String.raw`^kriedombu-ui(?:/.*)?$`, message: MOBILE_IMPORT_MESSAGE },
  { regex: nodeBuiltinPattern.source, message: MOBILE_IMPORT_MESSAGE },
]

/** 모바일 번들에 Node 전용 API 기대를 두지 않는다(판정 표 15 MB-4 · D-019 — MQTT 코덱은 Uint8Array · 직접 짠 UTF-8) */
const MOBILE_NODE_MESSAGE =
  "모바일은 Node 전용 API(Buffer · process.versions)를 쓰지 않는다 — Uint8Array · TextEncoder 꼴로(판정 표 15 MB-4 · D-019)"
export const mobileNodeGlobals = [
  { name: "Buffer", message: MOBILE_NODE_MESSAGE },
]
/** react-native-web은 accessibilityState를 DOM에 옮기지 않는다 — aria-* 로(D-053) */
const MOBILE_A11Y_MESSAGE =
  "accessibilityState 대신 aria-*(aria-disabled · aria-busy · aria-checked …) — 웹 내보내기에서 낭독기에 전해지게(D-053)"
export const mobileA11ySelectors = [
  {
    selector: 'JSXAttribute[name.name="accessibilityState"]',
    message: MOBILE_A11Y_MESSAGE,
  },
]
export const mobileNodeSelectors = [
  {
    selector:
      'MemberExpression[object.name="process"][property.name=/^(?:versions|version|platform|release)$/]',
    message: MOBILE_NODE_MESSAGE,
  },
]

/** 모바일은 REST 주기 요청을 두지 않는다(DR-7 · DR-14 — 서버를 주기로 깨우지 않음 · 예약 · 상태는 사건 · 누름으로만 다시 받음) */
const MOBILE_POLL_MESSAGE =
  "모바일은 REST 주기 요청을 두지 않는다 — 서버를 주기로 깨우지 않게(판정 표 13 DR-7 · DR-14)"
export const mobilePollSelectors = [
  {
    selector: 'Property[key.name="refetchInterval"]',
    message: MOBILE_POLL_MESSAGE,
  },
  {
    selector:
      "CallExpression[callee.name=/^set(?:Timeout|Interval)$/] CallExpression[callee.name=/^refetch/]",
    message: MOBILE_POLL_MESSAGE,
  },
  {
    selector:
      "CallExpression[callee.name=/^set(?:Timeout|Interval)$/] CallExpression[callee.property.name=/^(?:refetch|invalidateQueries|refetchQueries)/]",
    message: MOBILE_POLL_MESSAGE,
  },
]

/**
 * 방 이름은 realtime `roomNameOf(data, id, 모를 때 문구)`로 — `rooms.get(…)?.name ?? …`은 모를 때 내부 ID(`room-d`)를 화면에 보였다
 * (다시 맞추는 동안 data가 없고 REST 줄은 남음 · 모바일 앱 한살이 — 판정 표 16 검증기록 §6). 웹 앱 셋 · 모바일 src에 건다
 */
export const roomNameSelectors = [
  {
    selector:
      'LogicalExpression[operator="??"] > ChainExpression.left > MemberExpression[property.name="name"] > CallExpression.object[callee.property.name="get"][callee.object.property.name="rooms"]',
    message:
      "방 이름은 realtime roomNameOf(data, id, messages의 모를 때 문구)로 — `rooms.get(…)?.name ?? id`는 다시 맞추는 동안 내부 ID를 보인다",
  },
]

/**
 * 화면 이름 차례는 숫자를 값으로 견준다(R-12 — 글자 비교면 「조명 10」이 「조명 2」 앞).
 * `a.name < b.name` 비교와 옵션 없는 `name.localeCompare(…)`를 막는다 — `localeCompare(b.name, "ko", { numeric: true })`. 웹 앱 셋 · 모바일 src에 건다
 */
const NAME_SORT_MESSAGE =
  '이름 차례는 localeCompare(b.name, "ko", { numeric: true })로 — 글자 비교는 「조명 10」을 「조명 2」 앞에 둔다(R-12)'
export const nameSortSelectors = [
  {
    selector:
      "BinaryExpression[operator=/^[<>]=?$/][left.property.name='name'][right.property.name='name']",
    message: NAME_SORT_MESSAGE,
  },
  {
    selector:
      "CallExpression[callee.property.name='localeCompare'][callee.object.property.name='name'][arguments.length<3]",
    message: NAME_SORT_MESSAGE,
  },
]

/**
 * 앱 저장소(실시간 상태 · 세션 · 단말)는 Zustand 저장소이고 화면은 앱의 훅으로만 읽는다(D-119 · 플랜 원칙 1 「공고 스택을 그대로」).
 * `useSyncExternalStore`로 저장소를 바로 붙이면 Zustand를 비켜 가 저장소가 둘이 된다 — 웹 앱 셋 · 모바일 src에 건다.
 * 브라우저 주소(location) 읽기는 앱 상태가 아니라 웹 앱의 src/router.ts 한 곳만 받는다(appParts 끝 블록)
 */
export const STORE_HOOK_MESSAGE =
  "앱 저장소(실시간 상태 · 세션 · 단말)는 Zustand 훅(src/stores.ts · 모바일 src/context.tsx)으로 읽는다 — useSyncExternalStore로 바로 붙이지 않는다(D-119). 브라우저 주소 읽기는 src/router.ts 한 곳"
export const storeHookSelectors = [
  {
    selector: "ImportSpecifier[imported.name='useSyncExternalStore']",
    message: STORE_HOOK_MESSAGE,
  },
  {
    selector: "MemberExpression[property.name='useSyncExternalStore']",
    message: STORE_HOOK_MESSAGE,
  },
]

/**
 * 모바일 앱의 eslint.config.mjs 끝에 펼친다.
 * - [0] src · App.tsx · app.config.ts(messages.ts · 시험 뺌): 값 + 문구 + 주기 요청 금지 + Node 전용 API 금지 + 가져오기 금지
 * - [1] src 시험: 값 + Node 전용 API 금지 + 가져오기 금지
 */
export function mobileParts() {
  return [
    {
      files: ["src/**/*.{ts,tsx}", "App.tsx", "app.config.ts"],
      ignores: ["src/messages.ts", "src/**/*.test.{ts,tsx}"],
      rules: {
        "no-restricted-syntax": [
          "error",
          ...mobileValueSelectors(),
          ...textSelectors(MOBILE_TEXT_MESSAGE),
          ...mobilePollSelectors,
          ...mobileNodeSelectors,
          ...mobileA11ySelectors,
          ...roomNameSelectors,
          ...storeHookSelectors,
          ...nameSortSelectors,
        ],
        "no-restricted-globals": ["error", ...mobileNodeGlobals],
        "no-restricted-imports": ["error", { patterns: mobileImportPatterns }],
      },
    },
    {
      files: ["src/**/*.test.{ts,tsx}"],
      rules: {
        "no-restricted-syntax": [
          "error",
          ...mobileValueSelectors(),
          ...mobileNodeSelectors,
        ],
        "no-restricted-globals": ["error", ...mobileNodeGlobals],
        "no-restricted-imports": ["error", { patterns: mobileImportPatterns }],
      },
    },
  ]
}
