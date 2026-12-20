/**
 * 本地记忆 —— 跨对话保留的 MEMORY.md，落在 config.memoryDir（留空用插件数据目录）。
 * 提供 qqbot_memory 工具：读/追加记忆。只记稳定偏好、约定、答应过的事。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { resolvePluginHome } from "../shared/dirs.js";
export const MEMORY_FILE_NAME = 'MEMORY.md';
export const MEMORY_TOOL_NAME = 'qqbot_memory';
function defaultHeader() {
    return '# 大肥鱼的本地记忆\n\n这份文件跨对话保留，由机器人自己用 `qqbot_memory` 工具维护。只记真正跨对话有用的东西：人的偏好、约定、答应过要做的事、反复出现的事实。寒暄和一次性内容不要往里塞。\n';
}
export function memoryDir(config) {
    const configured = String(config?.memoryDir ?? '').trim();
    return configured ? resolve(configured) : join(resolvePluginHome(process.env.QQBOT_DATA_DIR), 'memory');
}
export function memoryFile(config) {
    return join(memoryDir(config), MEMORY_FILE_NAME);
}
export function readMemory(config, logger) {
    const file = memoryFile(config);
    try {
        if (!existsSync(file)) return '';
        return readFileSync(file, 'utf8');
    }
    catch (err) {
        logger?.warn?.(`im-qqbot: 读取本地记忆失败: ${err instanceof Error ? err.message : String(err)}`);
        return '';
    }
}
export function memoryPromptSection(config, logger) {
    const text = readMemory(config, logger).trim();
    if (!text) return '[本地记忆为空]';
    return `[本地记忆开始]\n${text}\n[本地记忆结束]`;
}
export function registerMemoryTool(ctx, config, logger) {
    const tools = ctx.get('tools') ?? ctx.tools;
    if (!tools?.register) {
        logger?.warn?.('im-qqbot: tools 服务不可用，qqbot_memory 工具未注册');
        return;
    }
    const file = memoryFile(config);
    const definition = {
        name: MEMORY_TOOL_NAME,
        description: '读写本地长期记忆（MEMORY.md）。action=read 返回当前记忆；action=append 追加一条（content 必填，自动加日期）；action=replace 用 content 整体替换文件。只在用户明确说"记住/以后都这样"或发现稳定偏好、约定时写入；别记寒暄和一次性内容。',
        parameters: {
            type: 'object',
            properties: {
                action: { type: 'string', description: '操作：read / append / replace（默认 read）' },
                content: { type: 'string', description: '写入内容（append 时是一条记忆；replace 时是完整文件正文）' },
            },
            additionalProperties: false,
        },
        output: {
            schema: {
                type: 'object',
                properties: {
                    path: { type: 'string' },
                    content: { type: 'string' },
                    characters: { type: 'integer' },
                },
                required: ['path', 'content', 'characters'],
                additionalProperties: false,
            },
            render: (_args, value) => [{ type: 'text', text: value.content }],
        },
        async execute(args) {
            const action = typeof args?.action === 'string' ? args.action.toLowerCase() : 'read';
            const content = typeof args?.content === 'string' ? args.content : '';
            mkdirSync(dirname(file), { recursive: true });
            if (action === 'append') {
                if (!content.trim()) throw new Error('qqbot_memory: append 需要非空 content');
                let current = existsSync(file) ? readFileSync(file, 'utf8') : defaultHeader();
                if (!current.endsWith('\n')) current += '\n';
                const now = new Date();
                const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
                const entry = content.trim();
                const line = /^[-*]\s/.test(entry) ? entry : `- [${stamp}] ${entry}`;
                current += line + '\n';
                writeFileSync(file, current, 'utf8');
                return { path: file, content: `已记入本地记忆（${line}）`, characters: current.length };
            }
            if (action === 'replace') {
                const next = content.trim() ? (content.endsWith('\n') ? content : content + '\n') : defaultHeader();
                writeFileSync(file, next, 'utf8');
                return { path: file, content: `本地记忆已更新（${next.length} 字符）`, characters: next.length };
            }
            const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
            return { path: file, content: text || '（本地记忆为空）', characters: text.length };
        },
    };
    tools.register(definition);
    logger?.info?.(`im-qqbot: qqbot_memory 工具已注册 (${file})`);
}
