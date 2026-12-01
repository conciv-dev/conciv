import {
  OverlayPreviewInputSchema,
  OverlayPreviewOutputSchema,
  PageQueryInputSchema,
  PageQueryOutputSchema,
  VariantKeepInputSchema,
  VariantKeepOutputSchema,
} from '../../src/contracts/tools.js'

export const toolSchemas = {
  'overlay_preview.input': OverlayPreviewInputSchema,
  'overlay_preview.output': OverlayPreviewOutputSchema,
  'page_query.input': PageQueryInputSchema,
  'page_query.output': PageQueryOutputSchema,
  'variant.keep.input': VariantKeepInputSchema,
  'variant.keep.output': VariantKeepOutputSchema,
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
