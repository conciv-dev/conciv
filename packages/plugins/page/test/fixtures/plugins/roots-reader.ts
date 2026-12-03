import {createMemo} from 'solid-js'
import {Plugin} from '@conciv/frontend-plugin-api'
import {PageOperation, ReactTree} from '@conciv/frontend-plugin-api/page'

type Reads = {readonly runs: number; readonly roots: number}

export default Plugin.define({
  setup(ctx) {
    const tree = ctx.use(ReactTree)
    const reads = createMemo<Reads>(
      (previous) => {
        const live = tree()
        return {runs: previous.runs + 1, roots: live.status === 'active' ? live.value.rootFibers().length : 0}
      },
      {runs: 0, roots: 0},
    )
    ctx.add(PageOperation, {name: 'roots.read', run: async () => reads()})
    ctx.toast.show({title: 'Roots reader ready', persistent: true})
  },
})
