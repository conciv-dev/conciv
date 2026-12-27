import type {JSX} from 'solid-js'
import {
  SolidCodeBlock,
  SolidCodeStream,
  SolidFileDiff,
  type FileDiffOptions,
  type FileOptions,
} from '@conciv/solid-diffs'
import {FILE_HEADER_CSS} from '../primitives/tool-presentation.js'
import {codeTheme} from '../../theme/code-theme.js'
import {cn} from '@conciv/ui-kit-system'

type CodeFile = {name: string; lang?: string; contents: string}

const STREAM_HOST_FONT = '*:font-inherit-all'

const STREAM_PLAIN_TEXT = 'not-prose whitespace-pre-wrap margin-reset py-$diffs-gap-block px-1ch'

function codeOptions(view: {wrap: boolean; lineNumbers: boolean}): FileOptions<undefined, undefined> {
  return {
    theme: codeTheme(),
    themeType: 'system',
    disableFileHeader: true,
    disableLineNumbers: !view.lineNumbers,
    overflow: view.wrap ? 'wrap' : 'scroll',
  }
}

function diffOptions(): FileDiffOptions<undefined, undefined> {
  return {
    theme: codeTheme(),
    themeType: 'system',
    diffStyle: 'unified',
    overflow: 'wrap',
    unsafeCSS: FILE_HEADER_CSS,
  }
}

export function CodeView(props: {class: string; file: CodeFile; wrap: boolean; lineNumbers: boolean}): JSX.Element {
  return (
    <SolidCodeBlock
      class={props.class}
      options={codeOptions({wrap: props.wrap, lineNumbers: props.lineNumbers})}
      file={props.file}
    />
  )
}

export function CodeStreamView(props: {class: string; file: CodeFile}): JSX.Element {
  return (
    <SolidCodeStream
      class={cn(STREAM_HOST_FONT, props.class)}
      plainClass={cn(STREAM_PLAIN_TEXT, props.class)}
      options={codeOptions({wrap: true, lineNumbers: false})}
      file={props.file}
    />
  )
}

export function FileDiffView(props: {
  class: string
  oldFile: CodeFile
  newFile: CodeFile
  headerMetadata: JSX.Element
}): JSX.Element {
  return (
    <SolidFileDiff
      class={props.class}
      options={diffOptions()}
      oldFile={props.oldFile}
      newFile={props.newFile}
      headerMetadata={props.headerMetadata}
    />
  )
}
