import {createAnatomy} from '@zag-js/anatomy'

const anatomy = createAnatomy('checkbox-group').parts('root')
const parts = anatomy.build()

export {anatomy, parts}
