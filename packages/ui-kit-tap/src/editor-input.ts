function createEditorInput() {
  const input: {event: Event | undefined} = {event: undefined}
  const note = (_view: unknown, event: Event) => {
    input.event = event
    return false
  }
  return {
    handleDOMEvents: {beforeinput: note, paste: note, drop: note, cut: note},
    hold(event: Event) {
      input.event = event
    },
    take() {
      const event = input.event
      input.event = undefined
      return event
    },
    forget() {
      input.event = undefined
    },
  }
}

export {createEditorInput}
