import {defineErrorCatalog} from 'evlog'

export const unpluginErrors = /* @__PURE__ */ defineErrorCatalog('unplugin', {
  ENGINE_START_FAILED: {message: 'conciv: the engine failed to start'},
  ENGINE_STOP_FAILED: {message: 'conciv: the engine failed to stop'},
  WIDGET_CLIENT_NOT_REWRITTEN: {
    message: ({port}: {port: number}) => `conciv: could not rewrite the widget client for port ${String(port)}`,
    why: 'The conciv state folder in the project could not be written.',
    fix: 'Check that the project folder is writable.',
  },
  ENGINE_NOT_STARTED: {
    message: 'the conciv engine has not started yet',
    fix: 'Wait for the dev server to finish starting, then try again.',
  },
  PACKAGE_FOLDER_NOT_FOUND: {message: 'conciv: the @conciv/unplugin package folder was not found'},
  INVALID_OPTIONS: {
    message: ({reason}: {reason: string}) => `conciv: CONCIV_OPTIONS is not a valid conciv config: ${reason}`,
    fix: 'Check the options passed to the conciv Next.js plugin.',
  },
  OPTIONS_NOT_JSON: {message: 'conciv: CONCIV_OPTIONS is not JSON'},
  PRELUDE_BUNDLE_NOT_BUILT: {
    message: ({file}: {file: string}) => `conciv: the prelude bundle ${file} was not built`,
    why: 'A published @conciv/unplugin ships this file, so a dist without it is a partial build of the package in a conciv checkout: the prelude comes from the second config in packages/unplugin/tsdown.config.ts, which a build that stopped early never reached.',
    fix: 'In a conciv checkout, run turbo run build --filter=@conciv/unplugin and restart the dev server. In an installed project, reinstall @conciv/it.',
  },
  PRELUDE_NOT_PRODUCED: {
    message: ({plugin}: {plugin: string}) => `conciv: the plugin ${plugin} could not produce its prelude`,
    why: 'Its engine entry could not be imported, or its prelude function threw. Either way the page would have run the host framework without the code the plugin says has to come first, so the build stops instead.',
    fix: 'Fix the plugin so that importing its engine entry and calling its prelude both succeed, or take the prelude off its definition.',
  },
  PRELUDE_IMPORT_STATEMENT: {
    message: ({plugin, specifier}: {plugin: string; specifier: string}) =>
      `conciv: the prelude of the plugin ${plugin} imports ${specifier}`,
    why: "The served /@conciv/prelude.js is a classic script, where an import statement is a parse error before any resolver runs, and hoisted above the block its specifier would resolve against the app's folder rather than the plugin's. The webpack, rspack and Next clients are modules and could resolve it, so conciv refuses it everywhere rather than ship text that works on one bundler and breaks the page on another.",
    fix: 'Return text that imports nothing, and reach anything larger with import() of a url or a path the page can resolve, after the prelude has installed what had to come first.',
  },
  PRELUDE_BARE_SPECIFIER: {
    message: ({plugin, specifier}: {plugin: string; specifier: string}) =>
      `conciv: the prelude of the plugin ${plugin} calls import(${specifier}), which a browser cannot resolve`,
    why: 'In the served /@conciv/prelude.js the page itself resolves the specifier, and a page resolves a relative path, an absolute path or a url, never a bare package name. On the bundler clients a bare name would resolve, so conciv refuses it everywhere rather than ship text that works on one bundler and breaks the page on another.',
    fix: 'Give import() a relative path, an absolute path or a url that the page itself can fetch.',
  },
  PRELUDE_NOT_PARSEABLE: {
    message: ({plugin, reason}: {plugin: string; reason: string}) =>
      `conciv: the prelude of the plugin ${plugin} is not valid javascript: ${reason}`,
    why: 'The text is pasted into the first code the page runs, so a parse error there takes conciv and every other plugin with it, silently.',
    fix: 'Return text that parses on its own.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    unplugin: typeof unpluginErrors
  }
}
