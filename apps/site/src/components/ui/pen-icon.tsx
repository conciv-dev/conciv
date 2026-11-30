import {m} from 'motion/react'
import {AnimatedSvg, type IconProps, type IconVariants} from './animated-svg'

const WRITE: IconVariants = {
  rest: {x: 0, y: 0, rotate: 0, transition: {duration: 0.2, ease: 'easeInOut'}},
  active: {
    x: [0, 1, -1, 1, -1, 0, 0, 0],
    y: [0, -2, -4, -6, -8, -10, -10, 0],
    rotate: [0, -6, -4, -6, -4, 0, 0, 0],
    transition: {duration: 1.55, times: [0, 0.1, 0.21, 0.31, 0.41, 0.52, 0.84, 1], ease: 'easeInOut'},
  },
}

const SLASH: IconVariants = {
  rest: {pathLength: 0, opacity: 0, transition: {duration: 0.2}},
  active: {
    pathLength: [0, 0, 1, 0],
    opacity: [0, 0, 1, 0],
    transition: {duration: 1.3, times: [0, 0.62, 0.85, 1], ease: 'easeInOut'},
  },
}

export default function PenIcon(props: IconProps) {
  return (
    <AnimatedSvg
      {...props}
      viewBox="0 0 32 32"
      strokeWidth={(2 * 32) / 24}
      strokeLinecap="square"
      strokeLinejoin="miter"
      strokeMiterlimit="10"
    >
      <m.g variants={WRITE} style={{transformOrigin: '50% 50%', transformBox: 'fill-box'}}>
        <m.path variants={SLASH} d="M20 6 L26 12" />
        <path d="m10.5,27.5l-8,2 2-8L22.257,3.743c1.657-1.657,4.343-1.657,6,0s1.657,4.343,0,6L10.5,27.5Z" />
      </m.g>
    </AnimatedSvg>
  )
}
