// S-1 데모 로그인 단추 화면 — PlainFrame + FocusPage(center)(화면 정리 S-1 · 패키지 예제 focus-page.tsx)
// 영역: top(앱 이름 · 지원자 개인 데모) → notice(실패 얼럿) → 패널(제목 h1 · 설명 · 역할 단추) → 패널 끝 함께 쓰는 데모 한 줄
//   FocusPage에는 패널 아래 슬롯이 없어 그 한 줄을 패널 안 맨 끝에 둔다
// 상태(판정 표 07 W1-1-W1-10): 기본 · 로딩(스켈레톤 · 누른 단추 처리 중) · 깨우는 중(Alert info — 목록 요청이 연결 안 됨 · 시간 초과면 약 1분까지 저절로 다시 · R-5) · 빈 · 오류(Alert danger + 다시 시도) · 성공(W-1로)
//   역할 단추마다 처음부터(비밀번호 칸 없음 — 데모 계정은 /api/demo-accounts가 내줌) · 로컬로 들어가는 길 없음(플랜 412행)
// 주소 `?demo=<역할>`(App이 읽어 demoRole로 넘김 — 업계 대조 H2)이면 목록을 받은 뒤 그 역할 단추를 누른 것과 같은 길로 한 번 들어간다
//   그 역할 계정이 목록에 없으면 onDemoDone(평소 S-1) · 실패는 단추를 누른 때와 같은 얼럿
import { wakingNow, type ApiClient } from "@vso/api"
import { useDemoAccounts } from "@vso/api/hooks"
import {
  Alert,
  AlertActions,
  Button,
  EmptyState,
  FocusPage,
  PlainFrame,
  Prose,
  Skeleton,
  SkeletonGroup,
  Stack,
} from "kriedombu-ui"
import { useEffect, useRef, useState } from "react"
import { messages } from "../messages.ts"
import { navigate, paths } from "../router.ts"
import type { SessionStore } from "../session.ts"

const t = messages.login

/** 단추 차례 — 관리자 · 운영자 · 일반 사용자. 채운 단추(포인트 색)는 모든 기능을 가진 관리자(사용자 2026-12-25 「모든 기능을 가진 사용자에 포인트컬러」 · D-095 — 화면 정리 S-1의 차례를 바꿈) */
const ORDER = ["admin", "operator", "user"] as const

export function Login({
  api,
  sessions,
  demoRole,
  onDemoDone,
}: {
  readonly api: ApiClient
  readonly sessions: SessionStore
  /** 주소로 받은 역할 — 있으면 목록을 받은 뒤 바로 그 역할로 */
  readonly demoRole?: (typeof ORDER)[number] | undefined
  /** 주소 역할을 다 씀(들어감 · 그 역할 계정이 없음) */
  readonly onDemoDone?: () => void
}) {
  const accounts = useDemoAccounts(api)
  const [pending, setPending] = useState<string | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const busy = useRef(false)

  const enter = async (userId: string) => {
    // 단추를 두 번 눌러도 로그인 요청은 하나(점검 6 — W1-9)
    if (busy.current) return
    busy.current = true
    setPending(userId)
    setFailed(false)
    try {
      const r = await api.login(userId)
      sessions.signIn({
        token: r.token,
        expiresAt: r.expiresAt,
        generation: r.generation,
        account: {
          userId: r.account.userId,
          role: r.account.role,
          label: r.account.label,
          name: r.account.name,
          zoneIds: r.account.zoneIds,
        },
      })
      navigate(paths.dashboard, { replace: true })
      onDemoDone?.()
    } catch {
      setFailed(true)
    } finally {
      busy.current = false
      setPending(undefined)
    }
  }

  const list = accounts.data?.accounts.sort(
    (a, b) =>
      ORDER.indexOf(a.role as (typeof ORDER)[number]) -
      ORDER.indexOf(b.role as (typeof ORDER)[number])
  )
  const unreachable = failed || accounts.isError
  // 무료 서버가 깨어나는 동안 저절로 다시 묻는 중(R-5 · D-123) — 스켈레톤은 그대로 · 위에 안내 한 줄
  const waking = !unreachable && wakingNow(accounts)

  // 주소 역할 — 목록이 오면 한 번만(StrictMode 두 번 effect · 다시 그림에도 요청 하나)
  const demoTried = useRef(false)
  useEffect(() => {
    if (demoRole === undefined || list === undefined || demoTried.current)
      return
    demoTried.current = true
    const a = list.find((x) => x.role === demoRole)
    if (a === undefined) onDemoDone?.()
    else void enter(a.userId)
  })

  return (
    <PlainFrame>
      <FocusPage
        header={{ title: t.title, description: t.description }}
        top={<Prose>{t.top}</Prose>}
        notice={
          unreachable ? (
            <Alert
              tone="danger"
              title={t.unreachableTitle}
              description={t.unreachable}
              live="alert"
              data-part="login-unreachable"
            >
              <AlertActions>
                <Button
                  variant="outline"
                  onPress={() => {
                    setFailed(false)
                    void accounts.refetch()
                  }}
                >
                  {t.retry}
                </Button>
              </AlertActions>
            </Alert>
          ) : waking ? (
            <Alert
              tone="info"
              title={t.wakingTitle}
              description={t.waking}
              live="status"
              data-part="login-waking"
            />
          ) : undefined
        }
      >
        <Stack>
          {accounts.isPending ? (
            <SkeletonGroup label={t.loadingLabel} data-part="login-loading">
              {/* 역할 단추 자리 — 단추 높이(컨트롤 높이 토큰)의 상자(Skeleton height — v0.13.0 · 장부 K-16 · 앞은 줄 꼴로 우회) */}
              <Stack gap="tight">
                {ORDER.map((r) => (
                  <Skeleton key={r} shape="box" height="var(--kui-c-h)" />
                ))}
              </Stack>
            </SkeletonGroup>
          ) : list === undefined ? null : list.length === 0 ? (
            <EmptyState
              variant="line"
              title={t.empty}
              data-part="login-empty"
            />
          ) : (
            <Stack
              gap="tight"
              aria-label={t.accountsLabel}
              data-part="login-accounts"
            >
              {list.map((a) => (
                <Button
                  key={a.userId}
                  fullWidth
                  variant={a.role === "admin" ? "primary" : "outline"}
                  isPending={pending === a.userId}
                  isDisabled={pending !== undefined && pending !== a.userId}
                  pendingLabel={t.pending}
                  showPendingLabel
                  onPress={() => void enter(a.userId)}
                  data-user={a.userId}
                >
                  {t.enterAs(a.label)}
                </Button>
              ))}
            </Stack>
          )}
          <Prose data-part="shared-demo-line">
            <p>{t.shared}</p>
          </Prose>
        </Stack>
      </FocusPage>
    </PlainFrame>
  )
}
