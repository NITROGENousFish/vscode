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

`soloArtifactBar` owns, in order, `soloArtifactToolTabs`, the add-tool
action, the active tool's own controls, and the collapse action.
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
