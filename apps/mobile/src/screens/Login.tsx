// M-0 데모 로그인 — 역할 단추 셋(판정 표 15 MB-18 · MB-19 · MB-21). 배치는 웹 S-1을 옮김:
// 앱 이름 · 「지원자 개인 데모」 → 돌아온 까닭 · 실패 얼럿 → 제목 · 단추. 비밀번호를 옮겨 적게 하지 않는다
// 인증 실패는 로컬 시뮬레이션으로 넘어가지 않는다
import { useMutation } from "@tanstack/react-query"
import type { ApiClient } from "@vso/api"
import { useRef } from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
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
import { ink, size } from "../theme.ts"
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

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.brand}>
          <Txt variant="title">{messages.appName}</Txt>
          <Txt variant="small" muted testID="demo-notice">
            {messages.demoNotice}
          </Txt>
        </View>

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
          <Txt variant="section" accessibilityRole="header">
            {t.title}
          </Txt>
          <Txt variant="small" muted>
            {t.hint}
          </Txt>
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
              {list.map((a) => (
                <Btn
                  key={a.userId}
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
        </Card>

        <Txt variant="small" muted>
          {messages.sharedNotice}
        </Txt>
      </ScrollView>
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: ink.background },
  body: { padding: size.gut, gap: size.sec },
  brand: { gap: size["c-g"] },
  stack: { gap: size["c-g"] },
})
