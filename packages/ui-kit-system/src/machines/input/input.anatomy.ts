import {createAnatomy} from '@zag-js/anatomy'

const anatomy = createAnatomy('input').parts('root')
const parts = anatomy.build()

export {anatomy, parts}
