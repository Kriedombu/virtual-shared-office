// 패널 오류 경계(W1-33) — 패널 하나가 그리다 던져도 그 패널 안만 ErrorState(다시 시도)로 바꾸고 나머지 패널은 그대로 갱신된다
// 패널 안이면 block(패널 바탕을 따름) · 본문 바탕 위(패널 밖에 감싼 자리)면 card(선 · 바탕 — kriedombu-ui v0.12.0 · 장부 K-5)
// 출처: kriedombu-ui 예제 panel-boundary.tsx(Next catchError) — Vite 앱이라 React 오류 경계(클래스)로 같은 일을 한다(getting-started 6절 「One panel fails」)
import { ErrorState } from "kriedombu-ui"
import { Component, type ReactNode } from "react"
import { messages } from "../messages.ts"

type Props = {
  readonly children: ReactNode
  /** 패널 제목이 h2라 오류 제목은 h3 */
  readonly level?: 2 | 3 | 4
  /** 경계가 패널 밖(본문 바탕 위)이면 card */
  readonly variant?: "block" | "card"
}

type State = { readonly failed: boolean }

export class PanelBoundary extends Component<Props, State> {
  override state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  override componentDidCatch(error: unknown): void {
    // 기록 위치 — 오류 값은 화면에 보이지 않는다(getting-started 6절 「Error logging」)
    console.warn("panel", error)
  }

  override render(): ReactNode {
    if (this.state.failed)
      return (
        <ErrorState
          variant={this.props.variant ?? "block"}
          level={this.props.level ?? 3}
          title={messages.dashboard.panelFailed}
          onRetry={() => this.setState({ failed: false })}
          data-part="panel-error"
        />
      )
    return this.props.children
  }
}
