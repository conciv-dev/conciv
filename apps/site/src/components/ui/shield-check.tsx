import {m} from 'motion/react'
import {AnimatedSvg, type IconProps, type IconVariants} from './animated-svg'

const SHIELD: IconVariants = {
  rest: {scale: 1, transition: {duration: 0.2}},
  active: {scale: [1, 1.05, 1], transition: {duration: 0.35, ease: 'easeOut'}},
}

const CHECK: IconVariants = {
  rest: {pathLength: 1, opacity: 1, transition: {duration: 0.2}},
  active: {pathLength: [0, 1], opacity: [0, 1], transition: {duration: 0.3, ease: 'easeInOut'}},
}

export default function ShieldCheck(props: IconProps) {
  return (
    <AnimatedSvg {...props}>
      <m.path
        variants={SHIELD}
        style={{transformOrigin: '50% 50%'}}
        d="M11.46 20.846a12 12 0 0 1 -7.96 -14.846a12 12 0 0 0 8.5 -3a12 12 0 0 0 8.5 3a12 12 0 0 1 -.09 7.06"
      />
      <m.path variants={CHECK} d="M15 19l2 2l4 -4" />
    </AnimatedSvg>
  )
}
