import {createAnatomy} from '@zag-js/anatomy'

const anatomy = createAnatomy('launcher-place').parts('launcher', 'tab', 'panel')
const parts = anatomy.build()

export {anatomy, parts}
