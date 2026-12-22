// 데모 안내 줄 아래 「예시 보기」 → 짧은 GIF 대화상자(D-071 · 견본 아티팩트 「데모 안내 예시 GIF 견본」을 옮김)
// - kriedombu-ui FormDialog(안내형) 안에 Photo(16:9 · contain) — 폭은 패키지 폼 폭 그대로(앱 CSS로 넓히지 않음)
// - 멈춤 · 재생 단추 하나(WCAG 2.2.2 — 5초 넘게 저절로 움직이는 것은 멈출 수 있게). 멈추면 GIF 대신 마지막 장면 그림
// - 운영체제의 「움직임 줄이기」가 켜져 있으면 멈춘 채로 연다(useReducedMotion)
import {
  Button,
  FormDialog,
  Photo,
  Prose,
  Stack,
  useReducedMotion,
} from "kriedombu-ui"
import { useState } from "react"
import { messages } from "../messages.ts"
import type { Example } from "./guide.ts"

const t = messages.shell.guide.example

export type ExampleText = {
  readonly title: string
  readonly text: string
  readonly alt: string
  readonly posterAlt: string
}

export function ExampleDialog({
  example,
  text,
  onClose,
}: {
  readonly example: Example
  readonly text: ExampleText
  readonly onClose: () => void
}) {
  const reduced = useReducedMotion()
  // 연 때의 설정으로 시작 — 그 뒤는 사람이 누른 대로
  const [playing, setPlaying] = useState(!reduced)
  return (
    <FormDialog
      kind="info"
      isOpen
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title={text.title}
      data-part="guide-example"
      data-playing={playing ? "true" : "false"}
      footer={
        <Button
          variant="outline"
          onPress={() => setPlaying((p) => !p)}
          data-part="guide-example-toggle"
        >
          {playing ? t.pause : t.play}
        </Button>
      }
    >
      <Stack gap="tight">
        <Prose>
          <p>{text.text}</p>
        </Prose>
        <Photo
          src={playing ? example.gif : example.poster}
          alt={playing ? text.alt : text.posterAlt}
          ratio="16:9"
          fit="contain"
          loading="eager"
          data-part="guide-example-media"
        />
      </Stack>
    </FormDialog>
  )
}
