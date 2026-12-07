import type {ReactNode} from 'react'
import {cn} from 'cn'

const CARD_WIDTH = 'w-[100cqw]'

const WIDE_STAGE_HEIGHT = '@2xl:h-[min(38rem,calc(100dvh-var(--fd-docs-row-3,0px)-(--spacing(12))))]'

export function PlaygroundCard({children}: {children: ReactNode}) {
  return <div className={cn('not-prose my-8', CARD_WIDTH)}>{children}</div>
}

export function PlaygroundStage({children}: {children: ReactNode}) {
  return (
    <div className="@container">
      <div className={cn('relative', WIDE_STAGE_HEIGHT)}>{children}</div>
    </div>
  )
}
