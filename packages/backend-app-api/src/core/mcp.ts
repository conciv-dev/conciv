import {Context, Effect, Layer, Option, Schema, Types} from 'effect'
import * as Mcp from '@conciv/protocol/schema/mcp'
import * as State from './state.js'
import {pluginHostErrors} from '@conciv/errors'

export const RESERVED_NAME = Mcp.RESERVED_NAME

export type ServerConfig = Mcp.ServerConfig
export type Server = Mcp.Server

export type Declared = {readonly name: string; readonly plugin: string; readonly config: ServerConfig}

type Entry = {plugin: string; config: Types.DeepMutable<ServerConfig>}

type Data = {servers: Map<string, Entry>}

export type Editor = {
  list: () => readonly [string, Types.DeepMutable<ServerConfig>][]
  get: (name: string) => Types.DeepMutable<ServerConfig> | undefined
  set: (name: string, config: ServerConfig, plugin: string) => void
  update: (name: string, update: (config: Types.DeepMutable<ServerConfig>) => void, plugin: string) => void
  remove: (name: string) => void
}

export interface Interface extends State.Transformable<Editor> {
  readonly list: () => Effect.Effect<readonly Server[]>
  readonly enabled: () => Effect.Effect<readonly Declared[]>
}

export const Service = Context.Service<Interface>('@conciv/Mcp')

const status = (config: ServerConfig): Server['status'] =>
  config.disabled === true ? {status: 'disabled'} : {status: 'pending'}

const decodeConfig = Schema.decodeUnknownOption(Mcp.ServerConfig)

const held = (config: ServerConfig): Types.DeepMutable<ServerConfig> =>
  structuredClone(config) as Types.DeepMutable<ServerConfig>

export const layer = Layer.effect(
  Service,
  Effect.sync(() => {
    const state = State.create<Data, Editor>({
      name: 'mcp',
      initial: () => ({servers: new Map()}),
      editor: (editor) => ({
        list: () =>
          Array.from(editor.servers, ([name, entry]): [string, Types.DeepMutable<ServerConfig>] => [
            name,
            held(entry.config),
          ]),
        get: (name) => {
          const current = editor.servers.get(name)
          return current && held(current.config)
        },
        set: (name, config, plugin) => {
          editor.servers.set(name, {plugin, config: held(config)})
        },
        update: (name, update, plugin) => {
          const current = editor.servers.get(name)
          if (!current) return
          const draft = held(current.config)
          update(draft)
          current.config = held(
            Option.getOrThrowWith(decodeConfig(draft), () =>
              pluginHostErrors.MCP_SERVER_INVALID({plugin, server: name}),
            ),
          )
        },
        remove: (name) => {
          editor.servers.delete(name)
        },
      }),
    })

    return Service.of({
      transform: state.transform,
      reload: state.reload,
      list: Effect.fn('Mcp.list')(function* () {
        return Array.from(state.get().servers, ([name, entry]) => ({name, status: status(entry.config)}))
      }),
      enabled: Effect.fn('Mcp.enabled')(function* () {
        return Array.from(state.get().servers, ([name, entry]) => ({
          name,
          plugin: entry.plugin,
          config: entry.config,
        })).filter(({config}) => config.disabled !== true)
      }),
    })
  }),
)
