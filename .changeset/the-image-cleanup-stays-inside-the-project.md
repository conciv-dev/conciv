---
'@conciv/home': patch
---

The cleanup of a project's attached images stays inside the project. Both of its doors removed paths the engine never
wrote: `sweepSessionImages` listed `.conciv/images` through whatever it pointed at, so a harness that made that folder
a symbolic link had every unrecorded entry of the link's target removed on the next engine start; and
`removeSessionImages` joined a recorded session id onto the images folder without reading it as an id, so a row
carrying `../../../.ssh` named a folder outside the project and the startup cleanup removed it recursively.

One check now stands where both doors go through. The images folder is read with `lstat`, which does not follow a
link, and is refused unless it is a real directory whose canonical path is `<canonical project root>/.conciv/images`,
so a linked folder and a linked ancestor are both refused. Each entry is then decoded with the `SessionId` schema, so
only a `ses_…` name is removed, and the path it joins onto the canonical images folder can be nothing but a direct
child of it: the images folder itself, `.conciv/tmp` and `.conciv/screenshots` are unreachable. A refusal is a
decision, not a failure: the run keeps going and logs one warning with a count and an example, and a missing folder
stays the miss it was.
