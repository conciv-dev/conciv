import {Rpc} from '@conciv/backend-plugin-api/effect'
import {OverlaySchema} from '@internal/overlay'
import {z} from 'zod'
import {VariantKeepInputSchema, VariantKeepOutputSchema} from './contracts/tools.js'

const PreviewEventSchema = z.strictObject({
  sessionId: z.string().min(1),
  overlay: OverlaySchema,
  warnings: z.strictObject({a11y: z.array(z.string()), sensitive: z.array(z.string())}),
})

export const VariantRpc = Rpc.define({
  id: 'variant',
  methods: {
    keep: {input: VariantKeepInputSchema, output: VariantKeepOutputSchema},
  },
  events: {
    preview: {schema: PreviewEventSchema},
  },
})
