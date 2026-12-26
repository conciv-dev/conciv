import {fileURLToPath} from 'url'
import {Effect} from 'effect'
import {causeFrom, filesystemErrors} from '@conciv/errors'
import {z} from 'zod'

const MissingConfig = z.object({code: z.literal('ENOENT')})

export const load = (dir: string) =>
  Effect.tryPromise({
    try: async () => {
      const {default: Config} = await import('@npmcli/config')
      const {default: npmDefinitions} = await import('@npmcli/config/lib/definitions/index.js')
      const {definitions, flatten, nerfDarts, shorthands} = npmDefinitions
      const config = new Config({
        npmPath: fileURLToPath(new URL('..', import.meta.url)),
        cwd: dir,
        env: {...process.env},
        argv: [process.execPath, process.execPath, '--prefix', dir],
        execPath: process.execPath,
        platform: process.platform,
        definitions,
        flatten,
        nerfDarts,
        shorthands,
        warn: false,
      })
      await config.load()
      for (const {loadError} of config.data.values()) {
        if (loadError && !MissingConfig.safeParse(loadError).success) throw loadError
      }
      return config.flat
    },
    catch: (cause) => filesystemErrors.NPM_CONFIG_FAILED(causeFrom(cause, {dir})),
  })

export const registry = (dir: string) =>
  load(dir).pipe(
    Effect.map((config) => {
      const configured = typeof config.registry === 'string' ? config.registry : 'https://registry.npmjs.org'
      return configured.endsWith('/') ? configured.slice(0, -1) : configured
    }),
  )
