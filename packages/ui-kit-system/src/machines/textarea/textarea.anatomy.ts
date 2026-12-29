import {createAnatomy} from '@zag-js/anatomy'
import {describeAnatomy} from '../../agent/anatomy.js'

const textareaAnatomy = createAnatomy('textarea').parts('root')

const described = describeAnatomy(textareaAnatomy.build())

export {textareaAnatomy, described}
