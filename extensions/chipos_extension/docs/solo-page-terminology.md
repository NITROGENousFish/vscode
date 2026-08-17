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
│  └─ Conversation Main             # soloConversationMain
└─ Artifact Region                  # soloArtifactRegion
   ├─ Artifact Bar                  # soloArtifactBar
   │  ├─ Artifact Tool Tabs         # soloArtifactToolTabs
   │  ├─ Add Tool Action            # soloArtifactAddTool
   │  ├─ Active Tool Bar            # soloArtifactActiveToolBar
   │  │  ├─ New Item Action         # soloArtifactNewToolItem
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

IDE/Solo Mode Switch 由 Workbench 全局持有，生命周期内只有一个 DOM 实例。进入
Solo 后，该控件从原生 Title Bar 的同一视口锚点浮在 Webview 上方；History 展开时
History Bar 预留其占位，History 收起时 Conversation Bar 预留同一占位。Webview
不创建该控件的副本，模式动画也不销毁或重建它。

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
新建与布局操作放在 `Active Tool Bar`；编辑器项目标签由原生 EditorPart 显示，
实际工具内容显示在 `Artifact Main`。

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

Browser 使用 VS Code 原生 Editor。它不显示 Bottom Panel、Primary Side Bar 或 Status
Bar；原生 Editor Title、Title Actions、导航栏、Open Tabs 预览切换与页面内容全部保留。
Browser 和 Editor 仍共用主窗口唯一的 `EditorPart`，但 Solo 生命周期会把它们临时收拢
到两个锁定的原生 Editor Group。选择 Browser 时只最大化 Browser Group，选择 Editor
时只最大化 Editor Group，因此两类原生标签不会出现在同一标签栏。

每种类型在 Solo 中固定为一个 Group。Solo 内新打开、拖拽或分屏产生的输入会按
`editorId/typeId` 路由回对应类型；辅助窗口不参与重组。退出 Solo 前先恢复进入时的
Group 布局、标签顺序、preview/pinned、sticky、transient 与锁定状态，再让 IDE 内容
重新显示；Solo 中新建的输入合入进入 Solo 时活动的 IDE Group。

`Artifact Tool Tabs` 是 Artifact 内部 Title Bar，使用与 Solo 顶层 Title Bar
相同的高度。没有新建或伴随操作时，`Active Tool Bar` 不占据空白宽度。

Artifact 不绘制 Tool Item Tabs，也不代理项目关闭。文件、Notebook、自定义编辑器和
Extension Webview 统一映射为 Editor，Browser 映射为 Browser；两者的标签、关闭、
菜单和 Toolbar 全部来自原生 EditorPart。工具声明
`supportsNewItem` 后只显示新增操作。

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
| `soloArtifactEditorState` | Workbench → Extension → Webview | 同步 `{ activeKind, hasEditorEditors, hasBrowserEditors }` 编辑器投影状态 |
| `toggleSoloArtifactCompanion` | Workbench → Extension → Webview | 让 Editor 快捷键复用伴随区域按钮的切换状态机 |
| `soloArtifactLayout` | Webview → Extension | 同步 Artifact Main 与原生伴随区域布局 |

Artifact Tool Tabs 按类型保持单例。`Editor`、`Terminal`、`Browser` 和 `Changes`
一旦打开，就从 Add Tool 菜单中移除；重复选择只激活已有 Tool。`soloArtifactTool`
仅支持 `activate | new | close`。`close` 只隐藏外层 Tool，不关闭、移动或重排任何
原生编辑器输入；Browser 与 Editor 的项目由原生控件切换。

Solo 不复制底层窗体。`ChipOSSoloArtifactEditorGroupController` 通过
`editorId ?? typeId` 识别 Meta 类型，在进入时记录 IDE 布局并建立类型 Group，在运行中
串行归组，在退出或 shutdown 前恢复 IDE。迁移采用先向目标 Group 打开、再从源 Group
关闭的顺序，避免 Browser Input 被提前 dispose，并允许恢复原始 preview 状态。
Terminal 以及未来的 Extension/ViewContainer 型 Side Panel 注册
`ChipOSSoloArtifactPartRegistry`，复用同一个 Workbench Part；如果用户在 Solo
中启用了原本隐藏的 Part，返回 IDE 后该 Part 保持可见，内部实例与状态不重建。

`soloArtifactLayout` 的字段固定为：

- `mainBounds`：Artifact Main 的精确 `{ left, top, width, height }` 窗口矩形。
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
