# dsh-runtime-keeper

DSH 运行时版本管家：统一查看并管理 CLI、Node 运行时与桌面端三个层面的版本，在设置页提供检查更新、切换与回滚。

## 能力

- **状态总览**：CLI 已安装版本 / npm dist-tag 通道最新版本；Node 运行时版本与 `engines.node` 匹配情况；桌面端已安装版本 + stable/nightly feed 最新版本 + 已下载安装包路径。
- **检查更新**：运行保守自更新器（`~/.local/dsh-cli/check-update.js`）——同 major 内只升不降、staging 安装、`bin.js --version` 冒烟、原子切软链、旧版本目录保留。
- **切换版本**：把 CLI 切到指定同 major 新版（同样的 staging + 冒烟 + 原子翻转流程）。
- **回滚**：按 `state.json` 历史把 `current` 软链翻回上一版（从不删除任何版本目录）。
- **桌面端**：状态展示为主。桌面端通道（stable/nightly）切换由 Electron 原生壳 Bridge 管理，插件不做替换；已下载的安装包路径会给出提示（退出 App 后拖入 Applications 替换）。
- **Agent 工具**：`dsh_runtime_status` / `dsh_runtime_check` / `dsh_runtime_switch` / `dsh_runtime_rollback`，对话中也可直接操作。

## 保守策略（与 check-update.js 一致）

- CLI 只在同 npm major 内升级，且只升到更高版本；跨 major 需人工确认。
- Node 运行时仅在 `engines.node` 不满足时升级，且只升同 major。
- 任何操作都不自动删除旧版本；回滚依赖保留的版本目录。
- launchd 任务 `com.zhanghao.dsh-cli-update` 每天 9:17 自动跑一次检查。

## 设置页位置

设置 → 通用 → **运行时版本**（updates 组之后）：CLI / Node / 桌面端三行，各自带操作按钮。

## 数据来源

- CLI：`registry.npmjs.org` 的 `@deepseek-ai/dsh` dist-tags 与版本元数据。
- Node：`nodejs.org/dist/index.json`（仅在需要时）。
- 桌面端：`https://download.deepseek.com/dsh-desk/feeds/mac-arm64/` 的 stable / nightly feed。

## 故障排查

- 页面按钮无响应：确认 webserver 路由 `/dsh-runtime-keeper/*` 已注册（插件日志 `dsh-runtime-keeper: * route`）。
- 回滚按钮不可点：`state.json` 无历史（尚未发生过切换）。
- 桌面端显示"未找到"：App 不在 `~/Downloads/DeepSeek Harness.app` 或 `/Applications/DeepSeek Harness.app`。
