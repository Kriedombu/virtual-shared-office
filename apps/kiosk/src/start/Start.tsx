// 화면 K-1 키오스크 시작 · 단말 등록(판정 표 11 KI-10 · KI-11 · KI-14 · KI-17 · KI-18 · KI-25 · KI-28 · KI-33 · KI-36 · 화면 정리 K-1 · 시안 D3)
// PlainFrame + FocusPage(가운데 패널) — 제목 「키오스크 시작」 + 설명 한 줄(협업 요청 C-10 권고안) · 체험 단말 단추 둘(C-11) · 등록 코드 칸 + 「등록」
// 패널 아래 안내 글 둘 — FocusPage bottom(패널 밖 아래 · v0.13.0 · 장부 K-14 · KI-30 · KI-33)
// 거절 · 실패는 패널 밖 위 얼럿(notice) — 갱신 자격이 지워진 뒤라 다시 등록해야 한다 · 체험 시작이 무료 서버를 깨우는 동안은 같은 자리에 「서버를 깨우는 중」(R-5)
import {
  Alert,
  Button,
  Divider,
  Field,
  FocusPage,
  FormFrame,
  PlainFrame,
  Prose,
  Stack,
  StatusLine,
} from "kriedombu-ui"
import { useState, type FormEvent } from "react"
import { useTerminalState } from "../stores.ts"
import { messages } from "../messages.ts"
import {
  storesInDesktop,
  type Rejection,
  type TerminalStore,
} from "../terminal.ts"

const t = messages.start

type Notice = {
  readonly tone: "warning" | "danger"
  readonly title: string
  readonly description?: string
}

function rejectionNotice(r: Rejection): Notice {
  switch (r) {
    case "notRegistered":
      return { tone: "danger", title: t.notRegistered }
    case "revoked":
      return { tone: "danger", title: t.notRegistered, description: t.revoked }
    case "seedReset":
      return {
        tone: "warning",
        title: t.notRegistered,
        description: t.seedReset,
      }
    case "badCode":
      return { tone: "danger", title: t.badCode }
    case "unreachable":
      return {
        tone: "warning",
        title: t.unreachableTitle,
        description: t.unreachable,
      }
    case "failed":
      return { tone: "danger", title: t.failedTitle }
  }
}

export function Start({ terminals }: { readonly terminals: TerminalStore }) {
  const state = useTerminalState(terminals)
  const [code, setCode] = useState("")
  const [missing, setMissing] = useState(false)
  const busy = state.kind === "none" ? state.busy : undefined
  const rejection = state.kind === "none" ? state.rejection : undefined
  // 체험 시작이 무료 서버가 깨어나기를 기다려 다시 묻는 중(R-5 · D-123)
  const waking = state.kind === "none" && state.waking === true
  const notice =
    rejection === undefined ? undefined : rejectionNotice(rejection)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const v = code.trim()
    if (v === "") {
      setMissing(true)
      return
    }
    setMissing(false)
    void terminals.register(v)
  }

  return (
    <PlainFrame data-part="start">
      <FocusPage
        top={<StatusLine data-part="lead">{messages.demoNotice}</StatusLine>}
        bottom={
          <Prose data-part="start-notes">
            <p>{storesInDesktop() ? t.desktopNote : t.tabNote}</p>
            <p>{t.trialNote}</p>
          </Prose>
        }
        header={{ title: t.title, description: t.description }}
        notice={
          notice !== undefined ? (
            <Alert
              tone={notice.tone}
              title={notice.title}
              description={notice.description}
              live="alert"
              data-part="start-rejection"
              data-rejection={rejection}
            />
          ) : waking ? (
            <Alert
              tone="info"
              title={t.wakingTitle}
              description={t.waking}
              live="status"
              data-part="start-waking"
            />
          ) : undefined
        }
      >
        <Stack gap="card">
          {busy === "restore" && (
            <StatusLine data-part="restoring">{t.pending}</StatusLine>
          )}
          <div role="group" aria-label={t.trialGroup} data-part="trial-group">
            <Stack gap="item">
              <Button
                variant="primary"
                fullWidth
                isPending={busy === "door"}
                pendingLabel={t.pending}
                showPendingLabel
                isDisabled={busy !== undefined && busy !== "door"}
                onPress={() => void terminals.startTrial("door")}
                data-part="trial-door"
              >
                {t.trialDoor}
              </Button>
              <Button
                variant="outline"
                fullWidth
                isPending={busy === "floor"}
                pendingLabel={t.pending}
                showPendingLabel
                isDisabled={busy !== undefined && busy !== "floor"}
                onPress={() => void terminals.startTrial("floor")}
                data-part="trial-floor"
              >
                {t.trialFloor}
              </Button>
            </Stack>
          </div>
          <Divider data-part="start-divider" />
          <FormFrame
            onSubmit={submit}
            autoComplete="off"
            data-part="register-form"
            actions={
              <Button
                type="submit"
                variant="outline"
                isPending={busy === "code"}
                pendingLabel={t.pending}
                showPendingLabel
                isDisabled={busy !== undefined && busy !== "code"}
                data-part="register-submit"
              >
                {t.register}
              </Button>
            }
          >
            <Field
              label={t.codeLabel}
              value={code}
              onChange={(v) => {
                setCode(v)
                if (missing) setMissing(false)
              }}
              description={t.codeHelp}
              errorMessage={missing ? t.codeRequired : undefined}
              autoComplete="off"
              isPending={busy === "code"}
              data-part="register-code"
            />
          </FormFrame>
        </Stack>
      </FocusPage>
    </PlainFrame>
  )
}
