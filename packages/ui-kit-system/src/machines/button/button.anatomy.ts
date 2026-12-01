import {createAnatomy} from '@zag-js/anatomy'

const anatomy = createAnatomy('button').parts('root')
const parts = anatomy.build()

export {anatomy, parts}
