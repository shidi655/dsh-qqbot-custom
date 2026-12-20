/**
 * dsh-im-qqbot 插件配置 Schema
 */
import Schema from '@deepseek-ai/schemastery';
import { MESSAGE_HANDLING_MODES } from "./shared/message-handling-mode.js";
/** 访问控制子 Schema（独立导出：config 路由的服务端校验复用） */
export const AccessControlSchema = Schema.object({
    c2cMode: Schema.union(['open', 'allowlist', 'disabled']).default('open').description('C2C访问模式（默认开放）'),
    commandMode: Schema.union(['open', 'allowlist', 'disabled']).default('open').description('斜杠命令模式（所有人／白名单／关闭）'),
    c2cAllow: Schema.array(Schema.string()).default([]).description('C2C白名单（QQ OpenID）'),
    groupMode: Schema.union(['open', 'allowlist', 'disabled']).default('open').description('群聊访问模式（默认开放：群自带进群门槛 + @bot 触发）'),
    groupAllow: Schema.array(Schema.string()).default([]).description('群聊白名单（群 OpenID）'),
});
export const ConfigSchema = Schema.object({
    appId: Schema.string().default('').description('QQ 机器人 AppID'),
    appSecret: Schema.string().default('').description('QQ 机器人 AppSecret'),
    provider: Schema.string().description('LLM provider name'),
    model: Schema.string().description('Model name'),
    preset: Schema.string().description('Agent preset id'),
    cwd: Schema.string().description('Agent working directory (default ~/.dsh-qqbot/workspace)'),
    requireMention: Schema.boolean().default(true).description('群聊是否需要@bot触发'),
    persona: Schema.string().description('统一人格 system prompt（群聊私聊共用）'),
    memoryDir: Schema.string().description('本地记忆目录（MEMORY.md 所在文件夹，留空用插件数据目录）'),
    groupPrompt: Schema.string().description('群聊额外system prompt'),
    directPrompt: Schema.string().description('私聊额外system prompt'),
    textChunkLimit: Schema.number().default(4500).description('单条消息最大字符数'),
    streaming: Schema.boolean().default(true).description('是否启用流式输出（群聊始终不启用）'),
    sessionIdleTimeout: Schema.number().default(30 * 60 * 1000).description('会话闲置超时(ms)，<=0 不回收'),
    maxQueue: Schema.number().default(20).description('并发队列最大长度'),
    messageHandlingMode: Schema.union(MESSAGE_HANDLING_MODES).default('queue')
        .description('消息处理方式：排队=当前任务结束后处理新消息，插话=新消息补充到当前任务'),
    processingTimeoutMs: Schema.number().default(30 * 60 * 1000).description('处理超时(ms)，超时中断当前 turn；<=0 不超时'),
    askTimeoutMs: Schema.number().default(5 * 60 * 1000).description('待答问题超时(ms)，超时自动拒绝并提示'),
    historyLimit: Schema.number().default(10).description('群历史缓冲条数'),
    access: AccessControlSchema.default({
        c2cMode: 'open',
        c2cAllow: [],
        groupMode: 'open',
        groupAllow: [],
    }).description('访问控制'),
    showToolResults: Schema.boolean().default(false).description('是否展示工具调用成功结果（错误始终展示）'),
    quietMode: Schema.boolean().default(true).description('安静模式：只发最终回复与重要消息（审批/提问/报错/交付文件），不实时推送流式过程与工具结果'),
    debug: Schema.boolean().default(false),
    media: Schema.object({
        enabled: Schema.boolean().default(true).description('是否启用富媒体理解（图片/视频下载 + 工具分析）'),
        maxMB: Schema.number().default(200).description('富媒体下载大小上限(MB)'),
        ttlHours: Schema.number().default(24).description('富媒体存活时长(小时)，0=永不过期'),
    }).default({
        enabled: true,
        maxMB: 200,
        ttlHours: 24,
    }).description('富媒体理解配置'),
    vision: Schema.object({
        enabled: Schema.boolean().default(false).description('是否启用视觉理解（qqbot_describe_image 工具）'),
        provider: Schema.string().default('').description('视觉模型 provider（dsh 注册的 llm adapter，如 pi-ai）'),
        model: Schema.string().default('').description('视觉模型 id（如 qwen-vl-max）'),
        defaultPrompt: Schema.string().default('Describe this image in detail.').description('默认描述 prompt'),
        maxBytes: Schema.number().default(10 * 1024 * 1024).description('图片字节上限'),
        maxTokens: Schema.number().default(1024).description('输出 token 上限'),
        timeoutMs: Schema.number().default(120000).description('视觉调用超时(ms)'),
    }).default({
        enabled: false,
        provider: '',
        model: '',
        defaultPrompt: 'Describe this image in detail.',
        maxBytes: 10 * 1024 * 1024,
        maxTokens: 1024,
        timeoutMs: 120000,
    }).description('视觉理解配置'),
    sendFile: Schema.object({
        restrictPaths: Schema.boolean().default(true).description('是否启用路径白名单（默认 true，仅允许 media + cwd + extraRoots）'),
        extraRoots: Schema.array(Schema.string()).default([]).description('额外允许访问的根目录'),
        sendPresentedFiles: Schema.boolean().default(true).description('是否将 present 声明的交付文件发送到当前会话'),
        maxFiles: Schema.number().default(4).description('单轮最多投递的交付文件数'),
    }).default({
        restrictPaths: true,
        extraRoots: [],
        sendPresentedFiles: true,
        maxFiles: 4,
    }).description('附件发送配置'),
    notifyScope: Schema.union(['c2c', 'group']).default('c2c').description('固定通知目标类型（私聊 / 群）'),
    notifyTargetId: Schema.string().default('').description('固定通知目标 OpenID（留空=不推送）'),
    notifyOnComplete: Schema.boolean().default(false).description('任务完成时推送 QQ'),
    notifyOnError: Schema.boolean().default(false).description('任务异常时推送 QQ'),
    notifyApproval: Schema.boolean().default(false).description('把非 QQ 会话的审批请求推送到 QQ 固定目标'),
    notifyApprovalAllow: Schema.array(Schema.string()).default([]).description('允许点击审批按钮的 QQ OpenID'),
    notifyQuestion: Schema.boolean().default(false).description('把非 QQ 会话的提问也推送到 QQ 固定目标'),
    notifyQuestionAllow: Schema.array(Schema.string()).default([]).description('允许回答推送提问的 OpenID'),
    notifyIncludeSubagents: Schema.boolean().default(false).description('是否推送子 agent / 后台任务的轮末状态'),
    notifySummaryLimit: Schema.number().default(4500).description('完成通知里附带的最终回复最大字符数（0=不带正文）'),
    approvalGuiFirstMs: Schema.number().default(5 * 60 * 1000).description('非 QQ 会话审批先给 DSH GUI 处理的等待时长(ms)，超时才回退 QQ'),
    proactiveDelivery: Schema.object({
        externalTurns: Schema.union(['off', 'c2c', 'all']).default('c2c')
            .description('非 QQ 输入（如桌面续聊）的回合是否推送到 QQ：off=不推送，c2c=仅私聊，all=私聊和群聊'),
    }).default({
        externalTurns: 'c2c',
    }).description('主动推送策略（定时任务等服务回合始终推送）'),
});
//# sourceMappingURL=config.js.map
