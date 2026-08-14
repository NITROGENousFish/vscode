# Chip OS 对 VS Code 的五处增量注入

本文档是 Chip OS 跟随上游 VS Code 升级时的补丁地图。Trae 风格主路径始终运行在
同一个 Workbench / BrowserWindow 内；不要复制 `layout.ts`、EditorPart、原生 Panel
或 Chat Service。升级时只移植下列五块注入。

## 最终布局

### IDE

```text
┌──────────────── 标题栏：IDE | SOLO ────────────────┐
│ Activity + Explorer │ Editor / 默认 Welcome │ ChipOS Chat │
└─────────────────────────────────────────────────────┘
```

- ChipOS Chat 是 Secondary Side Bar 中唯一的聊天容器。
- Chip OS 产品不注册 VS Code 原生 `Chat` View Container；底层 Chat Service 仍保留，
  避免破坏上游 API 与其他非 UI 能力。

### SOLO（同页）

```text
┌──────────────── 标题栏：IDE | SOLO ────────────────┐
│ Sessions │ ChipOS Chat │ SOLO Detail Shell         │
│          │             │ 设置 / 编辑器 / 智能体     │
│          │             │ MCP / 浏览器 / + 工具      │
│          │             │ 文件 / Diff / EDA 产物预览 │
└─────────────────────────────────────────────────────┘
```

- 原 IDE 右侧 ChipOS Webview 横向扩展到左/中区域。
- 原 Editor 横向移动到右侧并承载全高 Detail Shell。
- Sessions 是 Chat Webview 内部第一列。
- VS Code 原生底部 Panel 在 SOLO 期间隐藏，不承载产物，也不参与动画；退出 SOLO 时
  按进入前状态恢复。

---

## 1. 初次打开与 Welcome / 引导

**当前状态：默认 Welcome 已接入；Chip OS 专用初次引导暂未实现。**

第一次进入 IDE 且没有需要恢复的编辑器时，中间 Editor 打开 VS Code 原生
`Welcome`。未来需要增加 SSH 登录、产品授权或工程初始化时，应扩展这一块，并从
产品配置读取文案与 command；不能在页面加载时静默执行远程登录。

注入位置：

- `product.json -> chipOSWelcome`
  - 产品文案与未来 `startupAction` 的可信配置入口。
- `src/vs/base/common/product.ts -> IChipOSWelcomeConfiguration`
  - 产品配置类型。
- `src/vs/workbench/contrib/welcomeGettingStarted/browser/gettingStarted.contribution.ts`
  - `workbench.startupEditor` 的 Chip OS 默认值。
- `src/vs/workbench/contrib/welcomeGettingStarted/browser/startupPage.ts`
  - 启动条件与 Chip OS onboarding 交接点。
- `src/vs/platform/theme/electron-main/themeMainServiceImpl.ts`
  - Main Process splash 的 startup editor fallback，必须与 Renderer 同步。

上游对齐原则：保留原生 Welcome contribution，只移植默认值、产品配置和将来的显式
用户动作。

---

## 2. IDE / SOLO 同页切换与横向动画

**当前状态：已实现。**

切换不是新开 Agents Window，也不是弹出层放大。它在一次 Chromium View Transition
事务内完成以下动作：

1. 保存 IDE 的 Activity Bar、Primary Side Bar、Editor、Panel、Status Bar、位置与尺寸。
2. 将隐藏的 Primary Side Bar 移到右侧，使 Secondary Side Bar 自然成为左侧区域。
3. 把 ChipOS Chat 切为 `solo` surface 并扩展到约 40% 窗口宽度。
4. 在右侧 Editor 打开 Detail Shell；旧 Editor 快照横向移动并淡出到新详情页。
5. 隐藏 Activity Bar、Primary Side Bar、Status Bar 和原生 Panel。
6. 返回 IDE 时在同一事务中逆向执行并恢复原状态。

Core 注入位置：

- `src/vs/workbench/contrib/chat/electron-browser/agentSessions/agentSessionsActions.ts`
  - `CHIPOS_TOGGLE_INLINE_SOLO_COMMAND_ID`
  - `OpenWorkspaceInAgentsContribution.toggleInlineSoloMode()`
  - 唯一的可逆布局 controller；只调用 `IWorkbenchLayoutService` 与现有 commands。
- `src/vs/workbench/contrib/chat/electron-browser/agentSessions/media/openInAgents.css`
  - `chipos-solo-surface` 与 `chipos-editor` 的 View Transition geometry/cross-fade；支持
    `prefers-reduced-motion`。
- `src/vs/platform/actions/common/actions.ts`
- `src/vs/workbench/browser/parts/titlebar/titlebarPart.ts`
- `src/vs/workbench/browser/parts/titlebar/media/titlebarpart.css`
  - 标题栏左侧 `IDE | SOLO` 菜单宿主、状态与视觉。

Extension 命令边界：

- `chipos.setSurfaceMode`
- `chipos.openSoloTools`
- `chipos.closeSoloTools`

上游对齐原则：不修改 SerializableGrid、`layout.ts` 或 EditorPart 内部算法。

---

## 3. 嵌入 ChipOS Chat Extension

**当前状态：IDE 最右侧与 SOLO 中间复用同一个 Webview。**

IDE 中，Extension 声明 `secondarySidebar/chipos-sidebar/chipos.chatView`。进入 SOLO
时不创建第二份 Provider，不复制 session/WebSocket；Core 只移动同一个容器，Extension
只切换内部 CSS surface。

业务源码集中在 `extensions/chipos_extension`：

- `extensions/chipos_extension/package.json`
  - `viewsContainers.secondarySidebar -> chipos-sidebar`
  - `views.chipos-sidebar -> chipos.chatView`
- `extensions/chipos_extension/backend_logic/extension.ts`
  - 注册 `ChatPanelProvider`，启用 `retainContextWhenHidden`。
- `extensions/chipos_extension/backend_logic/main_panel_logic/ChatPanelProvider.ts`
  - Webview 生命周期、会话消息桥与 surface mode。
- `extensions/chipos_extension/backend_logic/connection_logic/WebSocketClient.ts`
- `extensions/chipos_extension/backend_logic/event_logic/`
  - WebSocket 与事件流水线独立于页面实现。
- `extensions/chipos_extension/backend_logic/command_logic/registerCommands.ts`
  - Chat、surface 与 Detail Shell command bridge。
- `extensions/chipos_extension/frontendview/`
  - IDE 与 SOLO 的布局适配器，以及两者共用的单份聊天 UI。

移除原生 Chat UI 的 Core 注入位置：

- `src/vs/workbench/contrib/chat/browser/chatParticipant.contribution.ts`
  - `product.chipOSWelcome` 存在时跳过原生 Chat View Container/View 注册；Extension
    point 与服务注册不变。

`extensions/chipos_extension/dist/` 是同目录源码的构建产物，不再从另一个工程同步。

上游对齐原则：协议、业务与 Chat UI 留在 Extension；Core 不读取 ChipOS session 数据。

---

## 4. SOLO 最左侧 Sessions

**当前状态：已实现。**

Sessions rail 是 `chipos.chatView` 内部的第一列，不是 VS Code Primary Side Bar，也不
依赖独立 `vs/sessions` renderer。它与聊天共用同一份 active session、持久化状态与
WebSocket 连接。

注入位置：

- `extensions/chipos_extension/frontendview/solo_view/history_panel/`
  - SOLO 左栏历史列表、尺寸与折叠交互。
- `extensions/chipos_extension/frontendview/shared/main_panel/main_panel.html`
  - `#sessionCard`、`#sessionItems` 和持久会话 DOM。
- `extensions/chipos_extension/frontendview/shared/main_panel/modules/session.js`
  - 创建、切换、关闭、限制与持久化。

上游对齐原则：Core 不新增 Session Part，不维护第二份 session store。

---

## 5. SOLO 最右侧 Detail Shell 与产物预览

**当前状态：已实现基础适配；VNC、Figma 与专用 EDA Viewer 是可扩展入口。**

Detail Shell 是 Editor 中的全高 WebviewPanel，不是原生 Panel。它提供：

- 顶部稳定页签：设置、编辑器、智能体、MCP、浏览器。
- `+` 工具菜单：编辑器、文档、终端、浏览器、代码变更、Figma、VNC、EDA、智能体、MCP。
- Editor 启动页：工程、文件、远程环境、Terminal Editor 和 EDA 入口。
- Browser 页：Trae 式内部 Preview tab、地址栏与受 VS Code 管理的 Simple Browser。
- Agent/Changes/EDA 页：实时聚合文件、Diff、Simulation、Coverage、Lint、PPA、Review
  与 Task Summary；点击文件后使用原生 Preview Editor。
- Terminal 使用 Terminal Editor command，因此不会重新打开底部 Panel。
- VNC 仅接受 noVNC 的 HTTP(S) 地址，不保存凭据；未来可替换为专用 viewer。

Extension 注入位置：

- `extensions/chipos_extension/frontendview/solo_view/artifacts_panel/`
  - SOLO 右栏、工具分组、产物列表和原生工具 slot 映射。
- `extensions/chipos_extension/backend_logic/artifacts_logic/ArtifactSurfaces.ts`
  - Detail Shell 生命周期、工具 command、Browser/VNC 地址校验、artifact 归一化与实时广播。
- `extensions/chipos_extension/backend_logic/main_panel_logic/ChatPanelProvider.ts`
  - `onDidPostMessage` 只读事件镜像，不改变聊天事件主链。
- `extensions/chipos_extension/backend_logic/command_logic/registerCommands.ts`
  - 打开/关闭 Shell。
- Extension manifest 不再声明 `viewsContainers.panel` 或 `chipos.artifactsView`。

上游对齐原则：文件、终端和浏览器最终仍用原生 Editor API；只有工具导航和实时产物
聚合留在 Extension Webview，Core 不维护 artifact store。

---

## 版本对齐顺序

1. 恢复 `product.json` 品牌、`chipOSWelcome` 与 `extensions/chipos_extension` 内置配置。
2. 恢复第 1 块 Welcome 默认值和 splash fallback。
3. 恢复第 2 块标题栏 action、inline layout controller 与动画 CSS。
4. 在 `chatParticipant.contribution.ts` 恢复 Chip OS 产品的原生 Chat UI 抑制。
5. 在 `extensions/chipos_extension` 运行 `npm run check`，从集中源码生成
   `dist/entry.js`、`dist/extension.js`、`dist/solo.js` 与 Webview 资源。

`src/vs/sessions/**` 中的独立 Agents Window 可保留为兼容/调试路径，但不属于上述
Trae 风格同页主路径；rebase 时不要把它误当成第 4 块 Sessions rail。

## 构建、预览与 Hot Reload

### 首次完整构建和预览

```sh
# Node 版本由仓库 .nvmrc 固定为 24.18.0
cd /Users/nitrogenousfish/Desktop/ChipOSCode/vscode
nvm use
npm run compile

# 启动源码版 Chip OS，并打开当前仓库
env -u ELECTRON_RUN_AS_NODE ./scripts/code.sh /Users/nitrogenousfish/Desktop/ChipOSCode/vscode
```

`npm run compile` 会同时构建 Workbench 和内置 Extension。只改过 Core、且确认内置
Extension 已有可运行的 `dist` 时，可以用更快的 `npm run compile-client`。

需要与日常配置隔离地预览时，可使用仓库中的启动脚本；它会创建临时用户目录并输出
调试端口和日志路径：

```sh
cd /Users/nitrogenousfish/Desktop/ChipOSCode/vscode
TMPDIR=/tmp ./.agents/skills/launch/scripts/launch.sh \
  --repo /Users/nitrogenousfish/Desktop/ChipOSCode/vscode \
  -- /Users/nitrogenousfish/Desktop/ChipOSCode/vscode
```

### Workbench 增量编译

终端 A 持续运行：

```sh
cd /Users/nitrogenousfish/Desktop/ChipOSCode/vscode
nvm use
npm run watch
```

看到首次 `Finished compilation` 后，在终端 B 启动预览：

```sh
cd /Users/nitrogenousfish/Desktop/ChipOSCode/vscode
env -u ELECTRON_RUN_AS_NODE ./scripts/code.sh /Users/nitrogenousfish/Desktop/ChipOSCode/vscode
```

- `npm run watch` 会持续增量编译 Core、Workbench CSS 和内置 Extensions。
- Workbench TypeScript 不是运行时 HMR；编译完成后，在预览窗口执行
  `Command Palette -> Developer: Reload Window` 加载新代码。
- CSS 在开发模式下通常会自动刷新；没有刷新时同样执行 `Developer: Reload Window`。
- 修改 `product.json`、Extension manifest、proposed API 或启动加载逻辑后必须完整重启窗口，
  不能只 Reload Webviews。

### ChipOS Extension 增量编译

扩展源码和内置运行时现在位于同一目录，不需要同步循环：

```sh
cd /Users/nitrogenousfish/Desktop/ChipOSCode/vscode/extensions/chipos_extension
nvm use
npm run check
```

同步完成后的刷新方式：

- 只改 `chat.css`、`chat.html` 或 `chat.js`：执行
  `Command Palette -> Developer: Reload Webviews`。
- 改 `ArtifactSurfaces.ts`、`ChatPanelProvider.ts`、命令或 Extension 后端逻辑：执行
  `Command Palette -> Developer: Restart Extension Host`，再重新进入 SOLO。
- 改内置 `package.json`、`entry.js` 或 `solo.js`：执行 `Developer: Reload Window`；如果
  contribution 没有更新，完整退出并重新运行 `./scripts/code.sh`。

### 发布前一次性构建

```sh
cd /Users/nitrogenousfish/Desktop/ChipOSCode/vscode/extensions/chipos_extension
nvm use
npm run check

cd /Users/nitrogenousfish/Desktop/ChipOSCode/vscode
nvm use
npm run compile
```

### 验收

必须验收：默认 IDE Welcome、IDE 右侧仅有 ChipOS Chat、同窗双向横向动画、SOLO
左 Sessions / 中 Chat / 右全高 Detail Shell、原生 Panel 不出现、工具页可键盘操作、
文件与实时产物可打开，以及返回 IDE 后布局与可见性完全恢复。
