import {createAnatomy} from '@zag-js/anatomy'

const anatomy = createAnatomy('field').parts('root', 'label', 'errorText')
const parts = anatomy.build()

export {anatomy, parts}
