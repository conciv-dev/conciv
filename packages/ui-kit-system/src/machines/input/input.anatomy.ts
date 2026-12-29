import {createAnatomy} from '@zag-js/anatomy'
import {describeAnatomy} from '../../agent/anatomy.js'

const anatomy = createAnatomy('input').parts('root')
const parts = anatomy.build()

const described = describeAnatomy(parts)

export {anatomy, parts, described}
