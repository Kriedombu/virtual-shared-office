// S-1 데모 로그인 단추 화면(admin 몫) — PlainFrame + FocusPage(center)(화면 정리 S-1 · 패키지 예제 focus-page.tsx · web `login/Login.tsx` 꼴)
// 영역: top(앱 이름 · 지원자 개인 데모) → notice(실패 · 거절 얼럿) → 패널(제목 h1 · 설명 · 역할 단추 둘 — 관리자 · 운영자) → 패널 끝 함께 쓰는 데모 한 줄
// 상태(판정 표 10 AD-1-AD-5): 기본 · 로딩(스켈레톤 · 누른 단추 처리 중) · 깨우는 중(Alert info — R-5) · 빈 · 오류(Alert danger + 다시 시도) · 거절(AD-3) · 성공(A-1로)
//   비밀번호 칸 없음 · 로컬로 들어가는 길 없음(플랜 412행)
// 주소 `?demo=<역할>`(App이 읽어 demoRole로 넘김 — 업계 대조 H2)이면 목록을 받은 뒤 그 역할 단추를 누른 것과 같은 길로 한 번 들어간다
//   그 역할 계정이 목록에 없으면 onDemoDone(평소 S-1) · 실패는 단추를 누른 때와 같은 얼럿 · 거절(AD-3) 화면이어도 들어간다(새 세션이 덮음)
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

/** 단추 차례 — 관리자 · 운영자(화면 정리 S-1 — admin은 둘) */
const ORDER = ["admin", "operator"] as const
const isAdminRole = (r: string): r is (typeof ORDER)[number] =>
  (ORDER as readonly string[]).includes(r)

export function Login({
  api,
  sessions,
  rejected,
  demoRole,
  onDemoDone,
}: {
  readonly api: ApiClient
  readonly sessions: SessionStore
  readonly rejected: boolean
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
    // 단추를 두 번 눌러도 로그인 요청은 하나(AD-5 점검 6)
    if (busy.current) return
    busy.current = true
    setPending(userId)
    setFailed(false)
    try {
      const r = await api.login(userId)
      const s = sessions.signIn({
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
      if (s !== undefined) {
        navigate(paths.status, { replace: true })
        onDemoDone?.()
      }
    } catch {
      setFailed(true)
    } finally {
      busy.current = false
      setPending(undefined)
    }
  }

  const list = accounts.data?.accounts
    .filter((a) => isAdminRole(a.role))
    .sort(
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

  const notice = rejected ? (
    <Alert
      tone="danger"
      title={t.rejectedTitle}
      description={t.rejected}
      data-part="login-rejected"
    >
      <AlertActions>
        <Button variant="outline" onPress={() => sessions.signOut()}>
          {t.toLogin}
        </Button>
      </AlertActions>
    </Alert>
  ) : unreachable ? (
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

  return (
    <PlainFrame>
      <FocusPage
        header={{ title: t.title, description: t.description }}
        top={<Prose>{t.top}</Prose>}
        notice={notice}
      >
        <Stack>
          {accounts.isPending ? (
            <SkeletonGroup label={t.loadingLabel} data-part="login-loading">
              <Stack gap="tight">
                {ORDER.map((r) => (
                  <Skeleton key={r} />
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
