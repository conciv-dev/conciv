import {matchesGlob} from 'node:path'
import {isTestFile, repoPath} from './file-place.js'
import {isIdentifier, resolveDefinition} from './ast-walk.js'

const PARSE_NAMES = ['parse', 'safeParse']
const SCHEMA_NAME = /Schema$/
const ZOD_SOURCE = /^zod(?:\/|$)/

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

function isAllowedPlace(context) {
  const place = repoPath(context)
  const allow = context.options[0]?.allow ?? []
  return allow.some((entry) => matchesGlob(place, entry.file))
}

function checkCall(node, context) {
  if (isTestFile(context.filename)) return
  const callee = node.callee.type === 'ChainExpression' ? node.callee.expression : node.callee
  const name = readParseName(callee)
  if (name === undefined) return
  if (!isZodExpression(callee.object, context.sourceCode, new Set())) return
  if (isAllowedPlace(context)) return
  context.report({node, messageId: 'handParse', data: {name}})
}

export default {
  meta: {
    type: 'problem',
    messages: {
      handParse:
        "`.{{name}}` narrows a value this code was handed untyped, and hands back a deep copy of every array and object in it, once per render. Give the schema to whatever already parses at this boundary — `.input(...)` on the rpc method, `validateSearch` on the route, the form validator — or carry the type from its producer, widening the producer with a generic where it hands out `unknown`. Where the value really does enter the widget on this line (IndexedDB, localStorage, postMessage, a JSON string inside a tool result), parse it once at the read, pass the parsed value inward, and list that directory in this rule's `allow` with the boundary it names.",
    },
    schema: [
      {
        type: 'object',
        properties: {
          allow: {
            type: 'array',
            items: {
              type: 'object',
              properties: {file: {type: 'string'}, reason: {type: 'string'}},
              required: ['file', 'reason'],
              additionalProperties: false,
            },
          },
        },
        additionalProperties: false,
      },
    ],
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        checkCall(node, context)
      },
    }
  },
}
