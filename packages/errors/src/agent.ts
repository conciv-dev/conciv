import {defineErrorCatalog} from 'evlog'

export const agentErrors = /* @__PURE__ */ defineErrorCatalog('agent', {
  MALFORMED: {
    status: 400,
    message: ({explanation}: {explanation: string}) => explanation,
    why: 'agent_act takes { "steps": [{ "ref": "…", "action": "…", "args": […] }] }, and this call has another shape.',
    fix: 'Send the call again in the shape the message names, every step in one call.',
  },
  CALLBACK_THREW: {
    status: 500,
    message: ({action, ref, error}: {action: string; ref: string; error: string}) =>
      `${action} on ${ref} didn't happen: the app's change callback threw "${error}".`,
    why: "The page's own code that runs when this component changes threw an error, so the app kept the value it had.",
    fix: 'Tell the person what the app said, then try another value or another way, or leave this step to them.',
  },
  OUTSIDE_CALL: {
    status: 409,
    message: ({action, ref}: {action: string; ref: string}) =>
      `${action} on ${ref} ran outside an agent call, so it didn't run.`,
    why: 'A widget step runs only inside the agent call that asked for it, so the engine can ask the person about it.',
    fix: 'Run the step again through agent_act.',
  },
  ENGINE_SILENT: {
    status: 503,
    message: ({action, ref}: {action: string; ref: string}) =>
      `The engine didn't answer about ${action} on ${ref}, so it didn't run.`,
    why: 'Before a widget step runs, the widget asks the engine whether it may, and that question got no answer.',
    fix: 'Check that the engine is running and the widget is connected, then run the step again.',
  },
  REF_AMBIGUOUS: {
    status: 409,
    message: ({ref, components, section}: {ref: string; components: string[]; section: string | undefined}) =>
      `"${ref}" names ${components.length} components: ${components.join(', ')}. Use a ref${section ? `, or put its section first, like "${section} > ${ref}"` : ''}. A page tells them apart with a word in one label the other lacks, like a verb or the row's name.`,
    why: 'The name in the step fits more than one component on the page, so the widget cannot tell which one the step means.',
    fix: 'Send the step again with the ref of one component, or with a name only that component has.',
  },
  OFF_LIMITS: {
    status: 403,
    message: ({ref}: {ref: string}) => `"${ref}" isn't available to agents here. Ask the person.`,
    why: 'The page marks the component this step names as off limits to agents.',
    fix: 'Ask the person to do this step themselves.',
  },
  NOT_FOUND: {
    status: 404,
    message: ({
      ref,
      labels,
      behind,
      over,
      buttons,
    }: {
      ref: string
      labels: string[]
      behind: string[]
      over: string | undefined
      buttons: string[]
    }) =>
      `No component "${ref}" on the page. Its labels: ${labels.join(', ') || 'none'}.${behind.length ? ` It may be behind one of these, which a step can open first: ${behind.join('; ')}.` : ''}${over ? ` ${over} is open over the rest of the page${buttons.length ? `, with the buttons ${buttons.join(', ')}` : ''}: finish it or close it before a step on what it covers.` : ''}`,
    why: 'No component the page shows now has the ref or the name the step gave.',
    fix: 'Pick a ref or a label the message lists, or open what the component is behind first.',
  },
  BUTTON_AMBIGUOUS: {
    status: 409,
    message: ({text, count, ref}: {text: string; count: number; ref: string}) =>
      `"${text}" names ${count} buttons in ${ref}. Use the whole text of one.`,
    why: 'The text in the press step is part of more than one button in this component.',
    fix: 'Send the step again with the whole text of the button you mean.',
  },
  NO_BUTTON: {
    status: 404,
    message: ({text, ref, buttons}: {text: string | undefined; ref: string; buttons: string[]}) =>
      `No button "${text}" in ${ref}. Buttons: ${buttons.join(', ') || 'none'}.`,
    why: 'No button in this component has the text the press step gave, even with the component opened.',
    fix: 'Press one of the buttons the message lists, by its text.',
  },
  PART_DISABLED: {
    status: 409,
    message: ({part, name}: {part: string; name: string}) => `"${part}" in ${name} is disabled now.`,
    why: 'The page disables the button or item the step names, so it does not take a change now.',
    fix: 'Do what the page needs before it enables this, or leave the step to the person.',
  },
  IN_SECTIONS: {
    status: 409,
    message: ({name, sections, last}: {name: string; sections: string[]; last: string | undefined}) =>
      `"${name}" is in ${sections.length} closed sections: ${sections.join(', ')}. Put the one you mean first, like "${last} > ${name}".`,
    why: 'A component with this name sits in more than one closed section, so the widget cannot tell which one to open.',
    fix: 'Send the step again with the section first, as the message shows.',
  },
  NOT_IN_SECTION: {
    status: 404,
    message: ({name, place}: {name: string; place: string}) =>
      `No "${name}" in a section or tab named like "${place}".`,
    why: 'The step named a section or tab before the component, and no section or tab with that name holds it.',
    fix: 'Send the step again with the name of the section or tab that holds it, or without a section.',
  },
  CANCELLED: {
    status: 409,
    message: ({action, ref}: {action: string; ref: string}) => `${action} on ${ref} was cancelled.`,
    why: 'The agent call that asked for this step was cancelled while the page was asking about it.',
    fix: 'Ask the person whether to run the step again.',
  },
  CALL_ENDED: {
    status: 409,
    message: ({action, ref, ended}: {action: string; ref: string; ended: 'gone' | 'stopped' | 'interrupted'}) =>
      `${action} on ${ref} didn't run: the call that asked for it ${ended === 'stopped' ? 'was stopped' : ended === 'gone' ? 'was already over' : 'ended'} while the page was asking the person about it, so nobody answered it. Sending the same steps again ends the same way until a person answers: tell them what the step does and ask them to make the change themselves.`,
    why: 'A step the page asks a person about runs only while the agent call that asked for it is open, and that call ended first.',
    fix: 'Tell the person what the step does and ask them to make the change themselves.',
  },
  UNANSWERED: {
    status: 408,
    message: ({action, ref, wait}: {action: string; ref: string; wait: number}) =>
      `No answer to ${action} on ${ref} in ${wait < 1000 ? `${wait} ms` : `${Math.round(wait / 1000)} seconds`}, so it didn't run. The page asks before an agent's step and nobody answered: tell the person what you could and couldn't do before trying again.`,
    why: "The page's checks on an agent's step got no answer in the time it waits, so the step did not run.",
    fix: "Tell the person what ran and what didn't, then send the step again once they are there.",
  },
  EXPECT_PRIVATE: {
    status: 403,
    message: ({name}: {name: string}) => `${name} is private, so expect can't check it.`,
    why: 'The page marks the value of this component as secret, so agents never read it, expect included.',
    fix: 'Ask the person whether the value is right.',
  },
  EXPECT_MISMATCH: {
    status: 409,
    message: ({name, held, expected}: {name: string; held: unknown; expected: unknown}) =>
      `${name} is ${JSON.stringify(held ?? null)}, not ${JSON.stringify(expected)}.`,
    why: 'expect compared the value the component holds with the value the step gave, and they differ.',
    fix: 'Read the value the message gives, then change the component or the expectation.',
  },
  COVERED: {
    status: 409,
    message: ({name, over}: {name: string; over: string | undefined}) =>
      `${name} is behind ${over ? `${over}, which is open` : 'what is open'}. Finish that or close it first.`,
    why: 'Something open over the page, as a dialog, makes the rest of the page inert, so its components take no step.',
    fix: 'Finish or close what is open, then run the step.',
  },
  NEEDS_PERSON: {
    status: 403,
    message: ({confirm, what}: {confirm: string; what: string}) =>
      `Needs a person: "${confirm}". Ask them to ${what} themselves.`,
    why: 'The page asks for a person to confirm this change, and this widget lets no agent step past that.',
    fix: 'Ask the person to make this change themselves.',
  },
  PERSON_DECLINED: {
    status: 403,
    message: ({confirm}: {confirm: string}) => `The person said no to "${confirm}".`,
    why: 'The page asked the person to confirm this step, and they turned it down.',
    fix: 'Leave the change as it is, and ask the person what they want instead.',
  },
  APP_REFUSED: {
    status: 403,
    message: ({action, ref}: {action: string; ref: string}) => `The app refused ${action} on ${ref}.`,
    why: "The app's own check on an agent's step turned this one down.",
    fix: 'Tell the person the app refused, and leave the step to them.',
  },
  NOTHING_TO_PRESS: {
    status: 409,
    message: ({component, ref}: {component: string; ref: string}) => `${component} ${ref} has nothing to press now.`,
    why: 'This component shows no button to press now.',
    fix: 'Use one of the actions the component takes, or press a button in another component.',
  },
  ACTION_UNAVAILABLE: {
    status: 409,
    message: ({
      component,
      ref,
      action,
      actions,
      press,
    }: {
      component: string
      ref: string
      action: string
      actions: string[]
      press: string
    }) => `${component} ${ref} takes no ${action} now. It takes: ${actions.join(', ') || 'nothing'}.${press}`,
    why: 'The component has no such action, or it is disabled now.',
    fix: 'Use one of the actions the message lists.',
  },
  ITEM_NEEDED: {
    status: 400,
    message: ({action, name, items}: {action: string; name: string; items: string[]}) =>
      `${action} on ${name} takes one of its items: ${items.join(', ') || 'none'}.`,
    why: 'This component opens and closes each item on its own, so the step must name the item.',
    fix: 'Send the step again with one of the items the message lists.',
  },
  ONE_ITEM: {
    status: 400,
    message: ({action, name}: {action: string; name: string}) => `${action} on ${name} takes one item, not a list.`,
    why: 'This action opens or closes one item at a time, and the step gave a list.',
    fix: 'Send one step per item.',
  },
  ONE_CHOICE: {
    status: 400,
    message: ({name}: {name: string}) => `setValue on ${name} takes one item, not a list.`,
    why: 'This component holds one of its items at a time, and the step gave a list.',
    fix: 'Send the step again with one item.',
  },
  COMMAND_UNNAMED: {
    status: 400,
    message: ({name}: {name: string}) => `Name the command to run in ${name}.`,
    why: 'run needs a command, and the step gave none while no command is highlighted.',
    fix: 'Send the step again with the value or label of the command.',
  },
  COMMAND_NOT_ONE: {
    status: 400,
    message: ({name}: {name: string}) => `Name one command to run in ${name}, by its value or label.`,
    why: 'run takes one command by its value or label, and the step gave something else.',
    fix: 'Send the step again with the value or label of one command.',
  },
  TEXT_TOO_LONG: {
    status: 400,
    message: ({name, most, length}: {name: string; most: number; length: number}) =>
      `setValue on ${name} takes at most ${most} characters, not ${length}.`,
    why: 'The field caps how many characters it holds, and the text is longer.',
    fix: 'Send shorter text, or ask the person what to cut.',
  },
  NOT_A_NUMBER: {
    status: 400,
    message: ({component, ref}: {component: string; ref: string}) => `${component} ${ref} takes a number.`,
    why: 'The component holds a number, and the text the step gave does not read as one.',
    fix: 'Send the step again with a number.',
  },
  NUMBERS_NEEDED: {
    status: 400,
    message: ({name, count}: {name: string; count: number}) =>
      `setValue on ${name} takes ${count === 1 ? 'a number' : `a list of ${count} numbers, one for each thumb`}.`,
    why: 'The component holds a number for each of its thumbs, and the step gave something else.',
    fix: 'Send the step again with the numbers the message names.',
  },
  OUT_OF_RANGE: {
    status: 400,
    message: ({
      name,
      low,
      high,
      value,
    }: {
      name: string
      low: number | undefined
      high: number | undefined
      value: number
    }) =>
      `setValue on ${name} takes a number ${low !== undefined && high !== undefined ? `from ${low} to ${high}` : low !== undefined ? `of ${low} or more` : `of ${high} or less`}, not ${value}.`,
    why: 'The component takes numbers only within its bounds, and the step gave one outside them.',
    fix: 'Send the step again with a number within the bounds the message names.',
  },
  LIST_NEEDED: {
    status: 400,
    message: ({action, name, given}: {action: string; name: string; given: unknown}) =>
      `${action} on ${name} takes a list, not ${JSON.stringify(given) ?? 'nothing'}.`,
    why: 'This action sets a list the component holds, and the step gave something else.',
    fix: 'Send the step again with a list.',
  },
  ITEM_AMBIGUOUS: {
    status: 409,
    message: ({text, name, values}: {text: string; name: string; values: string[]}) =>
      `"${text}" names ${values.length} items in ${name}: ${values.join(', ')}. Use a value.`,
    why: 'More than one item of this component has the label the step gave.',
    fix: 'Send the step again with the value of the item you mean.',
  },
  NO_ITEM: {
    status: 404,
    message: ({text, name, items, more}: {text: string; name: string; items: string[]; more: boolean}) =>
      `No item "${text}" in ${name}. Its items: ${items.join(', ') || 'none'}${more ? ', …' : ''}.`,
    why: 'No item of this component has the value or the label the step gave.',
    fix: 'Send the step again with one of the items the message lists.',
  },
  NO_ITEM_VALUE: {
    status: 404,
    message: ({value, name}: {value: unknown; name: string}) => `No item ${JSON.stringify(value)} in ${name}.`,
    why: 'No item of this component has the value the step gave.',
    fix: 'Read the component for its items, then send the step again with one of them.',
  },
  NO_FILE: {
    status: 404,
    message: ({file, name, files}: {file: string; name: string; files: string[]}) =>
      `No file "${file}" in ${name}. Its files: ${files.join(', ') || 'none'}.`,
    why: 'The component holds no file with the name the step gave.',
    fix: 'Send the step again with one of the files the message lists.',
  },
  FILES_ONLY: {
    status: 400,
    message: ({name}: {name: string}) =>
      `${name} takes files, and a step's text isn't one. Leave choosing a file to the person. removeFile and clear take the files it holds.`,
    why: 'A file input takes files from the person, and an agent step has only text to give.',
    fix: 'Ask the person to choose the file.',
  },
  ONE_PRESSED: {
    status: 409,
    message: ({name}: {name: string}) => `${name} keeps one toggle pressed. Choose another instead.`,
    why: 'This toggle group always keeps one toggle pressed, so its last one cannot be released.',
    fix: 'Press another toggle of the group instead.',
  },
  DISABLED_ITEM_HELD: {
    status: 409,
    message: ({name}: {name: string}) =>
      `${name} has a disabled item, so its value can't be replaced. Change its items one at a time.`,
    why: 'Replacing the whole value of this component would change a disabled item, and the page does not let it change.',
    fix: 'Change its items one at a time.',
  },
  ITEM_HIDDEN: {
    status: 409,
    message: ({item, name}: {item: string; name: string}) =>
      `"${item}" isn't shown in ${name} now. Set the query or page that shows it, then run it.`,
    why: 'A command runs only while the list shows it, and the query or page the list is on hides this one.',
    fix: 'Set the query or page that shows the command, then run it.',
  },
  KEPT_CHANGING: {
    status: 409,
    message: ({ref}: {ref: string}) => `${ref} kept changing while it was being approved.`,
    why: 'What the step would change kept moving while the page asked about it, so no answer covered the change.',
    fix: 'Wait for the component to settle, then run the step again.',
  },
  WENT_OFF_LIMITS: {
    status: 403,
    message: ({ref}: {ref: string}) => `${ref} isn't available to agents now.`,
    why: 'The page marked what this step changes as off limits to agents while the step waited to run.',
    fix: 'Ask the person to do this step themselves.',
  },
  DISABLED: {
    status: 409,
    message: ({component, ref}: {component: string; ref: string}) => `${component} ${ref} is disabled now.`,
    why: 'The page disables this component, so it takes no change now.',
    fix: 'Do what the page needs before it enables this, or leave the step to the person.',
  },
  SUPERSEDED: {
    status: 409,
    message: ({ref}: {ref: string}) => `The restoration of ${ref} was superseded by a newer change.`,
    why: 'The component changed again while its earlier value was being put back, so the newer change stays.',
    fix: 'Read the component, then change it again if it still needs it.',
  },
  FAILED: {
    status: 500,
    message: ({action, name, error}: {action: string; name: string; error: string}) =>
      `${action} on ${name} failed: ${error}`,
    why: "The component's own code threw or rejected while it ran the step.",
    fix: 'Tell the person what the app said, then try another value or another way, or leave this step to them.',
  },
  COMMIT_FAILED: {
    status: 500,
    message: ({name}: {name: string}) => `The commit of ${name} failed: [redacted]`,
    why: "The app's own code threw while it saved the change to a secret component, and its words stay hidden.",
    fix: 'Tell the person the change did not save, and leave this step to them.',
  },
  DIDNT_TAKE: {
    status: 409,
    message: ({
      action,
      name,
      still,
      step,
    }: {
      action: string
      name: string
      still: string | undefined
      step: number | undefined
    }) =>
      `${action} on ${name} didn't take${still === undefined ? '' : `: it is still ${still}`}${step === undefined ? '' : `, and it moves in steps of ${step}`}.`,
    why: 'The component kept the value it had after the step ran, as the app put it back or never took it.',
    fix: 'Read the component, then try a value it takes, or leave this step to the person.',
  },
  TOOK_OTHER: {
    status: 409,
    message: ({
      action,
      name,
      took,
      asked,
      step,
    }: {
      action: string
      name: string
      took: unknown
      asked: unknown
      step: number | undefined
    }) =>
      `${action} on ${name} took ${JSON.stringify(took)}, not ${JSON.stringify(asked)}${step === undefined ? '' : `: it moves in steps of ${step}`}. It is ${JSON.stringify(took)} now.`,
    why: 'The component took another number than the step gave, as it rounds to its steps or bounds.',
    fix: 'Check that the number it took is fine, or send one it takes as it is.',
  },
  CHANGED_NOTHING: {
    status: 409,
    message: ({action, name, still}: {action: string; name: string; still: string | undefined}) =>
      `${action} on ${name} changed nothing${still === undefined ? '' : `: it is still ${still}`}.`,
    why: 'The step ran, and the component turned it down or ended as it was.',
    fix: 'Read the component, then try another way, or leave this step to the person.',
  },
  PRESS_FAILED: {
    status: 500,
    message: ({pressed, error}: {pressed: string; error: string}) => `${pressed}, and its action failed: ${error}`,
    why: "The button was pressed, and the app's code that ran on the press threw or rejected.",
    fix: 'Tell the person what the app said, then try another way, or leave this step to them.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    agent: typeof agentErrors
  }
}
