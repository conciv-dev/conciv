---
'@conciv/app': minor
---

The panel header is a browser toolbar. Red closes the panel and yellow pops it out; `+` starts a new session; back goes to the previous screen, and reload turns into Stop while the agent works. The address bar reads like a URL, `project/chat/fix-login-bug` or `project/settings/shortcuts`, with the session id left out, the session title and plugin pages as lowercase slugs (`/router`, not `/tanstack:router-devtools`), and the part you are on in full contrast. On Chat a pencil in the bar renames the session in place: the last part becomes the real title, selected; Enter, the check or clicking away saves it, Escape cancels. Click it to type: it lists every place in the panel by section and ranks matches by name, so typing "short" and Enter opens Shortcuts. The dot on its left shows the engine connection and pulses while the agent works; click it for engine, project and root, branch, agent and model. The Settings footer no longer prints the raw route.
