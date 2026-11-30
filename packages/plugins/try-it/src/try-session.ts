import {Contract} from '@conciv/frontend-plugin-api'

export type TrySession = {readonly start: () => Promise<{readonly token: string}>}

export const TrySession = Contract.define<TrySession, 'try-session'>('try-session')
