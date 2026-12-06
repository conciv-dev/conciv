# Widget numbers and times in the reader's locale

Status: proposed, follow-up to #1399.

## Problem

The shell sets no Ark locale, so every kit part built on Ark's `Format` formats in `en-US`: `ui.FormatNumber`
(Insights' costs, counts and durations), `RelativeTime` ("5 min ago") and `ByteSize`. The plain `Intl` strings next
to them (dates, bucket labels, chart ticks, plural labels) use the browser's locale. On a German browser a cost tile
reads `$1.50` while its chart tick reads `1,50 $`.

## Why not one `LocaleProvider` around the shell

Ark's `LocaleProvider` derives the text direction from the locale (`dir: isRTL(locale) ? 'rtl' : 'ltr'`, Ark 5.40,
no override). Every Ark part under it reads that `dir`: menus, tabs, sliders, the drawer. On a Hebrew or Arabic
browser the whole widget would switch its keyboard handling and placement to right-to-left, while its layout is
left-to-right and not checked for RTL (the drawer header shift is already known to go the wrong way). The locale must
not change the direction.

## Change

- The kit's three `Format` wrappers (`format-number.tsx`, `relative-time.tsx`, `byte-size.tsx`) each wrap their Ark
  `Format` part in `LocaleProvider` with `locale={navigator.language}`. The provider holds only that one `Format`
  part, which has no direction, so nothing else in the widget changes.
- `navigator.language` is what the browser's own `Intl` default uses, so Ark and the plain `Intl` strings agree.
- The wrappers read it through `createReaderLocale()` beside them: `'en-US'` (Ark's own default) on the server, so a
  server render does not throw; `'en-US'` while hydrating, switching to `navigator.language` once mounted
  (`createIsMounted`), so a hydrated render matches the server first; and `navigator.language` from the first render
  in a plain browser render, how the widget always mounts, so there is no flash.
- Not changed: no provider in the shell, no locale setting, no locale in the plugin API. A user-chosen locale is a
  separate feature if anyone asks for it.

## How it is proven

- The Insights browser journey and the kit stories read numbers by their text in Chromium's `en-US`; they pass
  unchanged.
- No new test: the change passes the browser's locale to Ark. Checked by hand in the widget with Chromium started as
  `--lang=de-DE`: a cost reads `1,50 $` in the tile and in the chart tick, and a menu still opens to the left-to-right
  side.
