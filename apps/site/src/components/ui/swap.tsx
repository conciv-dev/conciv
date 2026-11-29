import type {ReactNode} from 'react'
import {cn} from '@/lib/utils'

const INDICATOR =
  '[grid-area:1/1] inline-flex transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] data-hidden:scale-[0.92] data-hidden:opacity-0 motion-reduce:transition-none'

export function SwapRoot({className, children}: {className?: string; children: ReactNode}) {
  return <span className={cn('inline-grid place-items-center', className)}>{children}</span>
}

export function SwapIndicator({hidden = false, children}: {hidden?: boolean; children: ReactNode}) {
  return (
    <span className={INDICATOR} data-hidden={hidden ? '' : undefined} aria-hidden={hidden || undefined}>
      {children}
    </span>
  )
}
