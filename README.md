# 肥鱼机器人 —— DSH QQ 插件定制版（`@local/dsh-qqbot-custom`）

本仓库是 QQ 机器人「大肥鱼」的 DSH 插件代码备份，**Fork 自 [`tencent-connect/dsh-qqbot`](https://github.com/tencent-connect/dsh-qqbot)**（上游 `@tencent-connect/dsh-qqbot` v0.5.5），在此基础上二次开发并运行于 [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)。

- **版本**：`0.5.6-custom.1`（见 `package.json`），入口 `lib/index.js`。
- **源码形态**：`lib/` 下为编译后的 `.js`（含 `.d.ts`、`client.js` 等），本仓库即以此为准。
- **配置模板**：`cordis.yml`、`cordis.patch.yml`，其中的凭据均为环境变量占位符（`${QQBOT_APPID}` / `${QQBOT_SECRET}` 等）。
- **未纳入**：`node_modules/`、sourcemap、依赖备份目录、`MEMORY.md` 等记忆文件、会话数据与日志。
- **脱敏**：本备份不包含任何真实凭据、QQ 号 / openid / 群号、服务器地址或本机路径。
