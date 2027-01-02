---
'@conciv/ui-kit-chat-tools': patch
---

A `discover_tools` result is drawn by its own card again

`DiscoveredApisCard` was keyed to `catalog`, the code-mode meta-tool that #401 renamed it onto and #625 deleted when
the chat plane moved to the library. No tool has been named `catalog` since, so the card matched nothing and every
`discover_tools` reply fell through to the generic tool row as raw JSON.

The card is keyed to `discover_tools` and reads the shape that tool declares in its own `outputSchema`
(`{tools: [{name, description, typeStub}], errors?}`): a chip per discovered API with its description as the tooltip,
its TypeScript signature as a code block, and a chip per unknown name the tool reports. The two schemas it carried for
the deleted `catalog` tool's list and detail replies are gone, and with them one of its two payload parses.
