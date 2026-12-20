# 肥鱼机器人 —— DSH QQ 插件定制版（@local/dsh-qqbot-custom）

本仓库是 QQ 机器人「大肥鱼」的插件代码备份。它基于 [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）与上游 `@tencent-connect/dsh-qqbot` 二次开发，把 DSH 接入 QQ 私聊与群聊，并定制了远程会话管理、通知、审批与表格渲染等功能。

- 版本：`0.5.6-custom.1`（`package.json`）
- 运行形态：DSH 宿主内 Node.js 插件（ESM），入口 `lib/index.js`
- 源码现状：`lib/` 下为编译后的 `.js`（含 `.d.ts`、`client.js` 等），本仓库即以此为准；无上游 TS 源码。
- 关键模块：
  - `lib/gateway/`：网关启动、事件引导、会话接入
  - `lib/session/session-manager.js`：会话管理与 `/new` `/use` `/sessions` 切换
  - `lib/commands/`：私聊命令（会话、通知、日程等）
  - `lib/notify/global-bridge.js`：全局事件桥（完成/异常通知、会话名、安静模式）
  - `lib/transport/`：消息收发、QQ Markdown 表格转换（`qq-markdown.js`）、附件
  - `lib/features/`：提问/审批通道、渲染
  - `lib/runtime/`：配置路由与热重载
  - `lib/memory/`：本地长期记忆（`MEMORY.md`）
  - `lib/client.js`：设置页客户端脚本
- 配置文件模板：`cordis.yml`、`cordis.patch.yml`（其中的凭据均为 `${ENV}` / `__FROM_ENV__` 占位符）
- 依赖见 `package.json`；`node_modules/` 与 sourcemap、依赖备份目录均未纳入本仓库。

## 安装（参考）

1. 将本目录放到 DSH profile 的插件目录（或 `~/.dsh/plugins/dsh-qqbot-custom`），并在 profile 的 `cordis.patch.yml` 中通过 `im-qqbot` 段加载；
2. 在 profile 配置或环境变量（`QQBOT_APPID` / `QQBOT_SECRET`）中填入自己的 QQ 机器人凭据与模型配置；
3. 重新加载插件或用插件 `/config` 触发 HMR 生效。

## 脱敏说明（重要）

本备份副本在上传前已做脱敏处理，**不包含任何真实凭据或敏感信息**：

- QQ `appId` / `appSecret`、模型 `apiKey` → 源文件里本就只使用环境变量占位符，仓库中保持占位符形态；
- 本机 profile 路径、用户目录、QQ 号 / openid / 群号 / 服务器地址等 → 未包含；
- `MEMORY.md` 等记忆文件、会话数据、日志、`node_modules`、依赖备份目录 → 未上传。

部署时请使用自己的凭据与配置。
