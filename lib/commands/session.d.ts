/**
 * 会话相关命令
 *
 * - /new（别名 /reset /clear）：开始新会话（换新 sessionId）
 * - /compact：原地压缩会话历史（保留 sessionId，摘要替换旧历史）
 * - /unarchive（别名 /restore）：取消当前会话的归档
 *
 * 三者都对应底层 dsh agent 能力，分类为 agent（通用能力）。
 */
import type { CommandDeps, CategorizedCommand } from './types.ts';
/** /new（别名 /reset /clear）— 开始新会话 */
export declare function newCommand({ manager }: CommandDeps): CategorizedCommand;
/**
 * /unarchive（别名 /restore）— 取消当前会话的归档
 *
 * 归档会话的消息会被宿主门禁丢弃（不进会话、模型不跑），在 QQ 里除了开新会话
 * 没有别的出路；这条命令把「去 DSH 手动取消归档」这一步搬到聊天里。
 */
export declare function unarchiveCommand({ manager }: CommandDeps): CategorizedCommand;
/** /compact — 原地压缩会话历史 */
export declare function compactCommand({ manager }: CommandDeps): CategorizedCommand;
//# sourceMappingURL=session.d.ts.map