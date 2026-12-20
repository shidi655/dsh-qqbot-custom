/**
 * dsh-im-qqbot 插件配置 Schema
 */
import Schema from '@deepseek-ai/schemastery';
import { type MessageHandlingMode } from './shared/message-handling-mode.ts';
export interface AccessControlConfig {
    /** C2C 访问模式 */
    c2cMode: 'open' | 'allowlist' | 'disabled';
    /** C2C 白名单（user openid） */
    c2cAllow: string[];
    /** 群聊访问模式 */
    groupMode: 'open' | 'allowlist' | 'disabled';
    /** QQ 斜杠命令模式，缺省所有获准接入的发送者可用 */
    commandMode?: 'open' | 'allowlist' | 'disabled';
    /** 群聊白名单（group openid） */
    groupAllow: string[];
}
export interface MediaConfig {
    /** 是否启用富媒体理解（图片/视频下载 + 工具分析） */
    enabled: boolean;
    /** 富媒体下载大小上限（MB），默认 200 */
    maxMB: number;
    /** 富媒体存活时长（小时，TTL），默认 24，0 = 永不过期 */
    ttlHours: number;
}
export interface VisionConfig {
    /** 是否启用视觉理解（qqbot_describe_image 工具） */
    enabled: boolean;
    /** 视觉模型 provider（dsh 注册的 llm adapter，如 pi-ai） */
    provider: string;
    /** 视觉模型 id（如 qwen-vl-max） */
    model: string;
    /** 默认描述 prompt（调用未显式指定时使用） */
    defaultPrompt: string;
    /** 图片字节上限，默认 10MB */
    maxBytes: number;
    /** 输出 token 上限 */
    maxTokens: number;
    /** 视觉调用超时(ms) */
    timeoutMs: number;
}
/** 附件发送配置（qqbot_send_file 工具与 present 交付物投递共用） */
export interface SendFileConfig {
    /** 是否启用路径白名单（默认 true，仅允许 media + cwd + extraRoots；关闭则任意路径） */
    restrictPaths: boolean;
    /** 额外允许访问的根目录（media 和 agent cwd 始终默认允许） */
    extraRoots: string[];
    /** 是否把 present 声明的交付文件在轮末发送到当前会话 */
    sendPresentedFiles: boolean;
    /** 单轮最多投递的交付文件数 */
    maxFiles: number;
}
/**
 * 会话忙时新消息的处理方式（定义与枚举单一来源见 shared/message-handling-mode.ts）。
 */
export type { MessageHandlingMode } from './shared/message-handling-mode.ts';
/**
 * 非 QQ 读者输入（如桌面端续聊 QQ 会话）的回合是否主动推送到 QQ。
 * - off：不推送，回复只留在发起的界面；
 * - c2c：只推送私聊会话（默认，避免桌面上的私人操作出现在群里）；
 * - all：私聊和群聊都推送。
 */
export type ExternalTurnDelivery = 'off' | 'c2c' | 'all';
/** 主动推送策略（定时任务等服务回合始终主动推送） */
export interface ProactiveDeliveryConfig {
    externalTurns: ExternalTurnDelivery;
}
export interface ImQQBotConfig {
    /** QQ Bot AppID */
    appId: string;
    /** QQ Bot AppSecret */
    appSecret: string;
    /** dsh LLM 提供商名称 */
    provider?: string;
    /** 模型名称 */
    model?: string;
    /** Agent preset id */
    preset?: string;
    /** Agent 工作目录（缺省 ~/.dsh-qqbot/workspace，不随宿主进程 cwd） */
    cwd?: string;
    /** 是否启用群消息 @mention 门控 */
    requireMention: boolean;
    /** 群聊额外 system prompt */
    groupPrompt?: string;
    /** 私聊额外 system prompt */
    directPrompt?: string; /** 单条消息最大长度（QQ 限制约 5000 字符） */
    textChunkLimit: number;
    /** 是否启用流式输出（群聊始终不启用） */
    streaming: boolean;
    /** 每会话最大闲置时长(ms)，超时自动回收；<=0 表示不回收 */
    sessionIdleTimeout: number;
    /** 并发队列最大长度（queue 模式：忙时缓冲合并的上限） */
    maxQueue: number;
    /** 消息处理方式：排队（当前任务结束后处理新消息）／插话（补充到当前任务） */
    messageHandlingMode: MessageHandlingMode;
    /** 处理超时(ms)，超时中断当前 turn；<=0 表示不超时 */
    processingTimeoutMs: number;
    /** 待答问题超时(ms)，超时自动拒绝并提示（ask_user_question） */
    askTimeoutMs: number;
    /** 群历史缓冲条数 */
    historyLimit: number;
    /** 访问控制 */
    access: AccessControlConfig;
    /** 是否展示工具调用成功结果（工具错误始终展示） */
    showToolResults: boolean;
    /** 调试模式 */
    debug: boolean;
    /** 富媒体理解（图片/视频） */
    media: MediaConfig;
    /** 视觉理解（qqbot_describe_image 工具，走 dsh llm + attachments） */
    vision: VisionConfig;
    /** 附件发送（qqbot_send_file 工具与交付物投递共用） */
    sendFile: SendFileConfig;
    /** 主动推送策略 */
    proactiveDelivery: ProactiveDeliveryConfig;
}
/** 访问控制子 Schema（独立导出：config 路由的服务端校验复用） */
export declare const AccessControlSchema: Schema<AccessControlConfig>;
export declare const ConfigSchema: Schema<ImQQBotConfig>;
//# sourceMappingURL=config.d.ts.map