# ChipOS Solo 页面术语

本文档是 ChipOS Solo 页面结构与代码命名的唯一术语来源。新增或修改 Solo
页面时，HTML ID、CSS class、JavaScript API、消息事件、测试断言和设计说明都应
使用本文术语，不再为同一角色混用 `panel`、`view`、`section` 或复数形式。

## 命名原则

- 产品文案和设计说明使用 `Solo`；代码前缀使用 `solo`。
- 页面层级固定为 `Surface → Region → Bar/Main`。
- `Artifact` 作为区域或功能名称时使用单数；只有产物数据集合可以使用
  `artifacts` 或 `artifactOutputs`。
- `Panel` 专指 VS Code 原生底部 Panel，不用于称呼 Solo 的顶层区域。
- `Side Bar` 专指 VS Code 原生主侧栏；代码按 VS Code 惯例写作 `SideBar`。
- `Bar` 是 Region 内固定的结构区；`Action` 是单个操作；`Tabs` 是可选择项集合。

## 页面结构

```text
Solo Surface                         # soloSurface
├─ History Region                   # soloHistoryRegion
│  ├─ History Bar                   # soloHistoryBar
│  └─ History Main                  # soloHistoryMain
├─ Conversation Region              # soloConversationRegion
│  ├─ Conversation Bar              # soloConversationBar
│  │  └─ Exit to IDE Action         # soloConversationExitToIde
│  └─ Conversation Main             # soloConversationMain
└─ Artifact Region                  # soloArtifactRegion
   ├─ Artifact Bar                  # soloArtifactBar
   │  ├─ Artifact Tool Tabs         # soloArtifactToolTabs
   │  ├─ Add Tool Action            # soloArtifactAddTool
   │  ├─ Active Tool Bar            # soloArtifactActiveToolBar
   │  │  ├─ Tool Item Tabs          # soloArtifactToolItemTabs
   │  │  └─ Editor Companion Actions # soloArtifactEditorCompanionActions
   │  └─ Collapse Action            # soloArtifactCollapse
   └─ Artifact Main                 # soloArtifactMain
      ├─ Tool Chooser               # soloArtifactToolChooser
      ├─ Active Tool Content        # VS Code 原生内容覆盖区
      └─ Artifact Outputs           # soloArtifactOutputs
```

History Region 与 Artifact Region 各自拥有一个 `Region Sash` 和一个
`Restore Action`：`soloHistorySash`、`soloHistoryRestore`、
`soloArtifactSash`、`soloArtifactRestore`。它们是 Solo Surface 的布局辅助节点，
不是 Region 的 Bar 或 Main 内容。

### Solo Surface

Solo 模式的页面根节点，水平容纳三个 Region，并占满整个可用窗口。它不展示
全局 VS Code Title Bar 或 Status Bar；Editor 工具可以把原生 Status Bar 嵌入
自己的 Artifact Main。

### Region

从页面顶部贯通到底部的一级纵向区域。Solo Surface 只包含三个同级 Region：
History、Conversation 和 Artifact。Region 不能称为 Panel。

### Bar

Region 顶部固定、不随 Main 内容滚动的结构区。Bar 可以包含标题、Tabs 和
Actions。`Active Tool Bar` 是 Artifact Bar 的子结构，用于当前工具自己的控制项。

### Main

Region 中占据剩余高度的内容区。所有需要滚动、编辑或交互的主要内容都属于
Main。`Artifact Main` 是所有 Artifact Tool 内容的唯一视口。

## Artifact Region 状态

### 未打开工具

`Artifact Bar` 显示添加工具与收起操作；`Artifact Main` 显示 `Tool Chooser` 和
已有的 `Artifact Outputs`。

### 已打开工具

`Artifact Tool Tabs` 显示所有已打开工具，每个 Tool Tab 可以关闭。当前工具的
项目标签与布局操作放在 `Active Tool Bar`；实际工具内容显示在 `Artifact Main`。

### Editor 工具

Editor 使用 VS Code 原生 Editor。`Editor Companion Actions` 可以在 Artifact Main
内部展开原生 Bottom Panel 和位于右侧的 Primary Side Bar。它们是 Editor 的
伴随区域，不属于 Artifact Bar，也不能越出 Artifact Main。Editor 首次打开时直接
显示 Workbench 的默认 Editor 交互状态，不主动弹出 Quick Open；原生 Status Bar
固定显示在该工具的 Artifact Main 底部。

### Terminal 工具

Terminal 使用 VS Code 原生 Bottom Panel，并占满 Artifact Main。此处的 `Panel`
始终指 Workbench `Parts.PANEL_PART`。Terminal 不显示 Editor 或 Primary Side Bar。

### Browser 工具

Browser 使用 VS Code 原生 Editor，并独占 Artifact Main。它不显示 Bottom Panel、
Primary Side Bar 或 Status Bar，也不显示通用 Editor Title Actions；Browser 自己的
导航栏与页面内容保留。Browser 和 Editor 的 `EditorInput` 都留在主窗口的
`EditorPart` 中：进入 Solo 时按注册的内容类型移入临时工具组，退出 Solo 时统一
合并回进入前的主编辑器组。Artifact 只投影分组和标签，不创建外部 Workbench 窗口。

`Artifact Tool Tabs` 是 Artifact 内部 Title Bar，使用与 Solo 顶层 Title Bar
相同的高度。没有项目标签或伴随操作时，`Active Tool Bar` 不占据空白高度。

除 Terminal 外，带项目的 Artifact Tool 在 `Active Tool Bar` 中使用统一的
Editor 风格 `Tool Item Tabs`。每个项目标签支持激活和关闭；工具在注册时声明
`supportsNewItem` 后，标签行右侧显示新增操作。Browser 和 Editor 已注册新增与
关闭能力，后续 PDF、VNC 等预览通过同一工具定义/Editor Group Adapter 注册，
不为各预览复制一套标签样式或生命周期。

## 代码命名规则

| 对象 | HTML ID | CSS class | JavaScript 名称 |
| --- | --- | --- | --- |
| Solo 根页面 | `soloSurface` | `solo-surface` | `SoloSurface` |
| 一级区域 | `solo{Role}Region` | `solo-{role}-region` | `{role}Region` |
| 区域栏 | `solo{Role}Bar` | `solo-{role}-bar` | `{role}Bar` |
| 区域内容 | `solo{Role}Main` | `solo-{role}-main` | `{role}Main` |
| 标签集合 | `solo{Role}{Kind}Tabs` | `solo-{role}-{kind}-tabs` | `{kind}Tabs` |
| 操作集合 | `solo{Role}{Kind}Actions` | `solo-{role}-{kind}-actions` | `{kind}Actions` |
| 单个动作 | `solo{Role}{Verb}{Object}` | 按角色命名 | `{verb}{object}` |

Solo 专属模块目录与其语义节点同名：

```text
frontendview/solo_view/
├─ history_region/
├─ conversation_region/
├─ artifact_region/
└─ surface_controller/
```

`shared/main_panel/` 是 IDE 与 Solo 共用的历史实现目录，不是 Solo 页面中的
`Panel` 节点；它生成的根 DOM 必须使用 `soloConversationMain`。

## 消息与命令

| 名称 | 方向 | 含义 |
| --- | --- | --- |
| `surfaceMode` | Extension → Webview | 切换 IDE/Solo Surface 表现 |
| `toggleHistory` | Workbench → Webview | 展开或收起 History Region |
| `toggleArtifact` | Workbench → Webview | 展开或收起 Artifact Region |
| `soloArtifactTool` | Webview → Extension | 新建、激活或关闭 Artifact Tool |
| `soloArtifactToolMenu` | Webview → Extension → Workbench | 在 Workbench 最高浮层打开 Add Tool 菜单 |
| `soloArtifactToolMenuSelection` | Workbench → Extension → Webview | 将 Add Tool 菜单选择交还 Artifact 状态机 |
| `soloArtifactEditorGroupState` | Workbench → Extension | 同步按 `EditorInput` 类型标记生成的编辑器工具组 |
| `toggleSoloArtifactCompanion` | Workbench → Extension → Webview | 让 Editor 快捷键复用伴随区域按钮的切换状态机 |
| `soloArtifactLayout` | Webview → Extension | 同步 Artifact Main 与原生伴随区域布局 |
| `soloArtifactToolState` | Extension → Webview | 同步 Artifact Tool Tabs 与项目状态 |

Artifact Tool Tabs 按类型保持单例。`Editor`、`Terminal`、`Browser` 和 `Changes`
一旦打开，就从 Add Tool 菜单中移除；重复选择只激活已有 Tool。每个 Tool 内仍可拥有
多个项目（例如多个文件、Browser 页面或终端实例），由 Active Tool Bar 或对应原生控件切换。
`soloArtifactTool` 的项目级动作使用 `new` 与 `closeItem`；工具容器关闭继续使用
`close`，两类关闭不能混用。重新添加已释放的 Browser 会恢复其保留页面；只有
Browser 项目标签行的 `+` 会向现有 Browser 容器新增页面。

Solo 不复制底层窗体。Browser、Editor、PDF、VNC 等 EditorInput 型工具注册
`ChipOSSoloArtifactEditorGroupAdapter`，进入 Solo 时只重组同一批输入，退出时把
进入前已有输入恢复到原分组和标签位置，并把 Solo 新建输入合并到进入前的活动组。
Terminal 以及未来的 Extension/ViewContainer 型 Side Panel 注册
`ChipOSSoloArtifactPartRegistry`，复用同一个 Workbench Part；如果用户在 Solo
中启用了原本隐藏的 Part，返回 IDE 后该 Part 保持可见，内部实例与状态不重建。

`soloArtifactLayout` 的字段固定为：

- `width`：Artifact Region 宽度。
- `barHeight`：Artifact Bar 总高度。
- `visible`：当前是否显示原生 Artifact Tool。
- `bottomPanelVisible`：原生 Bottom Panel 是否展开。
- `rightSideBarVisible`：右侧 Primary Side Bar 是否展开。

## 禁止使用的同义名称

| 不再使用 | 统一名称 |
| --- | --- |
| `historyPanel` | `historyRegion` |
| `artifactPanel` / `artifactsPanel` | `artifactRegion` |
| `mainPanel`（指 Solo 中栏） | `conversationMain` 或 `conversationRegion` |
| `soloTopBar` | 具体的 `{Role}Bar`；模式控制逻辑使用 `surfaceController` |
| `openTools` | `toolTabs` |
| `toolItems`（指标签集合） | `toolItemTabs` |
| `editorLayoutActions` | `editorCompanionActions` |
| `toggleArtifacts` | `toggleArtifact` |
| `soloTool*`（跨层协议） | `soloArtifactTool*` |

业务数据中的 `artifacts`、`artifactCount` 和 `ArtifactSurfaces` 表示多个真实产物，
不属于页面区域命名，因此保留复数语义。
