import {createAnatomy} from '@zag-js/anatomy'

const anatomy = createAnatomy('launcher-place').parts('root', 'launcher', 'tab', 'panel', 'mark')
const parts = anatomy.build()

export {anatomy, parts}
