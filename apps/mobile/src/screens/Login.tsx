// M-0 데모 로그인 — 역할 단추 셋(판정 표 15 MB-18 · MB-19 · MB-21). 꼴은 어드민 · 웹 S-1(kriedombu-ui PlainFrame + FocusPage center)과 같게(D-082):
// 화면 세로 가운데 한 열(최대 폭 focus-max — 태블릿에서 좁게 가운데) — 위 한 줄(앱 · 「지원자 개인 데모」) → notice(돌아온 까닭 · 실패 얼럿) →
// 패널(제목 h1 · 설명 → 역할 단추(첫째 primary · 나머지 outline · 폭 가득) 또는 상태 갈래 → 패널 끝 함께 쓰는 데모 한 줄)
// 비밀번호를 옮겨 적게 하지 않는다 · 인증 실패는 로컬 시뮬레이션으로 넘어가지 않는다
// 웹 내보내기 주소 `?demo=<역할>`(허브 — 업계 대조 H2)이면 목록을 받은 뒤 그 역할 단추를 누른 것과 같은 길로 한 번 들어간다(웹 · 어드민 S-1과 같음)
import { useMutation } from "@tanstack/react-query"
import type { ApiClient } from "@vso/api"
import { useEffect, useRef, useState } from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { takeDemoRole } from "../demo-link.ts"
import { messages } from "../messages.ts"
import type { Account, SessionStore, SignOutReason } from "../session.ts"
import {
  loginView,
  orderAccounts,
  ROLE_COUNT,
  wakingNow,
} from "../model/login.ts"
import { once } from "../model/once.ts"
import { useDemoAccounts } from "../query.ts"
import { FOCUS, ink, size } from "../theme.ts"
import { Btn, Card, Notice, Skeleton, StateBox, Txt } from "../ui/parts.tsx"

const t = messages.login

export function LoginScreen({
  api,
  sessions,
  reason,
}: {
  /** 서버 주소가 없으면 null */
  readonly api: ApiClient | null
  readonly sessions: SessionStore
  readonly reason: SignOutReason | null
}) {
  const accounts = useDemoAccounts(api)
  const login = useMutation({
    mutationFn: async (userId: string) => {
      if (api === null) throw new Error("no server")
      return api.login(userId)
    },
    onSuccess: (r) => {
      const account: Account = {
        userId: r.account.userId,
        role: r.account.role,
        label: r.account.label,
        name: r.account.name,
      }
      sessions.signIn({ token: r.token, generation: r.generation, account })
    },
  })
  const list = orderAccounts(accounts.data?.accounts ?? [])
  const pendingId = login.isPending ? login.variables : undefined
  const view = loginView({
    hasServer: api !== null,
    // 「다시 시도」로 다시 받는 동안(앞 오류 · 받은 목록 없음)도 불러오는 중으로
    isPending:
      accounts.isPending ||
      (accounts.isFetching && accounts.data === undefined),
    isError: accounts.isError,
    count: list.length,
    // 연결 실패 뒤 다시 묻는 중 — 무료 서버가 깨어나는 동안(D-068)
    waking: wakingNow(accounts),
  })
  // 다시 그리기 전 빠른 두 번 누름도 요청 하나(MB-19) — 실패는 login.isError가 보임
  const busy = useRef(false)
  const press = (userId: string) =>
    void once(busy, () => login.mutateAsync(userId)).catch(() => undefined)

  // 주소 역할(처음 그릴 때 한 번 읽고 주소에서 지움) — 목록이 오면 한 번만. 그 역할 계정이 없으면 평소 M-0
  const [demoRole] = useState(takeDemoRole)
  const demoTried = useRef(false)
  useEffect(() => {
    if (demoRole === undefined || view !== "list" || demoTried.current) return
    demoTried.current = true
    const a = list.find((x) => x.role === demoRole)
    if (a !== undefined) press(a.userId)
  })

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.main}>
          <Txt testID="demo-notice">{t.top}</Txt>

          {reason === "expired" && (
            <Notice
              tone="warning"
              text={t.expired}
              live
              testID="signed-out-expired"
            />
          )}
          {reason === "restarted" && (
            <Notice
              tone="warning"
              text={t.restarted}
              live
              testID="signed-out-restarted"
            />
          )}
          {login.isError && (
            <Notice tone="danger" text={t.failed} live testID="login-failed" />
          )}

          <Card>
            <View style={s.panel}>
              <View style={s.head}>
                <Txt variant="title">{t.title}</Txt>
                <Txt variant="small" muted>
                  {t.hint}
                </Txt>
              </View>
              {view === "noServer" ? (
                <StateBox title={t.noServer} testID="no-server" />
              ) : view === "loading" ? (
                <Skeleton rows={ROLE_COUNT} label={t.loading} />
              ) : view === "waking" ? (
                <View style={s.stack} testID="accounts-waking">
                  <Notice tone="info" text={t.waking} live />
                  <Skeleton rows={ROLE_COUNT} label={t.loading} />
                </View>
              ) : view === "error" ? (
                <StateBox
                  title={t.error}
                  live
                  testID="accounts-error"
                  action={
                    <Btn
                      label={t.retry}
                      variant="outline"
                      onPress={() => void accounts.refetch()}
                    />
                  }
                />
              ) : view === "empty" ? (
                <StateBox
                  title={t.empty}
                  text={t.emptyHint}
                  testID="accounts-empty"
                />
              ) : (
                <View style={s.stack}>
                  {list.map((a, i) => (
                    <Btn
                      key={a.userId}
                      variant={i === 0 ? "primary" : "outline"}
                      label={
                        pendingId === a.userId
                          ? t.signingIn(a.label)
                          : t.as(a.label)
                      }
                      busy={pendingId === a.userId}
                      disabled={login.isPending}
                      onPress={() => press(a.userId)}
                      testID={`login-${a.role}`}
                      wide
                    />
                  ))}
                </View>
              )}
              <Txt testID="shared-notice">{t.shared}</Txt>
            </View>
          </Card>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: ink.background },
  // FocusPage 칸 — 화면 높이를 채우고 한 열을 가운데(위아래 sec · 좌우 gut)
  body: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: FOCUS.padV,
    paddingHorizontal: FOCUS.padH,
  },
  // 한 열 — 위 줄 · 얼럿 · 패널 사이 space-4 · 최대 폭 focus-max
  main: { width: "100%", maxWidth: FOCUS.max, gap: FOCUS.gap },
  // 패널 안 — 머리 · 단추 · 끝 줄 사이 k(kui Panel · Stack) · 머리 안 제목 · 설명 사이 k(.kui-focus-head)
  panel: { gap: size.k },
  head: { gap: size.k },
  // 단추 줄 — Stack tight(c-g)
  stack: { gap: size["c-g"] },
})
