import {readFileSync} from 'node:fs'
import {join, matchesGlob} from 'node:path'
import {repoPath} from './file-place.js'

const COLOR_LITERAL = /(?<![\w/])#[0-9a-f]{3,8}\b(?![\w-])|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color-mix)\(/i
const TOKEN_NAME = /--(chat-[a-z0-9-]+)/g
const DECLARED_NAME = /--(chat-[a-z0-9-]+)\s*:/g
const MODULE_SOURCE_PARENTS = [
  'ImportDeclaration',
  'ExportNamedDeclaration',
  'ExportAllDeclaration',
  'ImportExpression',
]

function readDeclaredNames(paths) {
  return new Set(
    paths.flatMap((path) => Array.from(readFileSync(path, 'utf8').matchAll(DECLARED_NAME), (match) => match[1])),
  )
}

function isModuleSource(node) {
  return MODULE_SOURCE_PARENTS.includes(node.parent?.type) && node.parent.source === node
}

function allowEntries(filename, allow) {
  return allow.filter((entry) => matchesGlob(filename, entry.file))
}

function readSettings(context, knownByTokenFiles) {
  const options = context.options[0] ?? {}
  const paths = options.tokens.map((token) => join(context.cwd, token))
  const key = paths.join('\n')
  if (!knownByTokenFiles.has(key)) knownByTokenFiles.set(key, readDeclaredNames(paths))
  return {
    known: knownByTokenFiles.get(key),
    allow: allowEntries(repoPath(context), options.allow ?? []),
  }
}

function check(context, node, text, settings) {
  const allowed = settings.allow.some((entry) => entry.text === undefined || text.includes(entry.text))
  const literal = allowed ? null : COLOR_LITERAL.exec(text)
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
          tokens: {type: 'array', items: {type: 'string'}, minItems: 1},
          allow: {
            type: 'array',
            items: {
              type: 'object',
              properties: {file: {type: 'string'}, reason: {type: 'string'}, text: {type: 'string'}},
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
    const knownByTokenFiles = new Map()
    return {
      Literal(node) {
        if (typeof node.value === 'string' && !isModuleSource(node))
          check(context, node, node.value, readSettings(context, knownByTokenFiles))
      },
      TemplateElement(node) {
        check(context, node, node.value.cooked ?? node.value.raw, readSettings(context, knownByTokenFiles))
      },
    }
  },
}
