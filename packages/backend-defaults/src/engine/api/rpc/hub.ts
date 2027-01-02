import {homedir} from 'node:os'
import type {EvlogError} from 'evlog'
import {Config, Effect} from 'effect'
import {Log} from '@internal/log/effect'
import {homeDbReads} from '../../lib/home-db-watch.js'
import type {HubAgents} from '@conciv/types/chat-types'
import {discoverHarnesses} from '@conciv/harness/init/detect'
import {initContributions} from '@conciv/harness/init/registry'
import {hubOperations, makeChildRun} from '@conciv/harness/init/hub'

const DetectionEnvConfig = Config.all({
  PATH: Config.String('PATH').pipe(Config.withDefault('')),
  HOME: Config.NonEmptyString('HOME').pipe(Config.orElse(() => Config.succeed(homedir()))),
})

type HubConnections = ReturnType<typeof hubOperations>

export const makeHubInstaller = Effect.fn('core.hub.makeInstaller')(function* (
  home: string,
  childEnv: NodeJS.ProcessEnv,
) {
  const detectionEnv = yield* DetectionEnvConfig
  return createHubInstaller(home, detectionEnv, childEnv)
})

export function createHubInstaller(
  home: string,
  detectionEnv: {PATH: string; HOME: string},
  childEnv: NodeJS.ProcessEnv,
) {
  const connections: HubConnections = hubOperations(home, makeChildRun(childEnv))
  const connected = connections.list()
  const agents = Effect.fn('core.hub.agents')(function* (): Effect.fn.Return<HubAgents, EvlogError> {
    const present = yield* connected
    const installs = (yield* discoverHarnesses(detectionEnv)).flatMap(({id}) => {
      const hub = initContributions[id].hub
      if (hub === undefined || present.some((connection) => connection.harness === id)) return []
      return [{harnessId: id, name: hub.name}]
    })
    return {
      installs,
      connections: present.map((connection) => ({harnessId: connection.harness, name: connection.name})),
    }
  })
  return {
    refresh: connected.pipe(
      Effect.flatMap((present) =>
        present.length === 0
          ? Effect.void
          : connections
              .refresh()
              .pipe(
                Effect.flatMap((updated) =>
                  updated.ok
                    ? Effect.void
                    : Log.error('[core] the conciv hub could not be updated', {home, ...updated}),
                ),
              ),
      ),
      Effect.catch((cause) => Log.error('[core] the hub connections could not be read for refresh', {home, cause})),
    ),
    agents: () => homeDbReads(home, agents()),
    connect: connections.connect,
    disconnect: connections.disconnect,
    refusal: connections.refusal,
  }
}
