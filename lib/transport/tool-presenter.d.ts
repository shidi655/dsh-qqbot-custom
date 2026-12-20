/**
 * 工具调用结果 → Markdown 格式化
 *
 * 适配 QQ 消息通道：优先用工具自定义的 presentResult 视图，
 * fallback 到结果文本。错误始终展示，成功结果按 config 开关。
 *
 * 数据形态对齐 dsh 的 tool/result 事件（SessionEventMap['tool/result']）：
 * message 是 ToolResultMessage，content 直接是 ContentBlock[]（如 { type: 'text', text }），
 * 失败标记在 message.isError，工具私有呈现元数据在 data.meta。
 */
/** dsh-tools 主机平面注册表（presentResult 能力） */
export interface ToolsRegistryLike {
    get(name: string, scope?: unknown): {
        presentResult?(args: unknown, result: ToolResultInput): unknown;
    } | undefined;
}
/** 结果内容块（呈现需要的子集：文本块） */
export interface ToolContentBlock {
    type: string;
    text?: string;
}
/** presentResult 的入参（dsh-tools ToolResult 的结构化子集） */
export interface ToolResultInput {
    content: ToolContentBlock[];
    isError: boolean;
    meta?: unknown;
}
/** 工具结果事件数据（tool/result 的 data） */
export interface ToolResultData {
    message?: {
        content?: ToolContentBlock[];
        isError?: boolean;
    };
    error?: {
        name: string;
        code: string;
        reason?: string;
    };
    meta?: unknown;
}
/**
 * 将工具调用结果格式化为 Markdown 文本
 *
 * 返回 null 表示无需发送（无内容）。
 */
export declare function formatToolResult(name: string, rawArgs: string, data: ToolResultData, toolsRegistry: ToolsRegistryLike | undefined, agent: unknown): string | null;
//# sourceMappingURL=tool-presenter.d.ts.map