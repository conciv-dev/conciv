import {matchesGlob} from 'node:path'
import {isTestFile, repoPath} from './file-place.js'
import {isIdentifier, resolveDefinition} from './ast-walk.js'

const PARSE_NAMES = ['parse', 'safeParse']
const SCHEMA_NAME = /Schema$/
const ZOD_SOURCE = /^zod(?:\/|$)/
const FILE_START = {line: 1, column: 0}

function isZodImport(definition) {
  return definition.type === 'ImportBinding' && ZOD_SOURCE.test(definition.parent.source.value)
}

function isZodLocal(definition, sourceCode, seen) {
  return definition.type === 'Variable' && isZodExpression(definition.node.init, sourceCode, seen)
}

function isZodIdentifier(node, sourceCode, seen) {
  if (SCHEMA_NAME.test(node.name)) return true
  if (seen.has(node.name)) return false
  seen.add(node.name)
  const definition = resolveDefinition(node, sourceCode)
  if (definition === undefined) return false
  return isZodImport(definition) || isZodLocal(definition, sourceCode, seen)
}

function isZodMember(node, sourceCode, seen) {
  if (node.computed) return false
  if (isIdentifier(node.property) && SCHEMA_NAME.test(node.property.name)) return true
  return isZodExpression(node.object, sourceCode, seen)
}

function isZodExpression(node, sourceCode, seen) {
  if (node === undefined || node === null) return false
  if (node.type === 'ChainExpression') return isZodExpression(node.expression, sourceCode, seen)
  if (node.type === 'CallExpression') return isZodExpression(node.callee, sourceCode, seen)
  if (isIdentifier(node)) return isZodIdentifier(node, sourceCode, seen)
  return node.type === 'MemberExpression' && isZodMember(node, sourceCode, seen)
}

function readParseName(callee) {
  if (callee.type !== 'MemberExpression' || callee.computed || !isIdentifier(callee.property)) return undefined
  return PARSE_NAMES.includes(callee.property.name) ? callee.property.name : undefined
}

function readHandParse(node, sourceCode) {
  if (node.type !== 'CallExpression') return undefined
  const callee = node.callee.type === 'ChainExpression' ? node.callee.expression : node.callee
  const name = readParseName(callee)
  if (name === undefined) return undefined
  return isZodExpression(callee.object, sourceCode, new Set()) ? name : undefined
}

function findEntry(context, key) {
  const place = repoPath(context)
  return (context.options[0]?.[key] ?? []).find((entry) => matchesGlob(place, entry.file))
}

function visitCall(node, context) {
  if (isTestFile(context.filename)) return false
  const name = readHandParse(node, context.sourceCode)
  if (name === undefined) return false
  if (findEntry(context, 'allow') !== undefined) return false
  if (findEntry(context, 'pending') !== undefined) return true
  context.report({node, messageId: 'handParse', data: {name}})
  return false
}

function checkFileEnd(context, held) {
  if (isTestFile(context.filename)) return
  const pending = findEntry(context, 'pending')
  if (pending === undefined) return
  if (findEntry(context, 'allow') !== undefined) {
    context.report({loc: FILE_START, messageId: 'bothValves'})
    return
  }
  if (held === pending.sites) return
  context.report({loc: FILE_START, messageId: 'pendingCount', data: {held, listed: pending.sites}})
}

const PLACE_PROPERTIES = {file: {type: 'string'}, reason: {type: 'string'}}

export default {
  meta: {
    type: 'problem',
    messages: {
      handParse:
        "`.{{name}}` narrows a value this code was handed untyped, and hands back a deep copy of every array and object in it, once per render. Give the schema to whatever already parses at this boundary — `.input(...)` on the rpc method, `validateSearch` on the route, the form validator — or carry the type from its producer, widening the producer with a generic where it hands out `unknown`. Where the value really does enter the widget on this line (IndexedDB, localStorage, postMessage, a JSON string inside a tool result), parse it once at the read, pass the parsed value inward, and list that directory in this rule's `allow` with the boundary it names. A site whose fix waits on a wire that does not exist yet goes in `pending` instead, which counts it rather than forgiving it.",
      bothValves:
        "This file is listed in both this rule's `allow` and its `pending`, which say opposite things: `allow` says the parse is permanently right where it stands and silences it, `pending` says the site is blocked on a wire that does not exist yet and counts it. `allow` would win and the count would never be checked against anything, so pick one: a file holding sites of both kinds goes in `pending`, whose reason names which line is which.",
      pendingCount:
        "This file holds {{held}} hand-parse sites and this rule's `pending` option says {{listed}}. A pending site is not correct, it is blocked on a wire that does not exist yet, so the rule holds the count: a new `.parse` or `.safeParse` here raises it and belongs somewhere the rule can see it, and a site that finally got its wire lowers it, which is the number to edit once that fix lands. A site that is permanently right where it stands belongs in `allow`, not here.",
    },
    schema: [
      {
        type: 'object',
        properties: {
          allow: {
            type: 'array',
            items: {
              type: 'object',
              properties: PLACE_PROPERTIES,
              required: ['file', 'reason'],
              additionalProperties: false,
            },
          },
          pending: {
            type: 'array',
            items: {
              type: 'object',
              properties: {...PLACE_PROPERTIES, sites: {type: 'integer', minimum: 1}},
              required: ['file', 'reason', 'sites'],
              additionalProperties: false,
            },
          },
        },
        additionalProperties: false,
      },
    ],
  },
  createOnce(context) {
    let held = 0
    return {
      Program() {
        held = 0
      },
      CallExpression(node) {
        if (visitCall(node, context)) held += 1
      },
      'Program:exit'() {
        checkFileEnd(context, held)
      },
    }
  },
}
