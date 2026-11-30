import {m} from 'motion/react'
import {AnimatedSvg, type IconProps, type IconVariants} from './animated-svg'

const BUBBLE: IconVariants = {
  rest: {pathLength: 1, opacity: 1, scale: 1, transition: {duration: 0.2}},
  active: {
    pathLength: [0, 1],
    opacity: [0, 1],
    scale: [1, 1, 1.05, 1],
    transition: {
      pathLength: {duration: 0.6, ease: 'easeInOut'},
      opacity: {duration: 0.6, ease: 'easeInOut'},
      scale: {duration: 0.9, times: [0, 0.67, 0.83, 1], ease: 'easeOut'},
    },
  },
}

export default function MessageCircleIcon(props: IconProps) {
  return (
    <AnimatedSvg {...props}>
      <m.path
        variants={BUBBLE}
        d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"
        style={{transformOrigin: 'center'}}
      />
    </AnimatedSvg>
  )
}
