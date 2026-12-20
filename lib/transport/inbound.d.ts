import type { QqInputRegistry } from './qq-input-origin.ts';
import type { SessionManager } from '../session/index.ts';
import type { ImQQBotConfig } from '../config.ts';
import type { Logger } from '../types.ts';
import type { MiddlewareContext } from '@tencent-connect/qqbot-nodejs';
/**
 * 入站失败时的用户可见提示。
 *
 * 归档与占用都要说清"消息没有处理"并给出下一步；其余失败原因未知，
 * 只说没成功、请重发，不把内部错误文本抛给用户。
 */
export declare function sessionFailureReply(err: unknown): string;
/**
 * 处理 QQ 入站消息（已经过 SDK 中间件链）
 */
export declare function handleInbound(ctx: MiddlewareContext, manager: SessionManager, config: ImQQBotConfig, logger: Logger, inputs: QqInputRegistry): Promise<void>;
//# sourceMappingURL=inbound.d.ts.map