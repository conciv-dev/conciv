import {resolveFocusPosition, type Editor, type FocusPosition} from '@tiptap/core'

export function focusEditor(editor: Editor, position: FocusPosition = null): void {
  if (editor.isDestroyed) return
  const selection = resolveFocusPosition(editor.state.doc, position)
  if (selection !== null && !editor.state.selection.eq(selection))
    editor.view.dispatch(editor.state.tr.setSelection(selection))
  editor.view.focus()
}
