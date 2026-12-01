# Chrome Web Store listing (T0 pre-review)

> DRAFT, needs product lead approval (check H-13, roadmap checkpoint G-06). Nothing here is submitted. Wording follows the
> OH4 default ("restyle, declutter, rearrange"). Square brackets mark facts the product lead or the T0 build must supply.

## Name

conciv

## Summary (132 characters at most)

Restyle, declutter and rearrange the sites you use by describing the change. You keep or discard each one.

## Description

conciv changes how a website looks and is laid out for you only. Describe a change in plain words, for example "hide the
promo banner", "make the text bigger", or "move search to the top". conciv shows it on the page, and you choose Keep or
Discard. A kept change is applied the next time you open that site, with no network request while the page loads.

What it can do: restyle, declutter and rearrange. What it does not do: it does not run scripts from the web, add
behaviours, or change anything you did not keep. Changes are data and styles interpreted by code that ships inside the
extension.

You choose where it runs. conciv asks for access to one site at a time, when you press "Allow this site". It does not
ask for access to every site when you install it, and it stays off on sites you have not allowed.

Safety defaults: conciv will not change password, card or payment fields, and it warns before it hides alerts or
security notices. Banking and health sites are off unless you turn them on for that site. "Show original" and "Disable
all" are always one click away.

## Single purpose

Apply user-approved visual changes (restyle, declutter, rearrange) to websites the user has chosen.

## Permission justifications

| permission                                         | why                                                                                                             |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `storage`                                          | Keeps the changes you kept, per site, on your device.                                                           |
| `scripting`                                        | Registers the content script for the sites you allowed, so a kept change applies at document start.             |
| `sidePanel`                                        | The conciv panel, where you describe changes and choose Keep or Discard.                                        |
| `activeTab`                                        | Lets the panel read the address of the tab you are looking at when you ask for access to it.                    |
| optional host access (`https://*/*`, `http://*/*`) | Requested for one site at a time, from the panel, when you press "Allow this site". Never requested at install. |

## Data handling answers (to match `disclosure.md`)

- Personally identifiable information: [product lead: yes or no, see disclosure].
- Website content: sent only when you press send in the panel and after you have seen exactly what will be sent [T1:
  confirm].
- Sold to third parties: no. Used for purposes unrelated to the single purpose: no. Used for creditworthiness or
  lending: no.

## Assets still needed

Icon 128x128, at least one 1280x800 screenshot, promotional tile, support URL, privacy policy URL [product lead].
