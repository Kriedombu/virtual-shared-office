// 직접 만든 작은 부품 — React Native라 kriedombu-ui 부품을 쓸 수 없다(5-2 4번). 값은 모두 tokens(theme.ts)에서
// 짝(간격 대조 — 판정 표 15 MB-16 · `pnpm capture:mobile-pairs`가 같은 값을 잼): Btn ↔ kui Button(compact) · Chip ↔ kui StatusTabs 칩 ·
//   Card ↔ kui Panel · Notice ↔ kui Alert · Badge ↔ kui StatusBadge · Sheet ↔ kui BottomSheet(알림 카드 줄 ↔ 카드형 ListRow는 Alerts.tsx)
import {
  createContext,
  useContext,
  type ComponentRef,
  type ReactNode,
  type Ref,
} from "react"
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import {
  CHIP_TOUCH,
  FONT,
  SHEET_FIXED,
  corner,
  gap,
  ink,
  size,
  type FontRole,
} from "../theme.ts"
import { CloseGlyph, StatusGlyph, type StatusKind } from "./icons.tsx"

/** 화면 제목 — 웹 내보내기에서 1단계 제목(RN 웹은 aria-level을 받음 · RN 타입에는 없고 네이티브는 무시 — MB-57 axe page-has-heading-one) */
const HEADING_ONE = {
  role: "heading",
  ...({ "aria-level": 1 } as object),
} as const
/** 화면 안 묶음 제목 — 2단계(RN 웹은 「header」를 1단계로 그림) */
const HEADING_TWO = {
  role: "heading",
  ...({ "aria-level": 2 } as object),
} as const

/**
 * 낱말 단위 줄바꿈(MB-81 — kriedombu-ui `word-break: keep-all` · `overflow-wrap: anywhere`와 같게 · 「다른 사람 / 의」처럼 낱말 안에서 끊던 결함 — D-082).
 * 웹 내보내기는 CSS 둘(react-native-web이 그대로 옮김 · RN 형 정의에는 없는 웹 전용 값), iOS는 `lineBreakStrategyIOS="hangul-word"`.
 * Android는 React Native에 같은 값이 없다(Android 13 LineBreakConfig를 내보내지 않음 — 운영체제 줄바꿈 그대로)
 */
export const WORD_BREAK: object =
  Platform.OS === "web"
    ? { wordBreak: "keep-all", overflowWrap: "anywhere" }
    : {}

/** 글꼴을 불러왔는가 — 못 불렀으면 시스템 글꼴(MB-14) */
export const FontsReady = createContext(false)

type Tone = "neutral" | "info" | "success" | "warning" | "danger"

const TONE: Readonly<
  Record<
    Tone,
    { readonly bg: string; readonly fg: string; readonly line: string }
  >
> = {
  neutral: {
    bg: ink["surface-secondary"],
    fg: ink.foreground,
    line: ink.border,
  },
  info: {
    bg: ink["info-soft"],
    fg: ink["info-foreground"],
    line: ink["info-foreground"],
  },
  success: {
    bg: ink["success-soft"],
    fg: ink["success-soft-foreground"],
    line: ink.success,
  },
  warning: {
    bg: ink["warning-soft"],
    fg: ink["warning-soft-foreground"],
    line: ink.warning,
  },
  danger: {
    bg: ink["danger-soft"],
    fg: ink["danger-soft-foreground"],
    line: ink.danger,
  },
}
export const toneColor = (tone: Tone) => TONE[tone]

export function Txt({
  children,
  role = "regular",
  variant = "body",
  muted = false,
  style,
  ...rest
}: {
  readonly children: ReactNode
  readonly role?: FontRole
  readonly variant?: "title" | "section" | "body" | "small"
  readonly muted?: boolean
  readonly style?: StyleProp<TextStyle>
  readonly accessibilityRole?: "header" | "text"
  readonly testID?: string
  readonly numberOfLines?: number
}) {
  const fonts = useContext(FontsReady)
  return (
    <Text
      {...rest}
      lineBreakStrategyIOS="hangul-word"
      {...(variant === "title"
        ? HEADING_ONE
        : rest.accessibilityRole === "header"
          ? HEADING_TWO
          : {})}
      style={[
        WORD_BREAK,
        s[variant],
        muted && s.muted,
        fonts && { fontFamily: FONT[variant === "title" ? "title" : role] },
        style,
      ]}
    >
      {children}
    </Text>
  )
}

export function Btn({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  busy = false,
  accessibilityLabel,
  testID,
  wide = false,
  ref,
}: {
  readonly label: string
  readonly onPress: () => void
  readonly variant?: BtnVariant
  readonly disabled?: boolean
  readonly busy?: boolean
  readonly accessibilityLabel?: string
  readonly testID?: string
  readonly wide?: boolean
  /** 단추 자체 손잡이 — 초점을 되돌릴 때(둘러보기를 닫으면 「데모 안내」로 · D-081) */
  readonly ref?: Ref<ComponentRef<typeof View>>
}) {
  const off = disabled || busy
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      // 상태는 aria-* 로 — react-native-web 0.21은 accessibilityState를 DOM에 옮기지 않는다(네이티브는 RN 0.71부터 aria-*를 받음)
      aria-disabled={off}
      aria-busy={busy}
      disabled={off}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        s.btn,
        variant === "primary" && s.btnPrimary,
        variant === "outline" && s.btnOutline,
        variant === "danger" && s.btnDanger,
        wide && s.wide,
        pressed && !off && PRESSED[variant],
        off && s.disabled,
      ]}
    >
      {busy && <ActivityIndicator color={off ? ink.muted : TEXT[variant]} />}
      <Txt
        role="control"
        style={[s.btnText, { color: off ? ink.muted : TEXT[variant] }]}
      >
        {label}
      </Txt>
    </Pressable>
  )
}

export function Chip({
  label,
  selected,
  onPress,
  testID,
}: {
  readonly label: string
  readonly selected: boolean
  readonly onPress: () => void
  readonly testID?: string
}) {
  return (
    <Pressable
      // 하나 고르기 — 줄(radiogroup) 안의 radio · aria-checked(네이티브 · 웹 모두 전해짐)
      accessibilityRole="radio"
      aria-checked={selected}
      onPress={onPress}
      testID={testID}
      // 보이는 높이는 kui 칩(24 — 사용자 판정 2026-12-07)과 같게 두고 누르는 자리만 위아래로 넓힌다
      hitSlop={{ top: CHIP_TOUCH.slop, bottom: CHIP_TOUCH.slop }}
      style={[s.chip, selected && s.chipOn]}
    >
      <Txt role={selected ? "strong" : "regular"} variant="small">
        {label}
      </Txt>
    </Pressable>
  )
}

/**
 * 가로로 미는 칩 줄 — 칸은 화면(시트) 끝에서 끝까지, 첫 칩은 글 여백에서 시작한다.
 * `inSheet`: 시트 본문은 이미 좌우 여백(dlg)이 있다 → 그만큼 밖으로 빼서 끝까지 닿게 한다(여백이 두 번 들던 결함 — 검증기록 15 · check:mobile-web이 막음)
 */
export function ChipRow({
  children,
  label,
  inSheet = false,
}: {
  readonly children: ReactNode
  readonly label: string
  readonly inSheet?: boolean
}) {
  return (
    <ScrollView
      horizontal
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      showsHorizontalScrollIndicator={false}
      style={[s.chipRowOuter, inSheet && s.chipRowSheet]}
      contentContainerStyle={[s.chipRow, inSheet && s.chipRowSheetInner]}
    >
      {children}
    </ScrollView>
  )
}

export function Card({
  children,
  style,
  testID,
  accessibilityLabel,
}: {
  readonly children: ReactNode
  readonly style?: StyleProp<ViewStyle>
  readonly testID?: string
  readonly accessibilityLabel?: string
}) {
  return (
    <View
      style={[s.card, style]}
      testID={testID}
      accessibilityLabel={accessibilityLabel}
    >
      {children}
    </View>
  )
}

/** 화면 안 얼럿 — kui Alert 꼴(상태 아이콘 + 제목 · 설명 · 흰 바탕 · 테두리). 회색(neutral)은 Alert에 없어 정보 꼴로 */
const ALERT_KIND: Readonly<Record<Tone, StatusKind>> = {
  neutral: "info",
  info: "info",
  success: "success",
  warning: "warning",
  danger: "danger",
}

export function Notice({
  tone,
  text,
  note,
  action,
  testID,
  live = false,
}: {
  readonly tone: Tone
  readonly text: string
  readonly note?: string | null
  /** 얼럿 안 단추(kui AlertActions 자리 — 글 아래 · 사이 space-2) */
  readonly action?: ReactNode
  readonly testID?: string
  /** 한 번 읽을 결과(명령 결과 · 예약 결과)만 — 바뀌는 수치 자리에는 두지 않음(MB-29) */
  readonly live?: boolean
}) {
  const kind = ALERT_KIND[tone]
  const fg = TONE[kind].fg
  return (
    <View
      testID={testID}
      accessibilityLiveRegion={live ? "polite" : "none"}
      style={s.notice}
    >
      <View style={s.noticeIcon} testID="notice-icon">
        <StatusGlyph kind={kind} color={fg} size={gap["space-4"]} />
      </View>
      <View style={s.noticeBody}>
        <Txt role="strong" style={{ color: fg }}>
          {text}
        </Txt>
        {note ? (
          <Txt variant="small" muted>
            {note}
          </Txt>
        ) : null}
        {action ? <View style={s.actions}>{action}</View> : null}
      </View>
    </View>
  )
}

/**
 * 빈 상태 · 조회 실패 — kui EmptyState · ErrorState(block) 꼴(점선 상자 · 제목 16 · 설명 · 갈 길 단추).
 * 빈 목록은 이것, 폼 거절 · 상태 안내 · 명령 결과는 Notice(kui Alert)
 */
export function StateBox({
  title,
  text,
  action,
  testID,
  live = false,
}: {
  readonly title: string
  readonly text?: string
  readonly action?: ReactNode
  readonly testID?: string
  /** 조회 실패처럼 생겼을 때 한 번 읽을 것만 */
  readonly live?: boolean
}) {
  return (
    <View
      testID={testID}
      accessibilityLiveRegion={live ? "polite" : "none"}
      style={s.stateBox}
    >
      <Txt variant="section" role="strong">
        {title}
      </Txt>
      {text ? (
        <Txt variant="small" muted>
          {text}
        </Txt>
      ) : null}
      {action ? <View style={s.stateActions}>{action}</View> : null}
    </View>
  )
}

/** 상태 배지 — kui StatusBadge 꼴(옅은 바탕 · 상태 아이콘 + 글 · 회색은 아이콘 없음) */
export function Badge({
  tone,
  text,
  testID = "badge",
}: {
  readonly tone: Tone
  readonly text: string
  readonly testID?: string
}) {
  const c =
    tone === "neutral"
      ? { bg: ink["default-soft"], fg: ink["default-soft-foreground"] }
      : TONE[tone]
  return (
    <View testID={testID} style={[s.badge, { backgroundColor: c.bg }]}>
      {tone !== "neutral" && (
        <StatusGlyph kind={tone} color={c.fg} size={gap["space-3"]} narrow />
      )}
      <Txt role="control" style={[s.badgeText, { color: c.fg }]}>
        {text}
      </Txt>
    </View>
  )
}

export function Skeleton({
  rows,
  label,
}: {
  readonly rows: number
  readonly label: string
}) {
  return (
    <View
      accessibilityLabel={label}
      accessibilityRole="progressbar"
      style={s.skeletonWrap}
    >
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={s.skeleton} />
      ))}
    </View>
  )
}

/** 아래 시트 — Modal(뒤 막 · 닫기 단추) */
export function Sheet({
  open,
  title,
  onClose,
  closeLabel,
  children,
  footer,
}: {
  readonly open: boolean
  readonly title: string
  readonly onClose: () => void
  readonly closeLabel: string
  readonly children: ReactNode
  readonly footer?: ReactNode
}) {
  // 화면 아래 안전 영역(Android 탐색 막대 · iPhone · iPad 홈 표시줄) — 시트는 화면 끝까지 그려지므로 아래 줄을 그만큼 올린다.
  // kui BottomSheet의 `padding-bottom: calc(… + env(safe-area-inset-bottom))`과 같은 몫(D-104 — 갤럭시에서 「예약 확인」이 탐색 막대 뒤에 깔림)
  const { top, bottom } = useSafeAreaInsets()
  // 닫혀 있으면 그리지 않는다 — 탭 화면이 살아 있는 동안 빈 대화 상자 · 빈 제목이 남지 않게(MB-57)
  if (!open) return null
  return (
    <Modal
      visible
      transparent
      // Android: 막이 상태 표시줄 · 탐색 막대 뒤까지 덮고 시트는 위 안전 영역 몫만큼 올림(기기 · 판마다 같게)
      statusBarTranslucent
      navigationBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
      // 대화 상자의 이름 = 제목(RN 웹 Modal이 바깥 칸에 넘김 · 열린 뒤 role="dialog" — MB-57 axe aria-dialog-name)
      {...({ "aria-label": title } as object)}
    >
      {/* 막은 상태 표시줄 뒤까지 · 시트는 그 아래까지만 자람(maxHeight 100%) */}
      <View style={[s.backdrop, { paddingTop: top }]}>
        <Pressable
          style={s.backdropHit}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          focusable={false}
        />
        <View style={s.sheet} testID="sheet">
          <View style={s.handle} testID="sheet-handle" />
          <View style={s.sheetHead}>
            <Txt variant="section" role="strong" accessibilityRole="header">
              {title}
            </Txt>
          </View>
          <ScrollView contentContainerStyle={s.sheetBody}>
            {children}
          </ScrollView>
          {footer ? (
            <View
              style={[
                s.sheetFoot,
                { paddingBottom: s.sheetFoot.paddingBottom + bottom },
              ]}
              testID="sheet-foot"
            >
              {footer}
            </View>
          ) : (
            <View
              style={[s.sheetEnd, { height: s.sheetEnd.height + bottom }]}
              testID="sheet-end"
            />
          )}
          {/* kui 시트 닫기 × — 오른쪽 위 구석(머리 줄과 겹치지 않게 제목 칸이 오른쪽을 비움) */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={closeLabel}
            onPress={onClose}
            testID="sheet-close"
            hitSlop={gap["space-2"]}
            style={({ pressed }) => [s.close, pressed && s.closePressed]}
          >
            <CloseGlyph color={ink.foreground} size={gap["space-4"]} />
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

type BtnVariant = "primary" | "outline" | "danger"
const TEXT: Readonly<Record<BtnVariant, string>> = {
  primary: ink["action-foreground"],
  outline: ink.foreground,
  danger: ink["danger-fill-foreground"],
}
const PRESSED: Readonly<Record<BtnVariant, ViewStyle>> = {
  primary: { backgroundColor: ink["action-hover"] },
  outline: { backgroundColor: ink.press, borderColor: ink["press-border"] },
  danger: { backgroundColor: ink["danger-fill-hover"] },
}

const s = StyleSheet.create({
  title: { fontSize: size.t, lineHeight: size["t-lh"], color: ink.foreground },
  section: {
    fontSize: size.s,
    lineHeight: size["s-lh"],
    color: ink.foreground,
  },
  body: { fontSize: size.b, lineHeight: size["b-lh"], color: ink.foreground },
  small: { fontSize: size.x, lineHeight: size["x-lh"], color: ink.foreground },
  muted: { color: ink.muted },
  btn: {
    minHeight: size["c-h"],
    paddingHorizontal: size["c-px"],
    borderRadius: corner["c-r"],
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: size["c-g"],
  },
  btnPrimary: { backgroundColor: ink.action },
  btnOutline: {
    backgroundColor: ink["control-bg"],
    borderWidth: 1,
    borderColor: ink["control-line"],
  },
  btnDanger: { backgroundColor: ink["danger-fill"] },
  btnText: { fontSize: size["c-fs"], lineHeight: size["c-lh"] },
  wide: { alignSelf: "stretch" },
  disabled: {
    backgroundColor: ink["surface-tertiary"],
    borderColor: ink.border,
  },
  chip: {
    minHeight: gap["space-5"],
    paddingHorizontal: gap["space-2"],
    borderRadius: corner["c-r"],
    borderWidth: 1,
    borderColor: ink.lite,
    backgroundColor: ink.surface,
    justifyContent: "center",
  },
  chipOn: { backgroundColor: ink["accent-soft"], borderColor: ink.accent },
  // 안쪽 여백 = 칩 hitSlop(누르는 자리가 줄 안에 들게) · 바깥 음수 여백으로 배치는 그대로(CHIP_TOUCH)
  chipRow: {
    gap: size["c-g"],
    paddingHorizontal: size.gut,
    paddingVertical: CHIP_TOUCH.rowPad,
  },
  chipRowOuter: { marginVertical: CHIP_TOUCH.pull },
  chipRowSheet: { marginHorizontal: -size.dlg },
  chipRowSheetInner: { paddingHorizontal: size.dlg },
  // kui Panel 짝 — 테두리는 Panel과 같은 separator(앞은 border #d5dadb — M-0을 어드민 S-1 패널과 재서 견줌 · D-082)
  card: {
    backgroundColor: ink.surface,
    borderRadius: corner["card-r"],
    borderWidth: 1,
    borderColor: ink.separator,
    padding: size["card-p"],
    gap: size["c-g"],
  },
  notice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: gap["space-4"],
    padding: size["card-p"],
    borderWidth: 1,
    borderColor: ink.border,
    borderRadius: corner["card-r"],
    backgroundColor: ink.surface,
  },
  // 아이콘 칸 높이 = 제목 줄 높이(가운데) — kui Alert의 24 × 24(안 여백 4)는 compact 제목 줄 20보다 커 아이콘이 2 아래로 처졌다
  // (사용자 「서버연결 메시지에서 아이콘과 텍스트의 세로 정렬이 안맞는거같아」 · check:mobile-web 「얼럿 아이콘」 · kriedombu-ui 요청 목록)
  noticeIcon: {
    paddingHorizontal: gap["space-1"],
    height: size["b-lh"],
    justifyContent: "center",
  },
  noticeBody: { flex: 1 },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    rowGap: gap["space-2"],
    columnGap: gap["space-3"],
    marginTop: gap["space-2"],
  },
  stateBox: {
    alignItems: "flex-start",
    gap: gap["space-2"],
    padding: gap["space-5"],
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: ink["empty-border"],
    borderRadius: corner["card-r"],
  },
  stateActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    rowGap: gap["space-2"],
    columnGap: gap["space-3"],
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: gap["space-1"],
    paddingHorizontal: size["ch-px"],
    paddingVertical: size["ch-py"],
    borderRadius: corner["ch-r"],
  },
  badgeText: { fontSize: size["ch-fs"], lineHeight: size["ch-lh"] },
  skeletonWrap: { gap: size["c-g"] },
  skeleton: {
    height: size["row-h"],
    borderRadius: corner["c-r"],
    backgroundColor: ink["surface-tertiary"],
  },
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: ink.backdrop,
  },
  backdropHit: { flex: 1 },
  // kui BottomSheet 꼴: 둘레 dlg · 손잡이 → 사이 space-2 → 제목(16 · 600) → 사이 space-1 → 본문 → 사이 space-4 → 아래 줄 · 닫기 ×는 구석 space-2
  sheet: {
    // 태블릿에서 가로로 늘어지지 않게 최대 폭 · 가운데(D-103 — 사용자 「아이패드에서 모달 너비가 너무 길어.」)
    width: "100%",
    maxWidth: SHEET_FIXED.maxW,
    alignSelf: "center",
    backgroundColor: ink.overlay,
    borderTopLeftRadius: corner["dlg-r"],
    borderTopRightRadius: corner["dlg-r"],
    paddingTop: size.dlg,
    maxHeight: "100%",
  },
  handle: {
    alignSelf: "center",
    width: SHEET_FIXED.handleW,
    height: SHEET_FIXED.handleH,
    borderRadius: SHEET_FIXED.handleH / 2,
    backgroundColor: ink.separator,
    marginBottom: gap["space-2"],
  },
  sheetHead: {
    paddingLeft: size.dlg,
    paddingRight: size.dlg + gap["space-7"] - size.gut,
    marginBottom: gap["space-1"],
  },
  sheetBody: { paddingHorizontal: size.dlg, gap: size.k },
  sheetFoot: {
    paddingHorizontal: size.dlg,
    paddingTop: gap["space-4"],
    paddingBottom: size.dlg,
  },
  sheetEnd: { height: size.dlg },
  close: {
    position: "absolute",
    top: gap["space-2"],
    right: gap["space-2"],
    width: SHEET_FIXED.close,
    height: SHEET_FIXED.close,
    borderRadius: corner["c-r"],
    alignItems: "center",
    justifyContent: "center",
  },
  closePressed: { backgroundColor: ink.press },
})
