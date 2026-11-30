import {defineErrorCatalog} from 'evlog'

export const siteErrors = /* @__PURE__ */ defineErrorCatalog('site', {
  DOCS_ICON_UNKNOWN: {
    message: ({name}: {name: string}) => `docs icon "${name}" is not in docsIcons`,
    fix: 'Add the lucide icon to docsIcons in apps/site/src/lib/source.ts.',
  },
  OG_FONT_NOT_LOADED: {
    message: ({path, httpStatus}: {path: string; httpStatus: number}) =>
      `Failed to load OG font ${path}: ${httpStatus}`,
  },
  BRAND_ASSET_MISSING: {
    status: 404,
    message: ({path}: {path: string}) => `No brand asset emitted for ${path}`,
  },
  SVG_NOT_LOADED: {
    message: ({httpStatus}: {httpStatus: number}) => `The SVG could not be loaded: ${httpStatus}`,
  },
  COPY_BUTTON_OUTSIDE_ROOT: {message: 'CopyButton.* must be used inside CopyButton.Root'},
  FRAMEWORK_TABS_OUTSIDE_ROOT: {message: 'FrameworkTabs.* must be used inside FrameworkTabs.Root'},
  TRY_IT_NO_SETUP: {message: 'conciv try-it plugin has no setup'},
  TRY_CHALLENGE_FAILED: {
    message: 'The check that you are a person did not finish.',
    fix: 'Try again.',
  },
  TRY_CHALLENGE_EXPIRED: {
    message: 'The check that you are a person expired before it was used.',
    fix: 'Try again.',
  },
  TRY_SESSION_REFUSED: {
    status: 403,
    message: 'The check that you are a person could not be verified.',
    fix: 'Try again.',
  },
  TRY_SESSION_EXPIRED: {
    status: 403,
    message: 'The check that you are a person expired or was already used.',
    fix: 'Try again.',
  },
  TRY_SESSION_UNAVAILABLE: {
    status: 503,
    message: 'Verification is unavailable right now.',
    fix: 'Try again in a moment.',
  },
  LOCAL_MODEL_RUN_FAILED: {
    message: ({reason}: {reason: string}) => reason,
  },
  MODEL_OUTPUT_NOT_JSON: {
    message: ({output}: {output: string}) => `no JSON object in output:\n${output}`,
  },
  PROMPT_NOT_STRING: {message: 'chat template did not produce a string prompt'},
  GENERATION_NOT_TEXT: {message: 'model returned a non-text generation'},
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    site: typeof siteErrors
  }
}
