import {m, type Transition} from 'motion/react'
import {AnimatedSvg, type IconProps, type IconVariants} from './animated-svg'

const SETTLE: Transition = {duration: 0.3, ease: 'easeInOut'}
const CONNECT: Transition = {duration: 0.35, ease: 'easeOut'}

const UPPER: IconVariants = {
  rest: {x: 0, y: 0, transition: SETTLE},
  active: {x: -2, y: 2, transition: CONNECT},
}

const LOWER: IconVariants = {
  rest: {x: 0, y: 0, transition: SETTLE},
  active: {x: 2, y: -2, transition: CONNECT},
}

const LEG: IconVariants = {
  rest: {x: 0, y: 0, opacity: 1, transition: SETTLE},
  active: {x: 2, y: -2, opacity: 0, transition: CONNECT},
}

export default function PlugConnectedIcon(props: IconProps) {
  return (
    <AnimatedSvg {...props}>
      <m.path variants={LOWER} d="M7 12l5 5l-1.5 1.5a3.536 3.536 0 1 1 -5 -5l1.5 -1.5z" />
      <m.path variants={UPPER} d="M17 12l-5 -5l1.5 -1.5a3.536 3.536 0 1 1 5 5l-1.5 1.5z" />
      <m.path variants={LOWER} d="M3 21l2.5 -2.5" />
      <m.path variants={UPPER} d="M18.5 5.5l2.5 -2.5" />
      <m.path variants={LEG} d="M10 11l-2 2" />
      <m.path variants={LEG} d="M13 14l-2 2" />
    </AnimatedSvg>
  )
}
