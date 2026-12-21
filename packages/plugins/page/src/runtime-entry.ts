import {instrument} from 'bippy'
import {recordPageHooks} from '@conciv/frontend-plugin-api/page-hooks'

recordPageHooks('conciv.page', () => void instrument({}))
