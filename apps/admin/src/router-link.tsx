// 안쪽 주소 링크 — kriedombu-ui AriaRouter의 `link`(AppLink · CellLink가 안쪽 주소에 쓰는 앱의 링크 컴포넌트 — web `router-link.tsx` 꼴)
// 이것이 없으면 사이드 메뉴 · 표의 행 링크가 맨 <a>라 누를 때마다 페이지를 새로 불러와 실시간 연결을 끊고 다시 맞춘다
// 새 탭 · 수정 키 · 가운데 단추 · 이미 막힌 클릭은 브라우저 그대로 둔다. AppLink가 넘기는 `prefetch` · `scroll`은 받아서 버린다(React 경고)
import type { AnchorHTMLAttributes, MouseEvent, Ref } from "react"
import { navigate } from "./router.ts"

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & {
  readonly href: string
  readonly replace?: boolean
  readonly prefetch?: boolean
  readonly scroll?: boolean
  readonly ref?: Ref<HTMLAnchorElement>
}

const APP_LINK_ONLY: ReadonlySet<string> = new Set(["prefetch", "scroll"])
const domOnly = <T extends object>(p: T) =>
  Object.fromEntries(
    Object.entries(p).filter(([k]) => !APP_LINK_ONLY.has(k))
  ) as Omit<T, "prefetch" | "scroll">

export function RouterLink({ href, replace, onClick, ref, ...props }: Props) {
  const rest = domOnly(props)
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      (rest.target !== undefined && rest.target !== "_self")
    )
      return
    e.preventDefault()
    navigate(href, { replace })
  }
  return <a {...rest} ref={ref} href={href} onClick={go} />
}
