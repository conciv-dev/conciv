import {defineErrorCatalog} from 'evlog'
import {FIGMA_KEY_MISSING, FIGMA_KEY_REFUSED} from '../key/figma-key-text.js'

export const designErrors = /* @__PURE__ */ defineErrorCatalog('design', {
  INVALID_OPTIONS: {
    status: 400,
    message: ({detail}: {detail: string}) => `Invalid design plugin options: ${detail}`,
    fix: 'Fix the design options in the conciv config.',
  },
  UNPARSED: {
    message: ({file, detail}: {file: string; detail: string}) => `${file} could not be parsed: ${detail}`,
  },
  UNREADABLE: {
    message: ({file, detail}: {file: string; detail: string}) => `${file} could not be read: ${detail}`,
  },
  UNWRITABLE: {
    message: ({file, detail}: {file: string; detail: string}) => `${file} could not be written: ${detail}`,
  },
  WALK: {
    message: ({detail}: {detail: string}) => `the module walk failed: ${detail}`,
  },
  NO_COMPONENT: {
    status: 404,
    message: ({name}: {name: string}) => `no component named ${name} in the catalog`,
  },
  FIGMA_LINK: {
    status: 400,
    message: 'the Figma link must point at a frame: https://www.figma.com/design/<fileKey>/<name>?node-id=<id>',
  },
  FIGMA_SOURCE: {
    status: 400,
    message: 'a frame needs a Figma link with a saved key, or an attached Figma document together with its PNG image',
  },
  FIGMA_KEY_MISSING: {
    status: 401,
    message: FIGMA_KEY_MISSING,
    fix: 'Ask the user to save a Figma personal access token in the design settings, or to set FIGMA_API_KEY in the engine environment, then call design_get again; or fetch the frame with your Figma MCP and pass it as document together with its image.',
  },
  FIGMA_TOKEN: {
    status: 401,
    message: ({detail}: {detail: string}) => `${FIGMA_KEY_REFUSED}: ${detail}`,
    fix: 'Ask the user to save a fresh Figma personal access token in the design settings, then call design_get again.',
  },
  FIGMA_REQUEST: {
    status: 502,
    message: ({detail}: {detail: string}) => detail,
  },
  FIGMA_DOCUMENT: {
    status: 400,
    message: ({detail}: {detail: string}) => `the Figma document has an unexpected shape: ${detail}`,
  },
  FIGMA_NO_DOCUMENT: {
    status: 400,
    message: ({file}: {file: string}) => `no Figma document at ${file}`,
  },
  FIGMA_FRAME: {
    status: 400,
    message: ({detail}: {detail: string}) => detail,
  },
  IMAGE_UNREADABLE: {
    status: 400,
    message: ({ref}: {ref: string}) => `${ref} is neither a PNG file nor PNG base64`,
  },
  NO_TARGET: {
    status: 400,
    message: 'no design is registered; call design_get with the Figma link',
    fix: 'Call design_get with the Figma link.',
  },
  NOT_READ: {
    status: 400,
    message: ({frames}: {frames: string}) => `design_get has not read ${frames} in this session`,
    fix: 'Call design_get with these frames first, then design_check.',
  },
  NO_PAGE: {
    status: 409,
    message: 'no page is open in this session, so the design check cannot measure it',
    fix: 'Ask the user to open the page with the conciv panel and wait for it to connect, then call design_check again.',
  },
  PAGE: {
    status: 502,
    message: ({detail}: {detail: string}) => detail,
  },
  EDITED_WHILE_MEASURING: {
    status: 409,
    message: 'the page was edited while it was measured; every width measures again',
  },
  STORE: {
    status: 500,
    message: ({detail}: {detail: string}) => `the design store failed: ${detail}`,
  },
  CEL_PARSE: {
    status: 400,
    message: ({part, detail}: {part: string; detail: string}) => `the ${part} expression does not parse: ${detail}`,
    fix: 'Write a CEL expression over the source fields, e.g. round == 3 && magnitude == "much".',
  },
  CEL_EVAL: {
    status: 400,
    message: ({part, detail}: {part: string; detail: string}) => `the ${part} expression failed on a row: ${detail}`,
  },
  RASTER: {
    status: 500,
    message: ({detail}: {detail: string}) => `an image could not be read: ${detail}`,
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    design: typeof designErrors
  }
}

export function causeFrom(cause: unknown): {cause?: Error} {
  return cause instanceof Error ? {cause} : {}
}
