import {COMPILE_MAX_ERRORS, type CompileError, type CompileOptions, type CompileResult} from './compile-types.js'
import {hashOverlay} from './canonical.js'
import {extractOverlayValue} from './extract.js'
import {checkSensitiveTargets, findLandmarkWarnings} from './guard.js'
import {indexPath, keyPath, ROOT_PATH} from './paths.js'
import {findUnsafeInsertions} from './safe-html.js'
import {OverlaySchema} from './schema.js'

type SchemaIssue = {code: string; message: string; path: PropertyKey[]}

const SIZE_MESSAGE = / exceeds \d+ bytes$/

function formatIssuePath(path: PropertyKey[]): string {
  return path.reduce<string>((text, segment) => {
    if (typeof segment === 'number') return indexPath(text, segment)
    return keyPath(text, String(segment))
  }, ROOT_PATH)
}

function describeIssue(issue: SchemaIssue): CompileError {
  const isSize = issue.code === 'too_big' || (issue.code === 'custom' && SIZE_MESSAGE.test(issue.message))
  return {path: formatIssuePath(issue.path), code: isSize ? 'size' : 'schema', message: issue.message}
}

export function compileOverlaySource(source: string, opts: CompileOptions = {}): CompileResult {
  const extracted = extractOverlayValue(source)
  if (!extracted.ok) return extracted
  const parsed = OverlaySchema.safeParse(extracted.value)
  if (!parsed.success) return {ok: false, errors: parsed.error.issues.slice(0, COMPILE_MAX_ERRORS).map(describeIssue)}
  const overlay = parsed.data
  const guard = checkSensitiveTargets(overlay, opts.capture)
  const errors = [...findUnsafeInsertions(overlay), ...guard.errors]
  if (errors.length > 0) return {ok: false, errors: errors.slice(0, COMPILE_MAX_ERRORS)}
  return {
    ok: true,
    overlay,
    overlayHash: hashOverlay(overlay),
    warnings: {a11y: findLandmarkWarnings(overlay), sensitive: guard.warnings},
  }
}
