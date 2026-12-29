import {createAnatomy} from '@zag-js/anatomy'
import {describeAnatomy} from '../../agent/anatomy.js'

const anatomy = createAnatomy('field').parts('root', 'label', 'errorText')
const parts = anatomy.build()

const described = describeAnatomy(parts)

export {anatomy, parts, described}
