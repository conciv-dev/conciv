import {matchesGlob} from 'node:path'
import {isIdentifier} from './ast-walk.js'
import {repoPath} from './file-place.js'

const MODULE_SOURCES = {
  'effect/Effect': 'Effect',
  'effect/Logger': 'Logger',
  'effect/References': 'References',
  'effect/ManagedRuntime': 'ManagedRuntime',
}
const EFFECT_NAMES = ['Effect', 'Logger', 'References', 'ManagedRuntime']
const EFFECT_LOG_MEMBERS = [
  'log',
  'logTrace',
  'logDebug',
  'logInfo',
  'logWarning',
  'logError',
  'logFatal',
  'annotateLogs',
  'withLogSpan',
]
const BARE_RUNNERS = [
  'runFork',
  'runForkWith',
  'runPromise',
  'runPromiseWith',
  'runPromiseExit',
  'runPromiseExitWith',
  'runSync',
  'runSyncWith',
  'runSyncExit',
  'runSyncExitWith',
  'runCallback',
  'runCallbackWith',
]
const UNIT_RUNNERS = ['runUnit', 'runOwnUnit', 'runInCurrentUnit', 'runUnitExit']
const LOG_LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal']
const LOG_NAMES = ['Log', 'log']
const LOG_SOURCES = /^(?:@internal\/log|@conciv\/backend-plugin-api|@conciv\/frontend-plugin-api|evlog)(?:\/|$)/
const LOG_REFERENCES = ['MinimumLogLevel', 'CurrentLogAnnotations']
const SERVER_ENTRY = '@internal/log/server'
const LOG_PACKAGE = /^@internal\/log(?:\/|$)/
const EVLOG_PACKAGE = /^evlog(?:\/|$)/
const PAGE_CONFIG_SETTERS = ['initLogger', 'initLog']
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/
const NOT_PRODUCT_FOLDER = /(?:^|[\\/])(?:test|e2e|scripts)[\\/]/
const CONFIG_FILE = /(?:^|[\\/])[\w-]+\.config\.[cm]?[jt]s$/

function resolveDefinition(identifier, sourceCode) {
  const reference = sourceCode.getScope(identifier).references.find((entry) => entry.identifier === identifier)
  return reference?.resolved?.defs[0]
}

function importedName(imported) {
  return isIdentifier(imported) ? imported.name : imported.value
}

function readEffectModule(identifier, sourceCode) {
  const definition = resolveDefinition(identifier, sourceCode)
  if (definition?.type !== 'ImportBinding') return undefined
  const source = definition.parent.source.value
  const specifier = definition.node
  if (specifier.type === 'ImportNamespaceSpecifier') return MODULE_SOURCES[source]
  if (specifier.type !== 'ImportSpecifier' || source !== 'effect') return undefined
  const name = importedName(specifier.imported)
  return EFFECT_NAMES.includes(name) ? name : undefined
}

function isManagedRuntimeMake(init, sourceCode) {
  if (init?.type !== 'CallExpression' || init.callee.type !== 'MemberExpression' || init.callee.computed) return false
  const {object, property} = init.callee
  return (
    isIdentifier(object) &&
    isIdentifier(property) &&
    property.name === 'make' &&
    readEffectModule(object, sourceCode) === 'ManagedRuntime'
  )
}

function isManagedRuntime(identifier, sourceCode) {
  const definition = resolveDefinition(identifier, sourceCode)
  return definition?.type === 'Variable' && isManagedRuntimeMake(definition.node.init, sourceCode)
}

function isGlobalConsole(identifier, sourceCode) {
  return identifier.name === 'console' && resolveDefinition(identifier, sourceCode) === undefined
}

function matchesAny(filename, globs) {
  return globs.some((glob) => matchesGlob(filename, glob))
}

function isProductFile(filename) {
  return !TEST_FILE.test(filename) && !NOT_PRODUCT_FOLDER.test(filename) && !CONFIG_FILE.test(filename)
}

function readOptions(context) {
  const options = context.options[0] ?? {}
  return {
    engineFiles: options.engineFiles ?? [],
    consoleFiles: options.consoleFiles ?? [],
    browserFiles: options.browserFiles ?? [],
    pluginFiles: options.pluginFiles ?? [],
    outsideUnits: Object.keys(options.outsideUnits ?? {}),
  }
}

function findEffectViolation(kind, node, filename, options) {
  const member = node.property.name
  if (kind === 'Logger') return 'logger'
  if (kind === 'ManagedRuntime') return undefined
  if (kind === 'References') return LOG_REFERENCES.includes(member) ? 'logReference' : undefined
  if (EFFECT_LOG_MEMBERS.includes(member)) return 'effectLog'
  if (BARE_RUNNERS.includes(member) && isEngineWork(node, filename, options)) return 'bareRun'
  return undefined
}

function functionName(node) {
  if (node.type === 'FunctionDeclaration') return node.id?.name
  if (node.type !== 'ArrowFunctionExpression' && node.type !== 'FunctionExpression') return undefined
  const holder = node.parent
  return holder?.type === 'VariableDeclarator' && isIdentifier(holder.id) ? holder.id.name : undefined
}

function isInsideFunction(node, name) {
  for (let current = node.parent; current; current = current.parent) {
    if (functionName(current) === name) return true
  }
  return false
}

function isExemptRunner(node, filename, exemption) {
  const [file, name] = exemption.split('#')
  return matchesAny(filename, [file]) && (name === undefined || isInsideFunction(node, name))
}

function isEngineFile(filename, options) {
  return matchesAny(filename, options.engineFiles) && !matchesAny(filename, options.browserFiles)
}

function isEngineWork(node, filename, options) {
  return (
    isEngineFile(filename, options) &&
    !options.outsideUnits.some((exemption) => isExemptRunner(node, filename, exemption))
  )
}

function isImportedLog(identifier, sourceCode) {
  if (!LOG_NAMES.includes(identifier.name)) return false
  const definition = resolveDefinition(identifier, sourceCode)
  if (definition?.type !== 'ImportBinding') return false
  return LOG_SOURCES.test(definition.parent.source.value)
}

function isLogObject(object, sourceCode) {
  if (isIdentifier(object)) return isImportedLog(object, sourceCode)
  return (
    object.type === 'MemberExpression' &&
    !object.computed &&
    isIdentifier(object.property) &&
    object.property.name === 'log'
  )
}

function isLevel(node) {
  if (!node.computed) return isIdentifier(node.property) && LOG_LEVELS.includes(node.property.name)
  return !(node.property.type === 'Literal' && !LOG_LEVELS.includes(node.property.value))
}

function isConstantSentence(argument) {
  if (argument.type === 'Literal') return typeof argument.value === 'string'
  if (argument.type === 'ConditionalExpression')
    return isConstantSentence(argument.consequent) && isConstantSentence(argument.alternate)
  return argument.type === 'TemplateLiteral' && argument.expressions.length === 0
}

function readMessage(argument) {
  if (argument?.type !== 'ObjectExpression') return argument
  return argument.properties.find(
    (property) =>
      property.type === 'Property' &&
      !property.computed &&
      isIdentifier(property.key) &&
      property.key.name === 'message',
  )?.value
}

function checkCall(node, context) {
  const callee = node.callee
  if (callee.type !== 'MemberExpression' || !isLevel(callee)) return
  if (!isLogObject(callee.object, context.sourceCode)) return
  const message = readMessage(node.arguments[0])
  if (message === undefined || isConstantSentence(message)) return
  context.report({node: message, messageId: 'dataInMessage'})
}

function discardsResult(call) {
  const holder = call.parent?.type === 'ChainExpression' ? call.parent.parent : call.parent
  if (holder?.type === 'ExpressionStatement') return true
  return holder?.type === 'UnaryExpression' && holder.operator === 'void'
}

function checkDiscardedRun(node, context) {
  const callee = node.callee
  if (callee.type !== 'MemberExpression' || callee.computed || !isIdentifier(callee.property)) return
  if (!UNIT_RUNNERS.includes(callee.property.name) || !discardsResult(node)) return
  context.report({node, messageId: 'discardedRun', data: {name: callee.property.name}})
}

function findMemberViolation(node, sourceCode, filename, options) {
  if (isManagedRuntime(node.object, sourceCode))
    return BARE_RUNNERS.includes(node.property.name) && isEngineWork(node, filename, options) ? 'bareRun' : undefined
  const kind = readEffectModule(node.object, sourceCode)
  return kind === undefined ? undefined : findEffectViolation(kind, node, filename, options)
}

function isEvlogNamespace(identifier, sourceCode) {
  const definition = resolveDefinition(identifier, sourceCode)
  return (
    definition?.type === 'ImportBinding' &&
    definition.node.type === 'ImportNamespaceSpecifier' &&
    EVLOG_PACKAGE.test(definition.parent.source.value)
  )
}

function isPageConfigSetterMember(node, sourceCode, filename, options) {
  return (
    PAGE_CONFIG_SETTERS.includes(node.property.name) &&
    matchesAny(filename, options.browserFiles) &&
    isEvlogNamespace(node.object, sourceCode)
  )
}

function checkMember(node, context, options) {
  if (node.computed || !isIdentifier(node.object) || !isIdentifier(node.property)) return
  const {sourceCode} = context
  const filename = repoPath(context)
  if (isPageConfigSetterMember(node, sourceCode, filename, options)) {
    context.report({node, messageId: 'initInBrowser', data: {name: node.property.name}})
    return
  }
  if (isGlobalConsole(node.object, sourceCode)) {
    if (isProductFile(filename) && !matchesAny(filename, options.consoleFiles))
      context.report({node, messageId: 'console'})
    return
  }
  const messageId = findMemberViolation(node, sourceCode, filename, options)
  if (messageId !== undefined)
    context.report({node, messageId, data: {name: `${node.object.name}.${node.property.name}`}})
}

function importsPlainLog(node) {
  return (
    node.importKind !== 'type' &&
    node.specifiers.some(
      (specifier) =>
        specifier.type === 'ImportSpecifier' &&
        specifier.importKind !== 'type' &&
        importedName(specifier.imported) === 'log',
    )
  )
}

function findImportViolation(node, source, filename, options) {
  if (matchesAny(filename, options.pluginFiles)) return 'logInPlugin'
  if (source === SERVER_ENTRY) return matchesAny(filename, options.browserFiles) ? 'serverInBrowser' : undefined
  return undefined
}

function pageConfigSetters(node) {
  if (node.importKind === 'type') return []
  return node.specifiers.filter(
    (specifier) =>
      specifier.type === 'ImportSpecifier' &&
      specifier.importKind !== 'type' &&
      PAGE_CONFIG_SETTERS.includes(importedName(specifier.imported)),
  )
}

function findPlainLogViolation(source, filename, options) {
  if (source === 'evlog/client') return matchesAny(filename, options.consoleFiles) ? undefined : 'pageLogInBrowser'
  if (matchesAny(filename, options.browserFiles)) return 'pageLogInBrowser'
  return isEngineFile(filename, options) ? 'plainLogInEngine' : undefined
}

function checkEvlogImport(node, context, options) {
  const filename = repoPath(context)
  if (matchesAny(filename, options.browserFiles))
    for (const specifier of pageConfigSetters(node))
      context.report({node: specifier, messageId: 'initInBrowser', data: {name: importedName(specifier.imported)}})
  if (!importsPlainLog(node)) return
  const messageId = findPlainLogViolation(node.source.value, filename, options)
  if (messageId !== undefined) context.report({node, messageId})
}

function checkImport(node, context, options) {
  const source = node.source?.value
  if (typeof source !== 'string') return
  if (EVLOG_PACKAGE.test(source)) return checkEvlogImport(node, context, options)
  if (!LOG_PACKAGE.test(source)) return
  const messageId = findImportViolation(node, source, repoPath(context), options)
  if (messageId !== undefined) context.report({node, messageId, data: {source}})
}

export default {
  meta: {
    type: 'problem',
    messages: {
      effectLog:
        '`{{name}}` logs around @internal/log: write `Log.trace|debug|info|warn|error|fatal(message, fields)` from @internal/log (a plugin: from its plugin API), so the data is fields and an error is a Cause.',
      logger:
        '`{{name}}` installs or builds an Effect logger. Only @internal/log sets up how Effect logs reach evlog; log with `Log.*` from @internal/log.',
      logReference:
        '`{{name}}` changes or reads what Effect logs. The engine level and the annotations belong to @internal/log; log with `Log.*` and pass fields.',
      bareRun:
        '`{{name}}` starts engine work outside any unit, so its lines are loose rows. Run it through a unit: `runUnit(action, effect)` or `effect.pipe(unit(action))` from @internal/log/server.',
      console:
        "console.* in product code bypasses the engine level, the redaction and the log store. Log with `Log.*` from @internal/log or evlog's `log` (a widget's `useLog()` in the browser); a CLI that prints its own output is listed in the rule options.",
      initInBrowser:
        "Each widget owns its logger: evlog's `{{name}}` sets one config for the whole page, so the last widget to mount would take every line. Browser code logs through its widget's logger and never sets evlog's page-wide config.",
      serverInBrowser:
        '@internal/log/server is Node only and this file runs in a browser. Import `@internal/log` or `@internal/log/client`.',
      plainLogInEngine:
        "evlog's `log` is the process-wide logger: in the engine process it skips the engine's level, redaction and units. Log with `Log.*` in Effect code, or take the logger the engine hands you (`unitLog(units)` from @internal/log/server, a promise plugin's `ctx.log`).",
      pageLogInBrowser:
        "evlog's `log` is one logger for the whole page, so a widget's lines would reach no engine or another widget's. Browser code logs through its widget's `useLog()` (a plugin: `ctx.log`); only a listed console file prints with evlog/client's `log`.",
      logInPlugin: 'A plugin logs through its plugin API (`Log` from the plugin API), never `{{source}}` directly.',
      discardedRun:
        '`{{name}}` returns a promise that rejects once its runtime is closed, and this call drops it, so the rejection is unhandled. Await or return it; to log from a callback use `logInUnit(action, Log.*(...))`, which never rejects.',
      dataInMessage:
        "A log message is a constant sentence: pass a string literal, and put the data in the fields (`Log.warn('a job could not reach its session', {jobId, cause})`). A message from another library goes in a field such as `detail`.",
    },
    schema: [
      {
        type: 'object',
        properties: {
          engineFiles: {type: 'array', items: {type: 'string'}},
          consoleFiles: {type: 'array', items: {type: 'string'}},
          browserFiles: {type: 'array', items: {type: 'string'}},
          pluginFiles: {type: 'array', items: {type: 'string'}},
          outsideUnits: {type: 'object', additionalProperties: {type: 'string', minLength: 1}},
        },
        additionalProperties: false,
      },
    ],
  },
  createOnce(context) {
    return {
      MemberExpression: (node) => checkMember(node, context, readOptions(context)),
      ImportDeclaration: (node) => checkImport(node, context, readOptions(context)),
      CallExpression: (node) => {
        checkCall(node, context)
        checkDiscardedRun(node, context)
      },
    }
  },
}
