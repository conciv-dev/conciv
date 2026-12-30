import {instrument} from 'bippy'

if (typeof window !== 'undefined') {
  try {
    instrument({})
  } catch (cause) {
    reportError(new Error('The React DevTools hook is unavailable.', {cause}))
  }
}
