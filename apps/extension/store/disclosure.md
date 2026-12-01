# Data disclosure and Limited Use statement (T0 pre-review)

> DRAFT, needs product lead approval (check H-13, roadmap checkpoint G-06). Not legal advice and not reviewed by counsel
> (X-19). The retention and telemetry lines are the OH5 defaults from the product plan and are not yet decided.

## What the T0 build does

The T0 build is a shell. It stores the changes you keep in your browser (`chrome.storage.local`) and applies them when
you open a site you allowed. It makes no network request while a page loads, and it sends nothing about the pages you
visit. The functional demo for review points at a staging endpoint [H-T0: product lead supplies the endpoint and
credentials once S-05 is done]; until then this section describes the shell only.

## What the full product will do (T1 and later, for review of intent)

- When you press send in the panel, conciv sends your request, and the page context you approved, to the conciv service
  so an agent can write the change. Before sending, the panel shows exactly what will leave your device. Password,
  card-number, form values, email addresses and query strings are removed on your device first. A screenshot is off
  unless you tick it, and is masked on your device before it is shown or sent.
- conciv does not read or record your browsing history and does not ask the service about sites you have not opened
  conciv on.
- Page-context attachments expire after [30 days] (OH5 default). Change descriptions and request text are kept until you
  delete them [OH5 default; product lead to confirm].
- Telemetry: none by default. Apply-time performance diagnostics are opt-in [OH5 default]. The service counts usage
  server-side for billing and limits.

## Limited Use statement

The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the
Limited Use requirements. conciv uses website content only to provide the single purpose described in the listing, does
not transfer it to others except as needed to provide that purpose, does not use it for advertising, and does not allow
humans to read it except with your consent, for security, or to comply with law [counsel to confirm wording].

## Remote code

conciv does not load or run remotely hosted code. A change is data and styles, checked against a schema and interpreted
by code packaged with the extension. The build contains no `eval` and no `new Function`.

## Permissions

See `listing.md`. Install-time host access: none. Optional host access: requested per site, at your click.
