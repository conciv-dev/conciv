import {m, useReducedMotion} from 'motion/react'
import {easeInOut} from '@/lib/motion-tokens'

const PLAY = {delay: 0.8, duration: 2.12}
const GLIDE = {...PLAY, times: [0, 0.14, 0.61, 1], ease: easeInOut}

export function GhostCursor() {
  const reduced = useReducedMotion()
  if (reduced === true) return null
  return (
    <m.div
      aria-hidden
      className="pointer-events-none absolute left-1/2 top-1/2 z-30 drop-shadow"
      initial={{opacity: 0, x: -60, y: -50}}
      animate={{opacity: [0, 1, 1, 0], x: [-60, -60, 0, 0], y: [-50, -50, 0, 0], scale: [1, 1, 0.82, 1, 1]}}
      transition={{
        opacity: {...PLAY, times: [0, 0.14, 0.86, 1]},
        x: GLIDE,
        y: GLIDE,
        scale: {...PLAY, times: [0, 0.61, 0.69, 0.76, 1]},
      }}
    >
      <svg width="22" height="22" viewBox="0 0 22 22" fill="white" stroke="#222" strokeWidth="1.3">
        <path d="M3 2l5 15 2.5-6.2L17 8.5z" />
      </svg>
    </m.div>
  )
}
