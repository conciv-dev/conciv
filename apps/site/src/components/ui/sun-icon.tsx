import {m} from 'motion/react'
import {AnimatedSvg, type IconProps, type IconVariants} from './animated-svg'

const RAYS = [
  'M12 2v2',
  'M12 20v2',
  'm4.93 4.93 1.41 1.41',
  'm17.66 17.66 1.41 1.41',
  'M2 12h2',
  'M20 12h2',
  'm6.34 17.66-1.41 1.41',
  'm19.07 4.93-1.41 1.41',
]

const CORE: IconVariants = {
  rest: {scale: 1, transition: {duration: 0.2, ease: 'easeOut'}},
  active: {scale: [1, 0.85, 1], transition: {duration: 0.5, ease: 'easeInOut'}},
}

const SPIN: IconVariants = {
  rest: {rotate: 0, transition: {duration: 0.2, ease: 'easeOut'}},
  active: {rotate: [0, 90], transition: {duration: 0.6, ease: 'easeInOut'}},
}

export default function SunIcon(props: IconProps) {
  return (
    <AnimatedSvg {...props}>
      <m.circle variants={CORE} cx="12" cy="12" r="4" style={{transformOrigin: 'center'}} />
      <m.g variants={SPIN} style={{transformOrigin: 'center'}}>
        {RAYS.map((d) => (
          <path key={d} d={d} />
        ))}
      </m.g>
    </AnimatedSvg>
  )
}
