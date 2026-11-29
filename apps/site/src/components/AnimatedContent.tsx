import {m} from 'motion/react'
import type {ReactNode} from 'react'
import {easeOutCubic} from '@/lib/motion-tokens'

type AnimatedContentProps = {
  children: ReactNode
  distance: number
  duration: number
  threshold: number
  delay?: number
  className?: string
}

export default function AnimatedContent({
  children,
  distance,
  duration,
  threshold,
  delay = 0,
  className,
}: AnimatedContentProps) {
  return (
    <m.div
      className={className}
      initial={{opacity: 0}}
      whileInView={{opacity: 1, y: [distance, 0]}}
      viewport={{once: true, amount: 0, margin: `0px 0px -${threshold * 100}% 0px`}}
      transition={{duration, delay, ease: easeOutCubic}}
    >
      {children}
    </m.div>
  )
}
