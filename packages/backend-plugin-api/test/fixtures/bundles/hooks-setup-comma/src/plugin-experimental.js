import {Plugin} from '@conciv/frontend-plugin-api'

const panel = () => 'setup-comma panel'

export default Plugin.define({
  setup() {
    void panel()
  } /* the setup the build lifts */

  // and a line about it
  ,
  enforce: 'pre',
})
