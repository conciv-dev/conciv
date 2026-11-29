export {SolidFileDiff, type SolidFileDiffProps} from './file-diff.js'
export {SolidCodeBlock, type SolidCodeBlockProps} from './code-block.js'
export {SolidPatchDiff, type SolidPatchDiffProps} from './patch-diff.js'
export {primeHighlightWorkerPool, type DiffsRenderOptions} from './worker-pool.js'
export {
  EXTENSION_TO_FILE_FORMAT,
  getFiletypeFromFileName,
  getResolvedOrResolveLanguage,
  registerCustomTheme,
} from '@pierre/diffs'
export type {CustomThemeLoader, FileContents, FileDiffOptions, FileOptions} from '@pierre/diffs'
