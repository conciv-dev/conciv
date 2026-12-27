---
'@conciv/protocol': patch
'@conciv/client': patch
'@conciv/app': patch
---

A sign-in link leaves the page's fragment as it found it, and so does the page the widget reports. A fragment is never parsed as a query string: it splits at its first `?` into a route and a parameter list, the route is passed through untouched, the parameters are `&`-separated parts matched by key, and a fragment with nothing to change comes back byte for byte. `magicLinkUrl` appends the one-time code to whatever the fragment already holds, joined the way that fragment is written: `conciv_otp=CODE` on an empty fragment, `&conciv_otp=CODE` after a query part or after a parameter list such as `#tab=cart`, and `?conciv_otp=CODE` on a route such as `#/dashboard`, and the widget removes it wherever it sits in the parameter list, so writing a code into a URL and consuming it gives the URL back exactly and a hash-routed page lands on its own route. The url a page reports and the url the page plugin redacts mask only the parameter half, so `page_route` and `browser_tabs_list` show the agent the route the page is on instead of a re-encoded one.
