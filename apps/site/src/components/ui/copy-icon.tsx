import {m} from 'motion/react'
import {AnimatedSvg, type IconProps, type IconVariants} from './animated-svg'

const FRONT: IconVariants = {
  rest: {x: 0, y: 0, transition: {duration: 0.2, ease: 'easeOut'}},
  active: {x: [0, -2, 0], y: [0, -2, 0], transition: {duration: 0.5, ease: 'easeInOut'}},
}

const BACK: IconVariants = {
  rest: {x: 0, y: 0, transition: {duration: 0.2, ease: 'easeOut'}},
  active: {x: [0, 1, 0], y: [0, 1, 0], transition: {duration: 0.5, ease: 'easeInOut'}},
}

export default function CopyIcon(props: IconProps) {
  return (
    <AnimatedSvg {...props}>
      <m.g variants={BACK}>
        <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
      </m.g>
      <m.g variants={FRONT}>
        <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      </m.g>
    </AnimatedSvg>
  )
}
