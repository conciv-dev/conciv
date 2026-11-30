import {m} from 'motion/react'
import {AnimatedSvg, type IconProps, type IconVariants} from './animated-svg'

const MOON: IconVariants = {
  rest: {rotate: 0, scale: 1, transition: {duration: 0.2, ease: 'easeOut'}},
  active: {rotate: [0, -15, 0], scale: [1, 1.1, 1], transition: {duration: 0.5, ease: 'easeInOut'}},
}

export default function MoonIcon(props: IconProps) {
  return (
    <AnimatedSvg {...props}>
      <m.path
        variants={MOON}
        d="M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z"
        style={{transformOrigin: 'center'}}
      />
    </AnimatedSvg>
  )
}
