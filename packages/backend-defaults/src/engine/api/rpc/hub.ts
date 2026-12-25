import {attempt} from '@conciv/backend-app-api/util/attempt'
import {homedir} from 'node:os'
import {Config, Effect} from 'effect'
import {detectHarnesses} from '@conciv/harness/init/detect'
import {createHubConnections, makeChildRun} from '@conciv/harness/init/hub'
import {initContributions} from '@conciv/harness/init/registry'
import type {HubAgents} from '@conciv/types/chat-types'
import type {InitHarnessId} from '@conciv/types/harness-types'
import type {EngineRuntime} from '../../lib/logging.js'
import {homeDbReads} from '../../lib/home-db-watch.js'
import {Log} from '@internal/log'

const DetectionEnvConfig = Config.all({
  PATH: Config.String('PATH').pipe(Config.withDefault('')),
  HOME: Config.NonEmptyString('HOME').pipe(Config.orElse(() => Config.succeed(homedir()))),
})

type HubConnections = ReturnType<typeof createHubConnections>

export const makeHubInstaller = Effect.fn('core.hub.makeInstaller')(function* (
  home: string,
  childEnv: NodeJS.ProcessEnv,
  runtime: EngineRuntime,
) {
  const detectionEnv = yield* DetectionEnvConfig
  return createHubInstaller(home, detectionEnv, childEnv, runtime)
})

export function createHubInstaller(
  home: string,
  detectionEnv: {PATH: string; HOME: string},
  childEnv: NodeJS.ProcessEnv,
  runtime: EngineRuntime,
) {
  const connections = (): HubConnections => createHubConnections(home, makeChildRun(childEnv))
  const connected = async (): ReturnType<HubConnections['list']> => {
    try {
      return await connections().list()
    } catch (error) {
      runtime.logInUnit('hub.refresh', Log.error('[core] the conciv home db could not be read', {home, cause: error}))
      return []
    }
  }
  const agents = async (): Promise<HubAgents> => {
    const present = await connected()
    const installs = (await detectHarnesses(detectionEnv)).flatMap(({id}) => {
      const hub = initContributions[id].hub
      if (hub === undefined || present.some((connection) => connection.harness === id)) return []
      return [{harnessId: id, name: hub.name}]
    })
    return {
      installs,
      connections: present.map((connection) => ({harnessId: connection.harness, name: connection.name})),
    }
  }
  const refreshConnected = async (signal: AbortSignal): ReturnType<HubConnections['refresh']> =>
    (await connected()).length === 0 ? {ok: true} : connections().refresh(signal)
  const refreshUntilExited = Effect.callback<Awaited<ReturnType<HubConnections['refresh']>>, unknown>(
    (resume, signal) => {
      const refreshing = refreshConnected(signal)
      refreshing.then(
        (updated) => resume(Effect.succeed(updated)),
        (error: unknown) => resume(Effect.fail(error)),
      )
      return attempt('wait for the refresh to finish', () => Promise.allSettled([refreshing])).pipe(Effect.orDie)
    },
  )
  return {
    refresh: refreshUntilExited.pipe(
      Effect.flatMap((updated) =>
        updated.ok ? Effect.void : Log.warn('[core] the conciv hub could not be updated', {home, ...updated}),
      ),
      Effect.catch((error) => Log.error('[core] the conciv hub could not be updated', {home, cause: error})),
    ),
    agents: (signal: AbortSignal | undefined): AsyncGenerator<HubAgents, void, void> =>
      homeDbReads(home, signal, agents),
    connect: (harness: InitHarnessId) => connections().connect(harness),
    disconnect: (harness: InitHarnessId) => connections().disconnect(harness),
    refusal: (client: string | null): Promise<string | null> => connections().refusal(client),
  }
}
