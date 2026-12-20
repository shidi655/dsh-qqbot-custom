/**
 * 网关连接状态持有者 —— 以 SDK 的 connectionState 为准，补上设置页要展示的上下文。
 *
 * SDK 自己维护状态机。一次重连失败的事件不同：socket 断开是「error → disconnected」，
 * 连接建立阶段失败（取不到令牌 / 网关地址、握手失败）只有 error。
 * 插件只做两件事：get() 直读 SDK 现值；记录重连次数与断连原因。
 *
 * bind 端点在 bot 创建之前注册，attach 之前按 connecting 展示。
 */
import type { QQBot } from '@tencent-connect/qqbot-nodejs';
import type { BotConnectionInfo } from '../shared/bind-protocol.ts';
export interface ConnectionStatus {
    /** 当前连接详情；attach 之前为 connecting */
    get(): BotConnectionInfo;
    /** 绑定 SDK 实例并订阅其连接/断连事件（bot.start() 之前调用一次） */
    attach(bot: QQBot): void;
    /** bot.start() 被拒绝：SDK 此时已置为 disconnected，但不会发 disconnected 事件，原因由这里补 */
    recordStartFailure(error: unknown): void;
}
/** 把断连事件转成用户可读的原因文案（跟在状态词后面，不用协议术语） */
export declare function describeDisconnect(code: number, reason: string): string;
/**
 * 判断失败是否因为凭据无效（启动失败，或重连时重新取令牌被拒）。
 * SDK 把响应体原样拼进消息（Failed to get access_token: {"code":100016,...}），只能解析消息。
 */
export declare function isInvalidCredentials(message: string): boolean;
export declare function createConnectionStatus(): ConnectionStatus;
//# sourceMappingURL=connection-status.d.ts.map