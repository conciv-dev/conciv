import {useQueryClient} from '@conciv/client'
import {makeAppData} from '../data/app-data.js'
import {useDrafts} from './drafts-provider.js'
import {useEngine} from './engine-provider.js'
import {createSimpleContext} from './simple-context.js'

export const {use: useAppData, provider: AppDataProvider} = createSimpleContext({
  name: 'AppData',
  gate: false,
  init: () => {
    const {client, engine, locked} = useEngine()
    return makeAppData(client, useQueryClient(), useDrafts().store, locked, () => engine()?.apiBase ?? '')
  },
})
