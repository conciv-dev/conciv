import {m} from 'motion/react'
import {AnimatedSvg, type IconProps, type IconVariants} from './animated-svg'

const CHEVRON: IconVariants = {
  rest: {x: 0, transition: {duration: 0.2, ease: 'easeOut'}},
  active: {x: [0, 2, 0], transition: {duration: 0.3, ease: 'easeInOut'}},
}

const CURSOR: IconVariants = {
  rest: {opacity: 1, transition: {duration: 0.2, ease: 'easeOut'}},
  active: {opacity: [1, 0, 1, 0, 1], transition: {duration: 0.8, ease: 'easeInOut'}},
}

export default function TerminalIcon(props: IconProps) {
  return (
    <AnimatedSvg {...props}>
      <m.path variants={CHEVRON} d="M5 7l5 5l-5 5" />
      <m.path variants={CURSOR} d="M12 19l7 0" />
    </AnimatedSvg>
  )
}
