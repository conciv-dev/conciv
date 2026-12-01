type CsvState = {records: string[][]; record: string[]; field: string; quoted: boolean; wasQuoted: boolean}

export type CsvResult = {ok: true; records: string[][]} | {ok: false; error: string}

function endField(state: CsvState): void {
  state.record.push(state.field)
  state.field = ''
  state.wasQuoted = false
}

function endRecord(state: CsvState): void {
  endField(state)
  const blank = state.record.length === 1 && state.record[0] === '' && !state.wasQuoted
  if (!blank) state.records.push(state.record)
  state.record = []
}

function readQuoted(state: CsvState, text: string, index: number): number {
  const char = text.charAt(index)
  if (char !== '"') state.field += char
  else if (text.charAt(index + 1) === '"') {
    state.field += '"'
    return index + 1
  } else state.quoted = false
  return index
}

function readPlain(state: CsvState, text: string, index: number): number {
  const char = text.charAt(index)
  if (char === '"' && state.field === '') {
    state.quoted = true
    state.wasQuoted = true
  } else if (char === ',') endField(state)
  else if (char === '\n' || char === '\r') {
    endRecord(state)
    return char === '\r' && text.charAt(index + 1) === '\n' ? index + 1 : index
  } else state.field += char
  return index
}

export function parseCsv(input: string): CsvResult {
  const text = input.startsWith('\uFEFF') ? input.slice(1) : input
  const state: CsvState = {records: [], record: [], field: '', quoted: false, wasQuoted: false}
  for (let index = 0; index < text.length; index++) {
    index = state.quoted ? readQuoted(state, text, index) : readPlain(state, text, index)
  }
  if (state.quoted) return {ok: false, error: 'unterminated quoted field'}
  if (state.field !== '' || state.record.length > 0 || state.wasQuoted) endRecord(state)
  return {ok: true, records: state.records}
}

function escapeField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

export function formatCsv(records: readonly (readonly string[])[]): string {
  return `${records.map((record) => record.map(escapeField).join(',')).join('\n')}\n`
}
