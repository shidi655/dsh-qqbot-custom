/**
 * 本地记忆 — 一份跨对话保留的 Markdown，存在项目目录下。
 *
 *   - 文件固定为 <memoryDir>/MEMORY.md，路径由配置决定，工具不接受外部路径
 *     （避免模型被诱导写到别处）。
 *   - 每轮 system-prompt/assemble 时把当前记忆注入为一段 section（全局一份，
 *     群聊私聊共用，配合「人格统一」）。
 *   - 模型通过 qqbot_memory 工具（read / append / replace）自己维护内容。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { homedir } from 'node:os';

export const MEMORY_FILE_NAME = 'MEMORY.md';
export const MEMORY_TOOL_NAME = 'qqbot_memory';
/** 单次 read / 注入的字符上限，防止记忆文件膨胀把上下文撑爆 */
const READ_MAX = 12000;
const INJECT_MAX = 6000;

/** 记忆目录：配置显式指定优先，否则回落到插件数据目录（~/.dsh-qqbot/memory）。 */
export function memoryDir(config) {
    const configured = config?.memoryDir;
    return typeof configured === 'string' && configured.trim().length > 0
        ? resolve(configured.trim())
        : resolve(homedir(), '.dsh-qqbot', 'memory');
}

export function memoryFile(config) {
    return join(memoryDir(config), MEMORY_FILE_NAME);
}

/** 读记忆全文；不存在返回空串。失败只记日志、不阻断对话。 */
export function readMemory(config, logger) {
    const file = memoryFile(config);
    try {
        if (!existsSync(file))
            return '';
        let text = readFileSync(file, 'utf8');
        if (text.length > READ_MAX)
            text = text.slice(0, READ_MAX) + '\n…（记忆已截断）';
        return text;
    }
    catch (err) {
        logger?.warn?.(`qqbot_memory: 读取失败 ${err instanceof Error ? err.message : String(err)}`);
        return '';
    }
}

function ensureDir(config) {
    const dir = memoryDir(config);
    mkdirSync(dir, { recursive: true });
    return dir;
}

/** 本地时间戳（不用 toISOString，避免 UTC 与用户所在时区差 8 小时）。 */
function stamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * 生成注入到 system prompt 的记忆 section。
 * 总是返回（哪怕记忆为空），好让模型第一轮就知道有 qqbot_memory 工具可用。
 * 由 SessionManager 在 `findByAgent` 守卫之后调用，只作用于 QQ 会话。
 */
export function memoryPromptSection(config, logger) {
    const raw = readMemory(config, logger);
    const body = raw.trim() ? raw.trim() : '（目前还没记下东西。）';
    const text = body.length > INJECT_MAX
        ? body.slice(0, INJECT_MAX) + '\n…（已截断，用 qqbot_memory 的 read 看全文）'
        : body;
    return {
        name: 'qqbot:memory',
        order: 80,
        text: `【你的本地记忆】存在项目目录里、跨对话保留。当前内容：\n\n${text}\n\n`
            + `用 qqbot_memory 工具（action: read / append / replace）读写它。`
            + `只记真正跨对话有用的：用户的偏好、约定、你答应过要做的事、反复出现的事实；`
            + `别记寒暄、别重复、别把整段对话塞进来。要改之前不确定就先 read 看一眼。`
            + `别把这份记忆原样念给用户，也别主动跟用户提「记忆文件」这几个字。`,
    };
}

/** 注册 qqbot_memory 工具（tools 服务缺失时优雅降级，不阻断插件启动）。 */
export function registerMemoryTool(ctx, config, logger) {
    let tools;
    try {
        tools = ctx.get('tools');
    }
    catch {
        tools = undefined;
    }
    if (!tools?.register) {
        logger?.warn?.('im-qqbot: tools 服务不可用，qqbot_memory 工具未注册');
        return;
    }
    const definition = {
        name: MEMORY_TOOL_NAME,
        description: 'Read and write your own local memory file (MEMORY.md in the project folder), '
            + 'kept across conversations. Use "read" to see what you remember, "append" to add one '
            + 'durable fact, "replace" to rewrite the whole file. Only store things that matter '
            + 'across conversations (user preferences, agreements, stable facts), not chit-chat.',
        parameters: {
            type: 'object',
            properties: {
                action: {
                    type: 'string',
                    enum: ['read', 'append', 'replace'],
                    description: 'read = show current memory; append = add one durable fact; replace = overwrite the whole file.',
                },
                content: {
                    type: 'string',
                    description: 'Required for append/replace. append: one concise durable fact. replace: the full new Markdown.',
                },
            },
            required: ['action'],
            additionalProperties: false,
        },
        output: {
            schema: {
                type: 'object',
                properties: {
                    action: { type: 'string' },
                    path: { type: 'string' },
                    content: { type: 'string' },
                },
                required: ['action', 'path', 'content'],
                additionalProperties: false,
            },
            render: (_args, value) => [{
                type: 'text',
                text: value.action === 'read'
                    ? `当前记忆（${value.path}）：\n${value.content}`
                    : `记忆已${value.action === 'append' ? '追加' : '重写'}，当前全文：\n${value.content}`,
            }],
        },
        async execute(args) {
            const { action, content } = args ?? {};
            const file = memoryFile(config);
            if (action === 'read') {
                return { action: 'read', path: file, content: readMemory(config, logger) || '（还没有记忆）' };
            }
            if (typeof content !== 'string' || content.length === 0) {
                throw new Error('qqbot_memory: append/replace 需要非空 content');
            }
            ensureDir(config);
            if (action === 'append') {
                const line = `- [${stamp()}] ${content.trim().replace(/\s*\n\s*/g, ' ')}\n`;
                appendFileSync(file, line, 'utf8');
            }
            else if (action === 'replace') {
                writeFileSync(file, content.endsWith('\n') ? content : content + '\n', 'utf8');
            }
            else {
                throw new Error(`qqbot_memory: 未知 action: ${action}`);
            }
            return { action, path: file, content: readMemory(config, logger) };
        },
    };
    tools.register(definition);
    logger?.info?.(`im-qqbot: ${MEMORY_TOOL_NAME} 工具已注册 (dir=${memoryDir(config)})`);
}
