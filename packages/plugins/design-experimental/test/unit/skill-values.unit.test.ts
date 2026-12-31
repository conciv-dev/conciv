import {z} from 'zod'
import {describe, expect, it} from 'vitest'
import {globSync, readFileSync} from 'node:fs'
import {HintSchema} from '../../src/hints/hint.js'
import {DOCUMENT_SOURCES} from '../../src/model/tree.js'
import {StatedRowSchema} from '../../src/tools/stated.js'
import {listedCatalog} from '../../src/components/rank.js'
import {readRanking} from '../../src/components/ranking.js'
import {paged, StoredRowSchemas} from '../../src/model/row.js'
import {QueryOutputSchema} from '../../src/tools/design-query.js'
import {ComponentCatalogSchema} from '../../src/model/component.js'
import {RefusedWhySchema, StandingSchema} from '../../src/model/mapping.js'
import {CheckInputSchema, CheckOutputSchema, GetInputSchema, GetOutputSchema} from '../../src/tools/schemas.js'

describe('the design skill', () => {
  it('documents the fields and values the instrument can answer', () => {
    function branches(schema: z.core.JSONSchema.JSONSchema) {
      return [...(schema.oneOf ?? []), ...(schema.anyOf ?? []), ...(schema.allOf ?? []), schema.items ?? []].flat()
    }

    function schemaFields(tools: Record<string, z.ZodType>) {
      const fields = new Map<string, Set<string>>()
      function visit(schema: z.core.JSONSchema._JSONSchema, path: string) {
        if (typeof schema === 'boolean') return
        const values = fields.get(path) ?? new Set<string>()
        for (const value of schema.enum ?? [schema.const]) if (typeof value === 'string') values.add(value)
        fields.set(path, values)
        for (const [key, child] of Object.entries(schema.properties ?? {})) visit(child, `${path}.${key}`)
        for (const branch of branches(schema)) visit(branch, path)
      }
      for (const [tool, schema] of Object.entries(tools)) {
        visit(z.toJSONSchema(schema), tool)
        fields.delete(tool)
      }
      return fields
    }

    function indexedFields(markdown: string) {
      const records = Object.groupBy([...markdown.matchAll(/^- \*\*(\w+)\*\*.*? — (.+)$/gm)], (match) => match[1] ?? '')
      const fields = new Set<string>()
      const choices = new Map<string, Set<string>>()
      function expand(record: string, path: string) {
        const rows = records[record]
        if (!rows) throw new Error(`Missing ${record} at ${path}`)
        const body = rows.map((row) => row[2]).join(', ')
        for (const [, base, field, nested, words] of body.matchAll(
          /\*\*(\w+)\*\*|`(\w+)`(?: \(([A-Z]\w*)\))?(?: \[([^\]]+)\])?/g,
        )) {
          if (base) expand(base, path)
          if (!field) continue
          const child = `${path}.${field}`
          fields.add(child)
          if (nested) expand(nested, child)
          if (words) choices.set(child, new Set(words.split(' | ')))
        }
      }
      for (const tool of ['Check', 'Get']) expand(tool, tool)
      return {fields, choices}
    }

    function references(fields: Map<string, Set<string>>) {
      const known = new Set<string>()
      for (const [path, values] of fields) {
        for (const value of values) known.add(value)
        for (const [, suffix] of path.matchAll(/\.(?=(.+)$)/g)) if (suffix) known.add(suffix)
      }
      return known
    }

    function checkProse(documents: Record<string, string>, fields: Map<string, Set<string>>) {
      const other = schemaFields({
        other: z.object({
          ...StoredRowSchemas,
          stated: StatedRowSchema,
          reasonDetail: StandingSchema,
          components: ComponentCatalogSchema,
        }),
      })
      const known = new Set([
        ...references(fields),
        ...references(other),
        ...Object.keys(CheckInputSchema.shape),
        ...Object.keys(GetInputSchema.shape),
        ...'unauthorized authorize root conciv null low high boundVariables figma nowrap normal div svg'.split(' '),
      ])
      const queryWords = new Set(
        'results fomKey sweep eccentricity extent terms.extent terms.structure terms.geometry terms.color opens refusedLocal'.split(
          ' ',
        ),
      )
      const unknown = []
      for (const [file, doc] of Object.entries(documents)) {
        const names = file === 'rows' ? known.union(queryWords) : known
        const prose = doc.replace(/^```[\s\S]*?^```/gm, (block) => block.replace(/[^\n]/g, ' '))
        const mentions = [
          ...doc.matchAll(/`([a-z][a-zA-Z0-9]*(?:\[\])?(?:\.\w+(?:\[\])?)*)(?=:|`)/g),
          ...prose.matchAll(/(?<![\w`/])([a-z]\w+(?:\[\])?(?:\.(?!md\b)[a-z]\w*)+)/g),
        ]
        expect(mentions.length, file).toBeGreaterThanOrEqual(120)
        for (const match of mentions) {
          const name = match[1]
            ?.replaceAll('[]', '')
            .replace(/^(got|checked)\./, '')
            .replace(/\.length$/, '')
          if (name && !names.has(name)) unknown.push(`${file}:${doc.slice(0, match.index).split('\n').length} ${name}`)
        }
        for (const [, tool, path] of doc.matchAll(/\b(got|checked)\.([\w.]+)/g)) {
          const key = path?.replace(/\.length$/, '')
          expect(fields.has(`${tool === 'got' ? 'Get' : 'Check'}.${key}`), `${file} ${tool}.${path}`).toBe(true)
        }
      }
      expect(unknown).toEqual([])
    }

    const quotes = (text: string, pattern: RegExp) => Array.from(text.matchAll(pattern), (match) => match[1] ?? '')

    function definitions(text: string, field: string) {
      const after = text.slice(text.indexOf(`\`${field}\``))
      const list = after.split('\n\n').find((block) => /^(?:-|\d+\.) `/.test(block))
      return quotes(list ?? '', /^(?:-|\d+\.) `([^`]+)`/gm)
    }

    function table(text: string, field: string) {
      const body = text.split(`| ${field} `)[1]?.split('\n\n')[0] ?? ''
      return quotes(body, /^\| `([^`]+)`/gm)
    }

    const read = (file: string) => readFileSync(file, 'utf8')
    const markdown = globSync('skills/design/**/*.md').map(read).join('\n\n')
    const skill = read('skills/design/SKILL.md')
    const check = read('skills/design/references/check-answer.md')
    const rows = read('skills/design/references/rows.md')
    const absences = read('skills/design/references/absences.md')
    const [query, components] = read('skills/design/references/querying.md').split('## external_design_components')

    function checkRows(section: string | undefined, field: string, answer: unknown) {
      expect(section).toContain(`\`${field}\``)
      expect(answer).toHaveProperty(field, [])
    }

    const page = paged({results: [], limit: 1, cursor: undefined, unevaluable: []})
    const catalog = listedCatalog({
      modules: [],
      marks: {},
      ranking: readRanking({}),
      reading: {source: 'declared', declared: []},
      limit: 1,
    })
    const obtain = {state: 'unknown', reason: 'No component source could be established.'}
    checkRows(query, 'results', QueryOutputSchema.parse(page))
    checkRows(components, 'components', ComponentCatalogSchema.parse({...catalog, obtain}))

    const fields = schemaFields({Check: CheckOutputSchema, Get: GetOutputSchema})
    const documented = indexedFields(check + '\n' + absences)
    const paths = new Set(fields.keys())
    expect(documented.fields.size).toBeGreaterThanOrEqual(2000)
    checkProse({check, absences, skill, rows}, fields)
    expect(documented.fields.difference(paths)).toEqual(new Set())
    expect(paths.difference(documented.fields)).toEqual(new Set())
    const headings = quotes(check, /^## (.+)$/gm).flatMap((heading) => quotes(heading, /`(\w+)`/g))
    expect(new Set(headings)).toEqual(new Set(Object.keys(CheckOutputSchema.shape)))

    function checkHints() {
      const hints = new Map(
        Array.from(check.matchAll(/^- \*\*Hint\*\* \(`([^`]+)`\) — (.+)$/gm), (m) => [m[1], m[2] ?? '']),
      )
      expect(new Set(hints.keys())).toEqual(fields.get('Check.departures.kind'))
      const candidates = quotes(absences, /^\| `intervals\[\]\.hints`(.+)$/gm)
      const examples = quotes(candidates.join(), /`([a-z]+)`/g)
      expect(examples.length).toBeGreaterThanOrEqual(4)
      for (const kind of examples) expect(hints.has(kind), kind).toBe(true)
      const shared = quotes(check, /^- \*\*Hint\*\* — (.+)$/gm).join()
      for (const hint of HintSchema.options) {
        const kind = hint.shape.kind.value
        const common = kind === 'setup' ? '' : shared
        const names = quotes(common + hints.get(kind), /`(\w+)`/g)
        expect(new Set(names), kind).toEqual(new Set(Object.keys(hint.shape)))
      }
    }

    checkHints()
    expect(documented.choices.size).toBeGreaterThanOrEqual(218)
    for (const [path, values] of documented.choices) expect(values, path).toEqual(fields.get(path))

    const pixels = check.split('`readings[].seen[].pixels`')[1]?.split('\n\n')[0] ?? ''
    const snippets = (text: string) => [...text.replaceAll('[]', '').matchAll(/\b([\w.]+)['"]?\s*:\s*(['"])(.*?)\2/g)]
    const all = snippets(markdown)
    const examples = snippets([skill, absences, check].join('\n'))
    function checkPathsInExamples() {
      for (const [, field, , value] of examples) {
        if (!field?.includes('.')) continue
        const options = fields.get(`Check.${field}`) ?? fields.get(`Get.${field}`)
        if (options?.size) expect(options, field).toContain(value)
      }
    }
    checkPathsInExamples()
    const sources = new Set(Object.values(DOCUMENT_SOURCES))
    const refusals = new Set(RefusedWhySchema.options)
    const failures = absences.split('Its values are ')[1]?.split('\n')[0] ?? ''
    const reach = quotes(absences, /(?:reaches by |\. )`([\w-]+)`(?:, which is this call| is the\s+one other answer)/g)
    const supplement = quotes(absences, /`supplement` always reads `([^`]+)`/g)
    const roles = quotes(skill.split('the `role` (')[1]?.split(')')[0] ?? '', /`([^`]+)`/g)
    const verdicts = [...definitions(skill, 'verdict'), ...definitions(check, 'verdict')]

    function checkVocabulary() {
      for (const {field, allowed, floor, list, samples, source = examples} of [
        {
          field: 'designSource',
          allowed: sources,
          floor: 5,
          source: all,
          samples: quotes(markdown, /\bdesignSource`\s+(?:is|answers)\s+`([^`]+)`/g),
        },
        {field: 'verdict', allowed: fields.get('Check.verdict'), floor: 10, source: all, list: verdicts},
        {field: 'refusedWhy', allowed: refusals, floor: 8, source: all, list: definitions(rows, 'refusedWhy')},
        {
          field: 'suspect',
          allowed: fields.get('Check.departures.suspect'),
          floor: 7,
          source: all,
          list: definitions(check, 'departures[].suspect'),
        },
        {
          field: 'saw',
          allowed: fields.get('Check.readings.seen.pixels.saw'),
          floor: 4,
          source: all,
          samples: quotes(pixels, /`([^`]+)`/g),
        },
        {field: 'how', allowed: fields.get('Get.unread.how'), floor: 8, list: definitions(absences, 'unread.how')},
        {field: 'says', allowed: fields.get('Check.unexplained.says'), floor: 5, list: definitions(check, 'says')},
        {
          field: 'declared.says',
          allowed: fields.get('Get.declared.says'),
          floor: 5,
          list: definitions(absences, 'declared'),
        },
        {field: 'failed', allowed: fields.get('Get.declared.failed'), floor: 6, list: quotes(failures, /`([^`]+)`/g)},
        {field: 'served.read', allowed: fields.get('Get.served.read'), floor: 3, list: table(absences, 'read')},
        {field: 'read', allowed: fields.get('Get.served.read'), floor: 4},
        {field: 'pairing.read', allowed: fields.get('Check.pairing.read'), floor: 4},
        {field: 'unsent.reach', allowed: fields.get('Get.unsent.reach'), floor: 2, samples: reach},
        {field: 'supplement.read', allowed: fields.get('Get.served.supplement.read'), floor: 1, samples: supplement},
        {field: 'state', allowed: fields.get('Get.accounted.state'), floor: 5, list: table(absences, 'state')},
        {field: 'role', allowed: fields.get('Get.accounted.role'), floor: 5, list: roles},
        {field: 'model', allowed: fields.get('Check.region.model'), floor: 1},
        {field: 'justify', allowed: fields.get('Check.departures.justify'), floor: 1},
      ]) {
        if (list) expect(new Set(list), field).toEqual(allowed)
        const found = [
          ...(list ?? samples ?? []),
          ...source
            .filter((match) => match[1] === field || (field === 'designSource' && match[1]?.endsWith('.designSource')))
            .map((match) => match[3]),
        ]
        expect(found.length, field).toBeGreaterThanOrEqual(floor)
        for (const value of found) expect(allowed, field).toContain(value)
      }
    }
    checkVocabulary()
  })
})
