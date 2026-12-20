# 2026-12-21 上游同步（custom.2）

上游来源：[`tencent-connect/dsh-qqbot`](https://github.com/tencent-connect/dsh-qqbot) GitHub `main`（npm 最新仍为 0.5.6；main 在 0.5.6 后新增 9 个提交）。

本定制 fork 保留本地独有功能（安静模式、本地记忆/人格、全局通知桥、定时提醒/任务、/sessions /use、通知开关、DSH 优先审批回退、测试消息按钮、QQ 表格转换等），选择性合入以下上游改进：

- 提问超时提示：宿主 `ask_user_question` 限时等待到期（`ASK_TIMED_OUT`）时，QQ 提示“提问等待已超时，任务将继续进行”，不留假等待按钮。
- 提问选项按钮可用：按钮 `group_id` 改为短纯字母 `question`（上游 #56，修复平台拒收导致降级成纯文本的问题）；保留定制 nonce 校验。
- 互动事件先回应再分发：新增 `gateway/interaction-router.js`，按钮/快捷菜单先 ack，再路由到 QQ 问答/审批通道；异常只记录，不再让按钮转圈。
- 工具晚注册：`qqbot_describe_image` / `qqbot_send_file` / `qqbot_memory` 通过 `ctx.inject` 等宿主工具服务生效后再注册。
- `qqbot_send_file` 目标限制：显式 `target` 只能是当前会话的对端（不能发给任意 QQ 用户/群）；保留定制回退：非 QQ 会话且未传 `target` 时仍可回退到配置的固定通知目标（`notifyTargetId`）。
- `/model` 增强：按提供方分组显示模型、支持推理强度显示/切换/校验、原地切换当前会话模型（老宿主或失败降级 fork 重建）、把模型偏好写回会话记录（修复已建立会话仍用旧模型），fork 后子会话补挂工作区；`/model` 显示模型列表不再跳变。
- 宿主兼容（DSH 0.3.0）：`host/adapter.js` 每次现取 `agentPresets.serviceFor`，`buildForkSeed` 从 `@deepseek-ai/dsh-session` 包根读取（保留 `./fork` 回退）；`@deepseek-ai/dsh-session` 的 `./fork` 仅旧宿主导出。
- 设置页新能力：会话闲置回收开关+时长下拉（默认不回收，`sessionIdleTimeout=0`；运行时 `config-routes.js` 白名单加入该键并用 `isSessionIdleTimeoutMs` 校验）；设置页账号卡片增加“常见问题/意见反馈”入口（上游链接）。保留定制“测试消息”按钮、通知字段等扩展。
- `ConfigSchema` 默认 `sessionIdleTimeout=0`（上游同步）；保留自定义配置 `quietMode`、`notify*`、`persona`、`memoryDir`、`approvalGuiFirstMs` 及其 RPC 白名单/校验。

**明确未合入**：上游把 `sendFile` / 提问等交互改为仅当前会话的安全限制，其中 `qqbot_send_file` 的显式 target 限制已合入；但上游原生 `ModelResolver` 里“无偏好时不写会话模型”与定制 `/model` 行为（本地偏好优先覆盖会话记录）有差异，已按上游最新实现同步并在 `session-manager.js` 加回 `recordModelOverride` 以保证 `/model` 生效。上游没有内置 `notify*`、安静模式、记忆、定时、SCHEDULE 等定制模块，本 fork 继续保留这些本地提交。
