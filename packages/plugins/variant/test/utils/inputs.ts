import {HIDE_BANNER_HASH} from './overlay-sources.js'

export const ATTRIBUTION = {promptLines: [7, 7], file: 'src/overlay.ts', lines: [3, 3], direction: 'prompt_to_code'}

export const REVERSED_ATTRIBUTION = {...ATTRIBUTION, promptLines: [3, 1]}

export const KEEP_INPUT = {
  promptEventId: '01HZX3Q8R5V7M2N4P6K9D0E1FG',
  overlayHash: HIDE_BANNER_HASH,
  specSha256: 'b'.repeat(64),
  keepReceipt: 'receipt-1',
}

export const FOUR_TOOLS = ['overlay_preview', 'page_query', 'spec_context', 'spec_record']
