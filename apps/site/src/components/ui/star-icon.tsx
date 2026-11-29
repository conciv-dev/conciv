import {FillIcon, type FillIconProps} from './animated-svg'

const STAR = 'M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873z'

export default function StarIcon(props: FillIconProps) {
  return <FillIcon {...props} d={STAR} fillClassName="fill-amber-400" strokeWidth={1.5} wiggle />
}
