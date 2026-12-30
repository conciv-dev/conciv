import {createAnatomy} from '@zag-js/anatomy'
import {describeAnatomy} from '../../agent/anatomy.js'

const checkboxGroupAnatomy = createAnatomy('checkbox-group').parts('root')

const described = describeAnatomy(checkboxGroupAnatomy.build())

export {checkboxGroupAnatomy, described}
