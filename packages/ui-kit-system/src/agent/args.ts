type Issue = {readonly message: string}

type Checked = {readonly value: unknown; readonly issues?: undefined} | {readonly issues: ReadonlyArray<Issue>}

type ArgsSchema = {
  readonly '~standard': {
    readonly version: 1
    readonly vendor: string
    readonly validate: (value: unknown) => Checked | Promise<Checked>
    readonly jsonSchema?: {readonly input: (options: {readonly target: 'draft-2020-12'}) => Record<string, unknown>}
  }
}

type Refused = {readonly expected: string; readonly value?: undefined}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function shapeText(node: unknown): string {
  if (!isRecord(node)) {
    return 'a value'
  }
  if (Array.isArray(node.enum)) {
    return node.enum.map((value) => JSON.stringify(value) ?? 'a value').join(' | ')
  }
  if ('const' in node) {
    return JSON.stringify(node.const) ?? 'a value'
  }
  const branches = node.anyOf ?? node.oneOf
  if (Array.isArray(branches)) {
    return branches.map(shapeText).join(' | ')
  }
  if (node.type === 'object') {
    const fields = isRecord(node.properties) ? Object.entries(node.properties) : []
    return `{${fields.map(([key, field]) => `${key}: ${shapeText(field)}`).join(', ')}}`
  }
  if (node.type === 'array') {
    return `[${shapeText(node.items)}]`
  }
  return typeof node.type === 'string' ? node.type : 'a value'
}

function shapeOf(schema: ArgsSchema): string | undefined {
  const read = schema['~standard'].jsonSchema?.input
  if (!read) {
    return undefined
  }
  try {
    return shapeText(read({target: 'draft-2020-12'}))
  } catch {
    return undefined
  }
}

async function checkArgs(schema: ArgsSchema, value: unknown): Promise<{value: unknown} | Refused> {
  const checked = await schema['~standard'].validate(value)
  if (!checked.issues) {
    return {value: checked.value}
  }
  const said = checked.issues
    .map((issue) => issue.message)
    .filter(Boolean)
    .join(', ')
  return {expected: shapeOf(schema) ?? (said || 'another shape')}
}

export {type ArgsSchema, checkArgs, shapeOf}
