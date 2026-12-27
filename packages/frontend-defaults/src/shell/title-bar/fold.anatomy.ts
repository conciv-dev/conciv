import {createAnatomy} from '@zag-js/anatomy'

const anatomy = createAnatomy('title-bar').parts('root', 'bar', 'content', 'keep', 'fade')
const parts = anatomy.build()

export {anatomy, parts}
