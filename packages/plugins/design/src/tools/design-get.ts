import {Clock, Effect, Schema} from 'effect'
import type * as Tool from '@conciv/protocol/schema/tool'
import {CatalogMachine} from '../catalog/catalog-machine.js'
import type {CatalogShape} from '../catalog/catalog.js'
import type {DesignPageShape} from '../check/page.js'
import {HintMachine} from '../catalog/hint-machine.js'
import type {MachineDriver} from '../machine-driver.js'
import type {Options} from '../options.js'
import type {CheckStoreShape} from '../store/check-store.js'
import type {Tolerances} from '../tolerances.js'
import {DesignDocument} from '../model/document.js'
import {PagePath} from '../model/live.js'
import {DocumentMachine} from '../read/document-machine.js'
import type {DesignReaderShape} from '../read/design-reader.js'
import {DesignSessionMachine} from '../session/session-machine.js'
import {toToolError} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'
import {Log} from '@conciv/backend-plugin-api/effect'

export const FrameInput = Schema.Struct({
  link: Schema.optional(Schema.String).annotate({
    description: 'the Figma frame link: https://www.figma.com/design/<fileKey>/<name>?node-id=<id>',
  }),
  document: Schema.optional(Schema.Unknown).annotate({
    description:
      'the Figma nodes document for the frame (the JSON your Figma MCP or the REST API returns, or a .json file in the project), with image, when there is no saved Figma key',
  }),
  image: Schema.optional(Schema.String).annotate({
    description: 'the PNG render of the frame that goes with document: a project file, an absolute path or PNG base64',
  }),
})

export const DesignGetInput = Schema.Struct({
  frames: Schema.Array(FrameInput)
    .check(Schema.isMinLength(1))
    .annotate({description: 'the frames to read; a responsive set (one page at several widths) is one call'}),
  route: Schema.optional(PagePath).annotate({
    description:
      'the page route the frames are built at, a path such as /pricing; design_check measures that route. Left out, the current path of the tab is used',
  }),
})

export const DesignGetOutput = Schema.Struct({
  frames: Schema.Array(DesignDocument),
  note: Schema.NullOr(Schema.String),
})

type Session = MachineDriver<DesignSessionMachine.State, DesignSessionMachine.Event, DesignSessionMachine.Effect>

export function designGetTool(input: {
  readonly reader: DesignReaderShape
  readonly page: DesignPageShape
  readonly session: Session
  readonly catalog: CatalogShape
  readonly store: CheckStoreShape
  readonly options: Options['catalog']
  readonly rules: Tolerances
}) {
  const {reader, page, session, catalog, store, options, rules} = input
  const listing = options.sources.length > 0 && (options.section || options.hint)
  const tool: Tool.Info<typeof DesignGetInput, typeof DesignGetOutput> = {
    name: 'get',
    options: DESIGN_TOOL_OPTIONS,
    description:
      'Read Figma frames into the design the page is built from: every node with its box, fills, strokes, text, font, layout, tokens and asset files (written to public/design/), plus the build rules. Pass several frames of one page at different widths in one call. design_check is refused for frames this session has not read.',
    input: DesignGetInput,
    output: DesignGetOutput,
    execute: (args, context) =>
      Effect.gen(function* () {
        const read = yield* Effect.forEach(args.frames, reader.read, {concurrency: 4})
        const route = args.route ?? (yield* probeRoute({page, context}))
        const effects = yield* session.dispatch({
          type: 'read',
          sessionId: context.sessionId,
          frames: read.map((frame) => ({
            key: frame.key,
            designId: frame.design.id,
            width: frame.design.viewport.width,
            height: frame.design.viewport.height,
            route,
          })),
        })
        const widths = read.map((frame) => frame.design.viewport.width)
        const ranked = listing ? yield* catalog.list({live: [], hidden: false}) : []
        const at = yield* Clock.currentTimeMillis
        const frames = yield* Effect.forEach(read, (frame) =>
          Effect.gen(function* () {
            const document = DocumentMachine.buildDocument({
              frame: frame.key,
              design: frame.design,
              selectors: {},
              variants: widths,
            })
            if (ranked.length === 0) return document
            const hints = options.hint
              ? HintMachine.hintNodes({design: frame.design, ranked, hintConfidence: options.hintConfidence, rules})
              : {}
            const records = HintMachine.hintRecords(hints, frame.key)
            yield* store.write({session: context.sessionId, frames: frame.key, at, records})
            const hinted = Object.values(hints)
            const listed = options.section
              ? CatalogMachine.renderComponents({ranked, appTierFull: options.appTierFull, hints: hinted})
              : null
            return HintMachine.hintedDocument({document, hints, section: listed})
          }),
        )
        return {output: {frames, note: DesignSessionMachine.restartNote(effects)}}
      }).pipe(Effect.mapError(toToolError)),
  }
  return tool
}

function probeRoute(input: {readonly page: DesignPageShape; readonly context: Tool.CallContext}) {
  const {page, context} = input
  return context.tab.get().pipe(
    Effect.flatMap((tab) => page.route({sessionId: context.sessionId, tabId: tab.id})),
    Effect.map((found): string | null => found.route),
    Effect.catch((failure) =>
      Effect.as(Log.warn('design_get could not read the tab route, design_check measures /', {cause: failure}), null),
    ),
  )
}
