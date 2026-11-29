import {domMax, LazyMotion, MotionConfig} from 'motion/react'
import type {ReactNode} from 'react'

export function SiteMotion({children}: {children: ReactNode}) {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  )
}
