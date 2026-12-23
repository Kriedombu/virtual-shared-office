// 판정 표 06 U-4 · U-5 · U-7 · U-8 · U-9 — kriedombu-ui 부품 조합(화면 정리 4절 「된다」)
// 글은 모두 앱이 넘긴다(U-14). 여기서 정하는 것은 어느 부품 · 어느 tone으로 그리는가뿐
import {
  Alert,
  Banner,
  BusyMark,
  ErrorState,
  Prose,
  Stack,
  StatusBadge,
  StatusLine,
} from "kriedombu-ui"
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"
import type { Tone } from "./tone.ts"

// ── U-4 연결 모드 표시 ─────────────────────────────────────────

/**
 * 연결 모드 — 서버 연결 · 로컬 시뮬레이션 · 끊김(다시 붙기를 기다림). 인증 · 권한 거절은 모드가 아니다(SignInRequired · ActionDenied)
 * 앱이 realtime 스냅숏(mode · phase · connection.nextRetryAt)에서 만든다
 */
export type ConnectionView =
  | { readonly kind: "server"; readonly title: string }
  | {
      readonly kind: "local"
      readonly title: string
      /** 로컬 시뮬레이션이 된 까닭 */
      readonly reason: string
      /** 「다른 화면과 맞춰지지 않습니다」 */
      readonly note: string
    }
  | {
      readonly kind: "offline"
      readonly title: string
      readonly reason: string
      /** 다음 다시 붙기까지 남은 시간(ms) — 초로 올림해 retryText에 넘긴다 */
      readonly retryInMs: number
      /** 남은 초 → 글(「8초 뒤 다시 연결합니다」) */
      readonly retryText: (seconds: number) => string
    }

/** 남은 ms → 화면에 보일 초(올림 · 0 아래 없음) */
export function retrySeconds(ms: number): number {
  return Math.max(0, Math.ceil(ms / 1000))
}

/**
 * 모드와 까닭을 늘 보인다. 서버 연결은 한 줄(StatusLine), 로컬 · 끊김은 경고 얼럿(아이콘 + 제목 + 까닭).
 * 얼럿은 라이브 영역이 아니다 — 끊김의 남은 초가 1초마다 바뀌어도 낭독이 쏟아지지 않게
 */
export function ConnectionNotice({ view }: { readonly view: ConnectionView }) {
  if (view.kind === "server")
    return (
      <StatusLine tone="neutral" data-part="connection" data-mode="server">
        {view.title}
      </StatusLine>
    )
  const second =
    view.kind === "local"
      ? view.note
      : view.retryText(retrySeconds(view.retryInMs))
  return (
    <Alert
      tone="warning"
      title={view.title}
      description={
        <>
          {view.reason} {second}
        </>
      }
      data-part="connection"
      data-mode={view.kind}
    />
  )
}

// ── U-5 명령 진행 표시 ─────────────────────────────────────────

export type CommandProgressProps = {
  /** 명령 진행 글 — 명령 상태 일곱마다 다른 글(앱). 없으면 빈 줄을 비워 둔다 */
  readonly text?: string
  /** 명령 상태의 tone(앱의 toneMap) */
  readonly tone?: Tone
  /** 끝나지 않은 명령(보냄 · 접수됨 · 응답 성공) — 도는 표시 */
  readonly busy?: boolean
}

/**
 * 기기 표시와 다른 자리에 두는 명령 진행 한 줄. 늘 같은 줄(StatusLine)이라 결과가 같은 자리에 남고,
 * 글이 바뀔 때만 읽힌다(role="status" — 바뀌는 때는 상태가 바뀔 때뿐)
 */
export function CommandProgress({ text, tone, busy }: CommandProgressProps) {
  return (
    <StatusLine data-part="command-progress" data-busy={busy ? "" : undefined}>
      {busy && <BusyMark />}
      {busy && text !== undefined && " "}
      {text !== undefined && (
        <StatusBadge tone={tone} data-part="command-state">
          {text}
        </StatusBadge>
      )}
    </StatusLine>
  )
}

// ── U-7 인증 · 권한 오류 ───────────────────────────────────────

export type SignInRequiredProps = {
  readonly title: string
  readonly description: string
  /** 데모 로그인으로 가는 길(앱의 버튼 · 링크) */
  readonly action: ReactNode
  /** api 오류 꼴(A-7)의 problem code 그대로 — 제목 위 작은 글 */
  readonly problemCode?: string
  /** HTTP 상태(401) 또는 MQTT CONNACK 이유 코드 그대로 */
  readonly status?: number
  /** page 화면 가운데 · block 패널 안 · card 본문 바탕 위에 놓인 상자(선 · 바탕 — kriedombu-ui v0.12.0 ErrorState card · 장부 K-5) */
  readonly variant?: "page" | "block" | "card"
}

/** 인증 거절(401 · CONNACK 인증 코드 — D-019) — 화면 오류 + 데모 로그인으로 가는 길. 로컬 시뮬레이션으로 보이지 않는다 */
export function SignInRequired({
  title,
  description,
  action,
  problemCode,
  status,
  variant = "page",
}: SignInRequiredProps) {
  return (
    <ErrorState
      variant={variant}
      title={title}
      description={description}
      overline={problemCode}
      actions={action}
      data-part="sign-in-required"
      data-status={status}
      data-problem-code={problemCode}
    />
  )
}

export type ActionDeniedProps = {
  readonly title: string
  readonly description?: string
  readonly problemCode?: string
  readonly status?: number
  /** 누른 뒤 생긴 거절이면 alert(기본) · 처음부터 그려지면 없음 */
  readonly live?: "alert" | "status" | "none"
}

/** 권한 거절(403 · 토픽 거절) — 그 동작만 막혔다는 얼럿. 다른 제어 · 모드는 그대로 */
export function ActionDenied({
  title,
  description,
  problemCode,
  status,
  live = "alert",
}: ActionDeniedProps) {
  return (
    <Alert
      tone="danger"
      title={title}
      description={description}
      live={live === "none" ? undefined : live}
      data-part="action-denied"
      data-status={status}
      data-problem-code={problemCode}
    />
  )
}

// ── U-8 재실 ─────────────────────────────────────────────────

/**
 * 재실 보기 — 아는 값(있음 · 없음)과 「알 수 없음」을 형으로 가른다. 알 수 없음에는 수가 없고 마지막 정상 보고 글이 반드시 있다
 * 앱이 core OccupancyView · api Occupancy.lastOkAt에서 만든다
 */
export type OccupancyShow =
  | { readonly known: true; readonly tone: Tone; readonly text: string }
  | {
      readonly known: false
      /** 「알 수 없음」 */
      readonly text: string
      /** 「마지막 정상 보고 오후 2:01:40」(한국 시간 — 앱이 글로 만듦) · 보고가 없었으면 그 뜻의 글 */
      readonly lastOk: string
    }

export function OccupancyStatus({ show }: { readonly show: OccupancyShow }) {
  if (show.known)
    return (
      <StatusBadge tone={show.tone} data-part="occupancy" data-known="">
        {show.text}
      </StatusBadge>
    )
  // 알 수 없음은 tone을 앱이 고르지 않는다 — 「없음」과 같은 초록 · 빨강으로 보이지 않게 neutral 고정 + 시각 글
  return (
    <span data-part="occupancy" data-known="false">
      <StatusBadge tone="neutral" data-part="occupancy-state">
        {show.text}
      </StatusBadge>{" "}
      <span>{show.lastOk}</span>
    </span>
  )
}

// ── U-9 「함께 쓰는 데모」 안내 ────────────────────────────────

/** kiosk 띠의 글 — 이름 · 넓은 글 · 좁은 폭의 짧은 글 */
export type SharedDemoText = {
  /** 안내 띠의 이름(이름 붙은 region — kriedombu-ui v0.12.0 Banner) */
  readonly label: string
  /** 넓은 글 — 함께 쓰는 한 공간 · 매일 04:00(Asia/Seoul) 처음 상태로 · 관리자의 처음 상태로 단추 */
  readonly text: string
  /** 좁은 폭(부모 640 이하)의 짧은 글 — 반드시 준다 */
  readonly shortText: string
}

/** kiosk Drawer 본문의 글 — 함께 쓰는 공간 글 · 되돌리는 법(앱이 넘김 — U-14) */
export type SharedDemoPanelText = {
  /** 함께 쓰는 한 공간이라는 것 — Drawer 안은 줄을 바꿔 다 보이므로 넓은 글 하나(짧은 글은 한 줄 띠의 것 — SharedDemoText) */
  readonly text: string
  /** 되돌리는 법 한 줄 — 매일 04:00(Asia/Seoul) 처음 상태로 · 관리자의 처음 상태로 단추 */
  readonly reset: string
}

/**
 * kiosk — 「데모 안내」 단추가 여는 kriedombu-ui `Drawer`의 본문(D-037 — 본문 맨 위 카드를 없앰 · web은 D-077부터 둘러보기라 쓰지 않음).
 * 차례: 함께 쓰는 공간 글 → 시나리오 안내 자리(children — 앱이 그림) → 되돌리는 법.
 * Drawer · 머리 배지 · 단추 · 열림 저장은 앱이 정한다 — 이 부품은 본문만
 */
export function SharedDemoPanel({
  t,
  children,
}: {
  readonly t: SharedDemoPanelText
  /** 시나리오 안내(키오스크 데모 안내) */
  readonly children?: ReactNode
}) {
  return (
    <Stack data-part="shared-demo">
      <Prose>
        <p data-part="shared-demo-text">{t.text}</p>
      </Prose>
      {children}
      <Prose>
        <p data-part="shared-demo-reset">{t.reset}</p>
      </Prose>
    </Stack>
  )
}

/** kiosk — 띠 한 줄(Banner strip) */
export function SharedDemoStrip({ t }: { readonly t: SharedDemoText }) {
  return (
    <Banner
      variant="strip"
      aria-label={t.label}
      text={t.text}
      shortText={t.shortText}
      data-part="shared-demo"
    />
  )
}

/**
 * 좁은 폭의 경계 — kiosk 띠(kriedombu-ui Banner strip)의 「부모 640 이하」와 같은 값(그 부품은 컨테이너 질의 `max-width: 640px`).
 * 폭을 재어 글을 고르는 데만 쓴다 — 모양(크기)에 쓰지 않는다
 */
const SHARED_DEMO_NARROW_MAX = 640

/**
 * 상자의 폭이 「함께 쓰는 데모」 좁은 폭(640 이하 — kiosk 띠와 같은 기준)인가 — 그려지기 전(layout effect)에 한 번 읽고 ResizeObserver로 따라간다.
 * 앱 CSS · 미디어 질의로 부품을 덮지 않고 글만 고르려고 쓴다(판정 표 10 AD-7 「좁은 폭은 짧은 글」).
 * 앱이 페이지 뿌리(예: ListDetailPage `ref`)를 잴 때는 그 페이지를 그리는 컴포넌트에서 부른다 — 자식의 layout effect는 조상의 ref가 붙기 전에 돈다
 */
export function useSharedDemoNarrow(
  ref: RefObject<HTMLElement | null>
): boolean {
  const [narrow, setNarrow] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (el === null) return
    const apply = (width: number) => setNarrow(width <= SHARED_DEMO_NARROW_MAX)
    apply(el.offsetWidth)
    if (typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver((entries) => {
      const last = entries.at(-1)
      if (last !== undefined) apply(last.contentRect.width)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return narrow
}

/**
 * admin — AdminFrame에 밴드가 없어 페이지 notice 자리의 안내 얼럿.
 * 좁은 폭(부모 640 이하 — kiosk 띠와 같은 기준)에서는 짧은 설명만 그린다(판정 표 10 AD-7).
 * 페이지 notice 자리가 없는 템플릿(ListDetailPage)에서 목록 열 안에 둘 때는 앱이 페이지 폭으로 잰 값을 `narrow`로 넘긴다
 */
export function SharedDemoAlert({
  title,
  description,
  shortDescription,
  narrow: given,
}: {
  readonly title: string
  /** 넓은 설명 — 함께 쓰는 한 공간 · 매일 04:00(Asia/Seoul) 처음 상태로 · 관리자의 처음 상태로 단추 */
  readonly description: string
  /** 좁은 폭(부모 640 이하)의 짧은 설명 — 반드시 준다 */
  readonly shortDescription: string
  /** 앱이 잰 페이지 폭의 좁음(useSharedDemoNarrow) — 없으면 이 얼럿을 감싼 상자(부모 폭)를 잰다 */
  readonly narrow?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const own = useSharedDemoNarrow(box)
  const narrow = given ?? own
  return (
    <div
      ref={box}
      data-part="shared-demo-box"
      data-narrow={narrow ? "" : undefined}
    >
      <Alert
        tone="info"
        title={title}
        description={narrow ? shortDescription : description}
        data-part="shared-demo"
      />
    </div>
  )
}
