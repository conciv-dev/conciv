import {createAnatomy} from '@zag-js/anatomy'

const anatomy = createAnatomy('editor').parts('root')
const parts = anatomy.build()

export {anatomy, parts}
