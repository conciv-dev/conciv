---
'@conciv/plugin-insights': patch
'@conciv/frontend-plugin-api': patch
'@conciv/ui-kit-system': patch
---

Insights: a click on any log, run or session row opens one details drawer over the list. It opens at half height with the status, the title, the facts and the sections for that kind. Links inside it (a log's session, a session's runs and errors, a run's logs) swap the content and add a back step. Runs are clickable, every empty list says what fills it or which filters hide its rows, and the Overview tiles and the errors-by-service bars drill down into Runs and Logs. Sessions always lists the session you are in, even one that has not run yet and whose terminal you opened. Plugins get `ui.FormatNumber`, Ark's `Format.Number` from the kit, and every number Insights shows (costs, counts, durations) goes through it.
