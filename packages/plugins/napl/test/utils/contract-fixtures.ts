import {
  SpecContextInputSchema,
  SpecContextOutputSchema,
  SpecRecordInputSchema,
  SpecRecordOutputSchema,
} from '../../src/contracts/tools.js'

export const toolSchemas = {
  'spec_context.input': SpecContextInputSchema,
  'spec_context.output': SpecContextOutputSchema,
  'spec_record.input': SpecRecordInputSchema,
  'spec_record.output': SpecRecordOutputSchema,
}

type ToolFixture = {schema: keyof typeof toolSchemas; value: unknown}

export const validToolFixtures = import.meta.glob<ToolFixture>('../fixtures/i-10/valid/*.json', {
  eager: true,
  import: 'default',
})
export const invalidToolFixtures = import.meta.glob<ToolFixture>('../fixtures/i-10/invalid/*.json', {
  eager: true,
  import: 'default',
})
export const validPromptEvents = import.meta.glob<unknown>('../fixtures/i-09/valid/*.json', {
  eager: true,
  import: 'default',
})
export const invalidPromptEvents = import.meta.glob<unknown>('../fixtures/i-09/invalid/*.json', {
  eager: true,
  import: 'default',
})
