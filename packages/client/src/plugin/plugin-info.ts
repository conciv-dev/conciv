import type {contract} from '@conciv/protocol'
import type {RouterContractClient} from '@orpc/contract'

type PluginList = Awaited<ReturnType<RouterContractClient<typeof contract>['plugin']['list']>>

export type PluginInfo = PluginList['data'][number]
