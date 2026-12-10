import {readFileSync} from 'node:fs'
import {join, matchesGlob} from 'node:path'

const COLOR_LITERAL = /#[0-9a-f]{3,8}\b(?![\w-])|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color-mix)\(/i
const TOKEN_NAME = /--(chat-[a-z0-9-]+)/g
const DECLARED_NAME = /--(chat-[a-z0-9-]+)\s*:/g

function readDeclaredNames(path) {
  return new Set(Array.from(readFileSync(path, 'utf8').matchAll(DECLARED_NAME), (match) => match[1]))
}

function isAllowed(filename, allow) {
  return allow.some((entry) => matchesGlob(filename, `**/${entry.file}`))
}

function readSettings(context, knownByPath) {
  const options = context.options[0] ?? {}
  const path = join(context.cwd, options.tokens)
  if (!knownByPath.has(path)) knownByPath.set(path, readDeclaredNames(path))
  return {known: knownByPath.get(path), allowed: isAllowed(context.filename, options.allow ?? [])}
}

function check(context, node, text, settings) {
  const literal = settings.allowed ? null : COLOR_LITERAL.exec(text)
  if (literal) context.report({node, messageId: 'colorLiteral', data: {literal: literal[0]}})
  for (const match of text.matchAll(TOKEN_NAME)) {
    if (!settings.known.has(match[1])) context.report({node, messageId: 'unknownToken', data: {name: match[1]}})
  }
}

export default {
  meta: {
    type: 'problem',
    messages: {
      colorLiteral: '`{{literal}}` is a color literal: use a color token from the closed set.',
      unknownToken: '--{{name}} is not a token; ask the maintainer before adding a token.',
    },
    schema: [
      {
        type: 'object',
        properties: {
          tokens: {type: 'string'},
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
        required: ['tokens'],
        additionalProperties: false,
      },
    ],
  },
  createOnce(context) {
    const knownByPath = new Map()
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(context, node, node.value, readSettings(context, knownByPath))
      },
      TemplateElement(node) {
        check(context, node, node.value.cooked ?? node.value.raw, readSettings(context, knownByPath))
      },
    }
  },
}
