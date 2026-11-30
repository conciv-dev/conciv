import {m} from 'motion/react'
import {AnimatedSvg, type IconProps, type IconVariants} from './animated-svg'

const DRIFT: IconVariants = {
  rest: {x: 0, y: 0, transition: {duration: 0.3}},
  active: {
    x: [0, 3, 0, -3, 0],
    y: [0, -3, 0, 3, 0],
    transition: {duration: 1.2, ease: 'easeInOut', repeat: Infinity},
  },
}

export default function MousePointer2Icon(props: IconProps) {
  return (
    <AnimatedSvg {...props}>
      <m.path
        variants={DRIFT}
        style={{transformOrigin: 'center'}}
        d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z"
      />
    </AnimatedSvg>
  )
}
