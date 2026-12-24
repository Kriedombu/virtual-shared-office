// 화면 셋이 함께 쓰는 것 — 실시간 상태 읽기 · notice 자리의 공통 얼럿 · 인증 거절 · 전체 상태 실패 화면(화면 정리 2-0-1 · web Dashboard 상태 갈래 꼴)
// notice 차례: 지원자 개인 데모 · 함께 쓰는 데모(AD-7) → 연결 모드(AD-26 · AD-28) → 다시 맞추는 중(AD-27) → 방금 다시 뜸(AD-4) · 세대 바뀜 · 권한 바뀜 → 화면마다 더하는 것
import {
  ConnectionNotice,
  SharedDemoAlert,
  SignInRequired,
  SyncingNotice,
  useHeldWhileSyncing,
} from "@vso/ui"
import {
  Alert,
  AlertList,
  Button,
  ErrorState,
  OverviewPage,
  Stack,
} from "kriedombu-ui"
import { useSyncExternalStore, type ReactNode } from "react"
import {
  connectionView,
  isDisconnected,
  serverSettled,
  useNow,
} from "../connection.ts"
import type { Live, LiveState } from "../live.ts"
import { messages } from "../messages.ts"
import { navigate, paths } from "../router.ts"
import type { Session, SessionStore } from "../session.ts"
import type { OfficeData, RealtimeSnapshot } from "../types.ts"
import { useDemoHead } from "./demo.ts"

const c = messages.connection
const l = messages.login
const st = messages.status

export type LiveView = {
  readonly state: LiveState
  readonly snap: RealtimeSnapshot
  /** 서버와 끊김(AD-26) */
  readonly offline: boolean
  /** 로컬 시뮬레이션(AD-28) */
  readonly local: boolean
  /** 서버 모드 · 맞춤 끝 · 끊김 아님 — 바꾸는 단추를 열어도 됨 */
  readonly settled: boolean
  /** 맞추는 동안은 맞추기 전 값(반쯤 바뀐 값을 보이지 않음 — AD-27) */
  readonly data: OfficeData | undefined
  readonly now: number
}

export function useLiveView(live: Live): LiveView {
  const state = useSyncExternalStore(live.subscribe, live.getState)
  const snap = state.snap
  const offline = isDisconnected(snap)
  const now = useNow(offline)
  // 붙잡은 값의 출처(연결 모드)가 바뀌면 내지 않는다 — 로컬 시뮬레이션에서 서버로 돌아와 맞추는 동안 로컬 값(세대 「local」 · 로컬 뜬 시각)을
  // 붙잡아 서버 값처럼 보였다(AD-28 「다시 띄우면 로컬 값을 버리고 다시 맞춤」 — 위반 주입 2026-12-19에 07이 찾음). 그때는 서버 값(없으면 불러오는 중) — 공용 훅 U-6
  const local = snap.mode.kind === "local"
  const data: OfficeData | undefined = useHeldWhileSyncing(
    snap.data,
    snap.syncing && !offline,
    snap.mode.kind
  )
  return {
    state,
    snap,
    offline,
    local,
    settled: serverSettled(snap),
    data,
    now,
  }
}

/** 데모 로그인으로 — 연결을 놓고 세션을 지운다 */
export function toLogin(live: Live, sessions: SessionStore): void {
  live.stop()
  sessions.signOut()
  navigate(paths.login, { replace: true })
}

/**
 * 인증 거절(새 토큰도 받지 못함 — AD-30 · AD-58) · 전체 상태 실패(AD-24) 화면. 해당이 없으면 null.
 * 둘 다 로컬로 넘어가지 않는다(플랜 412행)
 */
export function LiveGate({
  live,
  sessions,
  view,
  title,
  description,
}: {
  readonly live: Live
  readonly sessions: SessionStore
  readonly view: LiveView
  readonly title: string
  readonly description: string
}): ReactNode {
  const { state } = view
  if (state.signIn !== undefined)
    return (
      <OverviewPage width="full" header={{ title, isHidden: true }}>
        <SignInRequired
          variant="card"
          title={c.signInTitle}
          description={c.signIn}
          status={state.signIn.status}
          problemCode={state.signIn.code}
          action={
            <Button onPress={() => toLogin(live, sessions)}>{c.toLogin}</Button>
          }
        />
      </OverviewPage>
    )
  if (state.stateFailed)
    return (
      <StateFailedPage
        title={title}
        description={description}
        notice={
          <SharedDemoAlert
            title={messages.sharedDemo.title}
            description={messages.sharedDemo.text}
            shortDescription={messages.sharedDemo.short}
          />
        }
      >
        <ErrorState
          variant="card"
          level={2}
          title={c.stateFailedTitle}
          description={c.stateFailed}
          retryLabel={c.retry}
          onRetry={() => live.retry()}
          live
          data-part="state-failed"
        />
      </StateFailedPage>
    )
  return null
}

/** 전체 상태 실패 화면의 머리 — 배지 · 「데모 안내」도 다른 화면과 같게(D-083) */
function StateFailedPage({
  title,
  description,
  notice,
  children,
}: {
  readonly title: string
  readonly description: string
  readonly notice: ReactNode
  readonly children: ReactNode
}) {
  const demo = useDemoHead()
  return (
    <OverviewPage
      width="full"
      {...demo({ title, description })}
      notice={notice}
    >
      {children}
    </OverviewPage>
  )
}

/**
 * 공통 얼럿 — 화면마다 더하는 얼럿(extra)은 끝에.
 */
export function commonNotices(
  view: LiveView,
  session: Session | undefined,
  extra: readonly ReactNode[] = []
): ReactNode {
  const { state, snap, offline, now } = view
  // 연결 모드 줄이 맨 위 — web과 같이 페이지 머리 바로 아래(얼럿 사이에 홀로 뜨지 않게 · 디자인 확인 2026-12-19)
  const items: ReactNode[] = [
    <ConnectionNotice key="mode" view={connectionView(snap, now)} />,
    <SharedDemoAlert
      key="shared"
      title={messages.sharedDemo.title}
      description={messages.sharedDemo.text}
      shortDescription={messages.sharedDemo.short}
    />,
    <SyncingNotice
      key="sync"
      syncing={snap.syncing && !offline}
      title={c.syncing}
    />,
  ]
  if (session?.restarted)
    items.push(
      <Alert
        key="restarted"
        tone="info"
        title={l.restartedTitle}
        description={l.restarted}
        data-part="restarted"
      />
    )
  if (state.generationChanged)
    items.push(
      <Alert
        key="generation"
        tone="info"
        title={c.generationTitle}
        description={c.generation}
        live="status"
        data-part="generation-changed"
      />
    )
  if (state.permissionChanged)
    items.push(
      <Alert
        key="permission"
        tone="info"
        title={c.permissionTitle}
        description={c.permission}
        live="status"
        data-part="permission-changed"
      />
    )
  return (
    <Stack gap="tight">
      {items}
      {extra}
    </Stack>
  )
}

/** 문구 둘(AD-13 — 플랜 452행 그대로 · 화면 A-1에 늘 · A-2 · A-3 목록 위에도) */
export function ChangesNote() {
  return (
    <Alert tone="info" title={st.noticeTitle} data-part="changes-note">
      <AlertList items={[st.restartReverts, st.sharedApplies]} />
    </Alert>
  )
}
