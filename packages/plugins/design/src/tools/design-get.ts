import {Effect, Schema} from 'effect'
import type * as Tool from '@conciv/protocol/schema/tool'
import type {MachineDriver} from '../machine-driver.js'
import {DesignDocument} from '../model/document.js'
import {DocumentMachine} from '../read/document-machine.js'
import type {DesignReaderShape} from '../read/design-reader.js'
import {DesignSessionMachine} from '../session/session-machine.js'
import {toToolError} from './tool-error.js'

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
  route: Schema.optional(Schema.String).annotate({
    description: 'the page route the frames are built at; design_check measures that route',
  }),
})

export const DesignGetOutput = Schema.Struct({
  frames: Schema.Array(DesignDocument),
  note: Schema.NullOr(Schema.String),
})

type Session = MachineDriver<DesignSessionMachine.State, DesignSessionMachine.Event, DesignSessionMachine.Effect>

export function designGetTool(input: {readonly reader: DesignReaderShape; readonly session: Session}) {
  const {reader, session} = input
  const tool: Tool.Info<typeof DesignGetInput, typeof DesignGetOutput> = {
    name: 'get',
    description:
      'Read Figma frames into the design the page is built from: every node with its box, fills, strokes, text, font, layout, tokens and asset files (written to public/design/), plus the build rules. Pass several frames of one page at different widths in one call. design_check is refused for frames this session has not read.',
    input: DesignGetInput,
    output: DesignGetOutput,
    execute: (args, context) =>
      Effect.gen(function* () {
        const read = yield* Effect.forEach(args.frames, reader.read, {concurrency: 4})
        const effects = yield* session.dispatch({
          type: 'read',
          sessionId: context.sessionId,
          frames: read.map((frame) => ({
            key: frame.key,
            designId: frame.design.id,
            width: frame.design.viewport.width,
            height: frame.design.viewport.height,
            route: args.route ?? null,
          })),
        })
        const widths = read.map((frame) => frame.design.viewport.width)
        const frames = read.map((frame) =>
          DocumentMachine.buildDocument({frame: frame.key, design: frame.design, selectors: {}, variants: widths}),
        )
        return {output: {frames, note: DesignSessionMachine.restartNote(effects)}}
      }).pipe(Effect.mapError(toToolError)),
  }
  return tool
}
