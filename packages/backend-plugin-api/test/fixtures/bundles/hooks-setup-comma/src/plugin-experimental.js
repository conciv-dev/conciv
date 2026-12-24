import {Plugin} from '@conciv/frontend-plugin-api'

const panel = () => 'setup-comma panel'

export default Plugin.define({
  setup() {
    void panel()
  },
  enforce: 'pre',
})
