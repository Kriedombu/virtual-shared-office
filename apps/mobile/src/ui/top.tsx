// 탭 화면 위 줄 — 제목 · 들어온 계정 · 로그아웃 → 「지원자 개인 데모」 · 함께 쓰는 데모 한 줄(MB-10 · 정할 것 5) → 연결 줄(화면 정리 2-0-1 — 세 화면 같게)
// 연결 줄은 라이브 영역이 아니다(남은 초가 바뀔 때마다 낭독이 쏟아지지 않게 — MB-29). 세대가 바뀜 · 전체 상태 실패만 한 번 읽는 알림
import { useIsFocused } from "@react-navigation/native"
import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { useApp, useLive, useNow, useRestarted } from "../context.tsx"
import { messages } from "../messages.ts"
import { connectionLine } from "../model/connection.ts"
import { ink, size } from "../theme.ts"
import { Btn, Notice, Txt } from "./parts.tsx"
import { ReleaseNotice } from "./release.tsx"
import { TourOpen, TourTarget } from "./tour.tsx"

const t = messages.connection

export function TopBar({ title }: { readonly title: string }) {
  const { session, sessions, live } = useApp()
  const restarted = useRestarted()
  const state = useLive()
  const now = useNow()
  const line = connectionLine(state.snap, now, state.receivedAt)
  return (
    <View style={s.top}>
      <View style={s.head}>
        <View style={s.grow}>
          <Txt variant="title">{title}</Txt>
          <Txt variant="small" muted>
            {messages.login.account(session.account.label)}
          </Txt>
        </View>
        <Btn
          label={messages.login.signOut}
          variant="outline"
          onPress={() => sessions.signOut("user")}
          testID="sign-out"
        />
      </View>
      {/* 함께 쓰는 데모 한 줄 + 데모 안내 둘러보기(D-081 — 웹 머리의 배지 + 「데모 안내」와 같은 자리) */}
      <View style={s.row}>
        <View style={s.grow}>
          <Txt variant="small" muted testID="demo-notice">
            {`${messages.demoNotice} · ${messages.sharedNotice}`}
          </Txt>
        </View>
        <TourOpen />
      </View>
      <TourTarget id="connection">
        <Notice
          tone={line.tone}
          text={
            line.lastSeen === null
              ? line.text
              : `${line.text} · ${t.lastSeen(line.lastSeen)}`
          }
          note={line.note}
          testID={`connection-${line.kind}`}
        />
      </TourTarget>
      {restarted && (
        <Notice
          tone="warning"
          text={t.restarted}
          live
          testID="signed-in-restarted"
          action={
            <Btn
              label={t.ack}
              variant="outline"
              onPress={() => sessions.ackRestarted()}
            />
          }
        />
      )}
      {state.generationChanged && (
        <Notice
          tone="warning"
          text={t.generationChanged}
          live
          testID="generation-changed"
          action={
            <Btn
              label={t.ack}
              variant="outline"
              onPress={() => live.ackGeneration()}
            />
          }
        />
      )}
      {/* 풀리기 전 앱 안 알림(B13 — MB-77) — 세 탭 같은 자리 */}
      <ReleaseNotice />
      {state.stateFailed && (
        <Notice
          tone="danger"
          text={t.stateFailed}
          live
          testID="state-failed"
          action={
            <Btn
              label={t.retry}
              variant="outline"
              onPress={() => live.retry()}
              testID="state-retry"
            />
          }
        />
      )}
    </View>
  )
}

/** 탭 화면 틀 — 위 안전 영역 · 바탕색. 안 보이는 탭은 감춘다(bottom-tabs는 pointerEvents · aria-hidden만 걸어 키보드 초점이 들어감 — MB-57 axe aria-hidden-focus) */
export function TabScreen({ children }: { readonly children: ReactNode }) {
  const focused = useIsFocused()
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={[s.screen, !focused && s.hidden]}
    >
      {children}
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: ink.background },
  hidden: { display: "none" },
  top: {
    paddingHorizontal: size.gut,
    paddingTop: size.k,
    paddingBottom: size["c-g"],
    gap: size["c-g"],
    backgroundColor: ink.surface,
    borderBottomWidth: 1,
    borderBottomColor: ink.border,
  },
  head: { flexDirection: "row", alignItems: "center", gap: size["c-g"] },
  row: { flexDirection: "row", alignItems: "center", gap: size["c-g"] },
  grow: { flex: 1 },
})
