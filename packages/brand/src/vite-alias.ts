import {fileURLToPath} from 'node:url'

export const brandAssetsAlias = {
  find: '@brand-assets',
  replacement: fileURLToPath(new URL('../assets', import.meta.url)),
}
