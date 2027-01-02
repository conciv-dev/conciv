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
  if (findEntry(context, 'counted') !== undefined) return true
  context.report({node, messageId: 'handParse', data: {name}})
  return false
}

function checkFileEnd(context, held) {
  if (isTestFile(context.filename)) return
  const counted = findEntry(context, 'counted')
  if (counted === undefined) return
  if (held === counted.sites) return
  context.report({loc: FILE_START, messageId: 'countChanged', data: {held, listed: counted.sites}})
}

const PLACE_PROPERTIES = {file: {type: 'string'}, reason: {type: 'string'}}

export default {
  meta: {
    type: 'problem',
    messages: {
      handParse:
        "`.{{name}}` narrows a value this code was handed untyped, and hands back a deep copy of every array and object in it, once per render. Give the schema to whatever already parses at this boundary — `.input(...)` on the rpc method, `validateSearch` on the route, the form validator — or carry the type from its producer, widening the producer with a generic where it hands out `unknown`. Two kinds of site belong in this rule's `counted`, with the number its file holds. One is validation that is RIGHT where it stands: the value really does arrive from outside on this line — IndexedDB, localStorage, an environment variable, a config file, a query parameter, a payload another vendor's tool produced — and something has to check it. That is not debt and it is not going anywhere. The other is a site whose fix waits on a wire that does not exist yet. Both are silenced and both are counted, because a rule cannot tell them apart; the entry's reason says which it is. There is no list that silences a file without counting it.",
      countChanged:
        "This file holds {{held}} hand-parse sites and this rule's `counted` option says {{listed}}. Every listed file is pinned: a new `.parse` or `.safeParse` here raises the number and fails, and a site that was fixed lowers it, which is the number to edit in the same change. Listing a file buys silence for the sites that are there, never for the next one.",
    },
    schema: [
      {
        type: 'object',
        properties: {
          counted: {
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
