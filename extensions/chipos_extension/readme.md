# ChipOS Extension

Solo 页面结构和代码命名以 [Solo 页面术语](docs/solo-page-terminology.md) 为准。

ChipOS' product-specific extension is maintained here as one self-contained
built-in extension. IDE and Solo reuse the same conversation DOM, session
store, WebSocket clients, event pipeline, and extension provider.

## Directory ownership

```text
chipos_extension/
├── frontendview/
│   ├── ide_extension_view/
│   │   ├── main_panel/              IDE auxiliary-sidebar adapter
│   │   ├── history/                 IDE full-history presentation
│   │   └── ide_extension_top_bar/   IDE side of the mode bridge
│   ├── solo_view/
│   │   ├── conversation_region/     Conversation Region adapter
│   │   ├── surface_controller/      IDE/Solo Surface transitions
│   │   ├── history_region/          History Region: History Bar + History Main
│   │   └── artifact_region/         Artifact Region: Artifact Bar + Artifact Main
│   └── shared/main_panel/           one persistent conversation implementation
├── backend_logic/
│   ├── history_logic/               history normalization and loading
│   ├── main_panel_logic/            webview provider and message bridge
│   ├── artifacts_logic/             artifact/detail surfaces
│   ├── connection_logic/            backend WebSocket transport
│   ├── event_logic/                 event pipeline and middleware
│   └── ..._logic/                   commands, settings, editor, MCP, status, protocol
└── dist/                             generated runtime used by VS Code
```

The `soloSurface` owns three sibling Regions: `soloHistoryRegion`,
`soloConversationRegion`, and `soloArtifactRegion`. Every region is a vertical
`Bar + Main` pair and stretches from the top edge to the bottom edge. A mode
switch only changes layout and visibility, so the conversation is never
recreated and no second frontend state tree is introduced.

`soloArtifactBar` owns `soloArtifactToolTabs`, the add-tool action, the active
tool's new/companion controls, and the collapse action. Editor item tabs are
rendered only by the native EditorPart.
`soloArtifactMain` owns either the tool chooser or the active tool content.
When Editor is selected, its Bar controls expand the native bottom Panel and
the primary side bar on the right; the global Workbench title and status bars
remain hidden throughout Solo.

## Build and validate

```sh
cd extensions/chipos_extension
npm install
npm run check
```

`npm run check` type-checks the Extension Host, builds both bundles, composes
the HTML/CSS component sources, and verifies the IDE/Solo Surface contract.
The repository-level `npm run compile` also invokes this extension build.

## Static UI preview

The preview reuses the production HTML composition, CSS, `frontendview/main.js`
bundle, event bus, session store, and render modules. A browser-only host adapter
implements the `acquireVsCodeApi()` boundary and feeds deterministic messages;
it does not change or fork the Extension Host/WebSocket interaction logic.

From the VS Code Run and Debug picker, select **ChipOS: Static UI Preview** and
press F5. The preview server opens a Chrome debug session at the full-trace Solo
state. Stopping the debug session also stops the server.

The floating preview controller can switch between these states without a real
backend:

- full trace, streaming, report gallery;
- agent confirmation and Diff confirmation;
- History and trace restoration;
- running/stoppable and error states;
- Solo/IDE webview presentation and light/dark themes.

For terminal-driven iteration:

```sh
cd extensions/chipos_extension
npm run preview
```

Select a startup state with query/CLI arguments, for example:

```sh
node scripts/preview.mjs --open --scenario=confirm --surface=solo --theme=light
```

Changes under `frontendview/` automatically rebuild the static assets and
reload the browser. Modify the production style sources directly:

- `frontendview/shared/main_panel/main_panel.css` for conversation messages,
  input, cards, reports, progress, settings and overlays;
- `frontendview/solo_view/solo_view.css` for the Solo three-region layout,
  title bars, sashes and Artifact chrome;
- `frontendview/ide_extension_view/history/history.css` for History;
- `frontendview/solo_view/surface_transition/surface_transition.css` for
  IDE/Solo transition presentation.

The preview represents native Editor/Terminal/Browser content with a clearly
labelled placeholder because those surfaces are owned by the VS Code Workbench,
outside the webview. After a style change, use the full Application plus backend
mock for one final native integration pass.
