/**
 * 会话管理命令 —— 让 QQ 对话能列出 / 切换到宿主里的其它会话。
 *
 * 宿主侧：sessionQuery.listSessions() 给出「live + 已落盘」的完整会话语料（跨项目），
 *         workspaceRegistry.archivedSessionIds 给归档列表，agents.get(id) 给在线状态，
 *         sessionTitle.rename() 给新会话命名。
 * 切换的本质：改 model-prefs.json 里 `qqbot:<appId>:<scope>:<peerId> → sessionId` 的映射，
 *         下次 getOrCreate 会 agents.get / agents.resume 到那个会话；并不新建 DSH 会话。
 *
 * 个人用 / 工作侧：仅 c2c 可用；文案干练，不带人格口吻。
 */
import { getScopePeer, sendMarkdownChunked } from "../shared/index.js";

/** 惰性取宿主服务（host adapter 的 globalService 已 try/catch，服务未挂载返回 undefined） */
function services(manager) {
    const svc = (name) => manager.host?.globalService?.(name);
    return {
        query: svc('sessionQuery'),
        workspace: svc('workspaceRegistry'),
        titles: svc('sessionTitle'),
        agents: manager.agents,
    };
}

function shortId(id) {
    const s = String(id ?? '');
    // 宿主 id 形如 session-<uuid>：去掉前缀再取 8 位，否则全是 "session-"
    const bare = s.startsWith('session-') ? s.slice(8) : s;
    return bare.slice(0, 8);
}

/** readTitle 返回的是 title snapshot 对象（{title:{title,...}}）或 undefined，做防御式取值 */
function titleText(t) {
    if (typeof t === 'string')
        return t;
    if (t && typeof t === 'object') {
        const inner = t.title;
        if (typeof inner === 'string')
            return inner;
        if (inner && typeof inner === 'object' && typeof inner.title === 'string')
            return inner.title;
    }
    return '';
}

/** 冷会话读标题可能读大盘，加短超时兜底；失败一律当作「无标题」 */
async function readTitle(query, id, ms = 8000) {
    if (typeof query?.readTitle !== 'function')
        return '';
    let timer;
    try {
        const t = await Promise.race([
            Promise.resolve(query.readTitle(id)),
            new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); }),
        ]);
        return titleText(t).trim();
    }
    catch {
        return '';
    }
    finally {
        if (timer)
            clearTimeout(timer);
    }
}

/**
 * 取会话「最后对话时间」——对齐 GUI 会话列表口径：
 * GUI 用 Math.max(header.createdAt, metadata.lastPromptAt)，lastPromptAt =
 * 最后一条 user/message 事件的 time。这里倒序找最后一条 user/message 的 time；
 * 找不到再退回最后一条任意事件 time；再不行返回 0（调用方回退 createdAt）。
 */
async function lastActivity(query, id, ms = 8000) {
    if (typeof query?.listEvents !== 'function')
        return 0;
    let timer;
    try {
        const events = await Promise.race([
            Promise.resolve(query.listEvents(id)),
            new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); }),
        ]);
        if (!Array.isArray(events) || events.length === 0)
            return 0;
        let t = 0;
        for (let i = events.length - 1; i >= 0; i--) {
            if (events[i]?.type === 'user/message') {
                const v = events[i].time;
                if (Number.isFinite(v) && v > 0) { t = v; break; }
            }
        }
        if (!t) {
            const last = events[events.length - 1]?.time;
            t = Number.isFinite(last) && last > 0 ? last : 0;
        }
        return t;
    }
    catch {
        return 0;
    }
    finally {
        if (timer)
            clearTimeout(timer);
    }
}

function timeText(ms) {
    if (!Number.isFinite(ms) || ms <= 0)
        return '';
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 去掉会破坏 markdown 排版的字符，压成一行 */
function safe(s) {
    return String(s ?? '').replace(/[`*\[\]_\\]/g, '').replace(/\s+/g, ' ').trim();
}

function cwdName(h) {
    const parts = String(h?.cwd ?? '').split(/[\\/]+/).filter(Boolean);
    return parts.length ? parts[parts.length - 1] : '—';
}

/** 只列顶层、有 cwd 的会话（排除子 agent / 委派会话） */
function topLevel(records) {
    return (records ?? []).filter((r) => {
        const h = r?.header;
        if (!h || typeof h.id !== 'string')
            return false;
        if (h.cwd === undefined)
            return false;
        if (h.origin === 'subagent')
            return false;
        if (h.parentSession !== undefined && h.parentSession !== null)
            return false;
        if (typeof h.delegationDepth === 'number' && h.delegationDepth > 0)
            return false;
        return true;
    });
}

async function listRecords(query) {
    if (typeof query?.listSessions !== 'function')
        return { error: '会话查询服务当前不可用，稍后再试' };
    try {
        return { records: await query.listSessions() };
    }
    catch (err) {
        return { error: `读取会话列表失败：${err instanceof Error ? err.message : String(err)}` };
    }
}

/** 自动化任务工作区不列出（用户要求：定时/自动化会话不进会话列表） */
function isAutomation(h) {
    return String(h?.cwd ?? '').includes('自动化任务');
}

/**
 * 只管理活跃对话：顶层 + 有 cwd + 排除子 agent/委派 + 排除自动化工作区，
 * 再排除归档会话。/sessions 与 /use 共用同一个池。
 * 工作区归属与分组在 orderedSessions 里按 workspaceRegistry.list() 处理。
 */
function activeSessions(records, archived) {
    return topLevel(records).filter((r) =>
        !archived.has(r.header.id) && !isAutomation(r.header));
}

/** 超过该时长没有对话的会话视为「陈旧」，默认 14 天 */
const STALE_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * 「有序快照」：
 *  - 工作区归属取 workspaceRegistry.list()，只保留确实归属于某个工作区的会话
 *    （散落的 workspace / whale-work 等不属于任何工作区的不显示）
 *  - 隐藏超过两周没活跃的会话（归档动作由单独流程处理，这里只是不显示）
 *  - 按最后对话时间（事件日志最后一条 time）降序，取前 20 条
 * 不分组，纯平铺（用户要求：排版简单，按最后活跃时间排序）。
 * /sessions 用它编号（1..N），/use 的纯数字序号按同一个顺序取，保证一一对应。
 */
function workspaceIdSet(workspace) {
    const ids = new Set();
    try {
        for (const ws of (typeof workspace?.list === 'function' ? workspace.list() : [])) {
            for (const id of (Array.isArray(ws?.sessionIds) ? ws.sessionIds : [])) ids.add(id);
        }
    }
    catch { /* 工作区服务异常时不做归属过滤，避免误隐藏 */ }
    return ids;
}

async function orderedSessions(records, archived, query, workspace) {
    const active = activeSessions(records, archived);
    const wsIds = workspaceIdSet(workspace);
    const now = Date.now();
    // 并行取标题与最后对话时间（单条超时在各 helper 内部兜底）
    await Promise.all(active.map(async (r) => {
        const fallback = r.header.createdAt ?? 0;
        const t = await lastActivity(query, r.header.id);
        r._lastAt = t > 0 ? t : fallback;
        r._title = safe((await readTitle(query, r.header.id)) || cwdName(r.header)) || cwdName(r.header);
    }));
    return active
        // 工作区服务可用时，只显示确实归属于某个工作区的会话
        .filter((r) => (wsIds.size === 0 || wsIds.has(r.header.id)) && (now - r._lastAt) <= STALE_MS)
        .sort((a, b) => (b._lastAt ?? 0) - (a._lastAt ?? 0))
        .slice(0, 20);
}

/** /sessions（别名 /ls）—— 列出宿主会话，可 /use 切换 */
export function sessionsCommand({ manager, config }) {
    return {
        name: ['sessions', 'ls'],
        category: 'agent',
        scope: 'c2c',
        description: '列出活跃会话（含其它项目，排除归档），可 /use 切换过去接收任务',
        usage: '/sessions',
        handler: async (cmdCtx) => {
            const { query, workspace } = services(manager);
            const { records, error } = await listRecords(query);
            if (error)
                return error;
            const archived = new Set(workspace?.archivedSessionIds ?? []);
            // 只管理活跃对话：归档会话一律不列（它们会拒绝所有消息，切过去也无意义）
            const rows = await orderedSessions(records, archived, query, workspace);
            if (rows.length === 0)
                return '暂时没有可列出的活跃会话';
            const lines = [`**会话列表**（${rows.length} 条，按最后对话时间）`, ''];
            for (let i = 0; i < rows.length; i++) {
                const r = rows[i];
                const when = timeText(r._lastAt);
                lines.push(`${i + 1}. **${r._title}**${when ? ` · ${when}` : ''}`);
            }
            await sendMarkdownChunked(cmdCtx, lines.join('\n'), config.textChunkLimit);
            return { kind: 'noop' };
        },
    };
}

/** /use（别名 /switch）—— 把当前 QQ 对话切到指定宿主会话 */
export function useCommand({ manager }) {
    return {
        name: ['use', 'switch'],
        category: 'agent',
        scope: 'c2c',
        description: '切换当前 QQ 对话到指定活跃会话（在该会话里接收任务、回传结果）',
        usage: '/use <序号 或 会话ID 的前 8 位>',
        handler: async (cmdCtx) => {
            const { scope, peerId } = getScopePeer(cmdCtx);
            const raw = String(cmdCtx.command?.raw ?? '').trim();
            if (!raw)
                return '用法：/use <序号 或 会话ID 的前 8 位>，序号见 /sessions 列表';
            const { query, workspace } = services(manager);
            const { records, error } = await listRecords(query);
            if (error)
                return error;
            const archived = new Set(workspace?.archivedSessionIds ?? []);
            // 与 /sessions 共用同一个有序池，纯数字序号严格对应列表编号
            const rows = await orderedSessions(records, archived, query, workspace);
            const headers = rows.map((r) => r.header);
            const isNumeric = /^\d+$/.test(raw);
            let target;
            // 纯数字优先当 /sessions 列表序号（1..N）；越界则回退到文本匹配
            // （短 id 有可能恰好是纯数字，别把它误判成序号）
            if (isNumeric) {
                const idx = Number(raw) - 1;
                if (idx >= 0 && idx < rows.length)
                    target = headers[idx];
            }
            if (!target) {
                const token = raw.replace(/^\//, '').toLowerCase();
                // 列表里显示的是短 id（去掉 session- 前缀后的前 8 位），匹配时三条路：
                // 精确全 id / 去前缀后 startsWith / 短 id startsWith
                const exact = headers.find((h) => h.id.toLowerCase() === token);
                const matches = exact ? [] : headers.filter((h) => {
                    const id = h.id.toLowerCase();
                    const bare = id.startsWith('session-') ? id.slice(8) : id;
                    return id.startsWith(token) || bare.startsWith(token) || shortId(h.id).toLowerCase().startsWith(token);
                });
                if (!exact && matches.length === 0) {
                    if (isNumeric)
                        return `序号 ${raw} 不在列表里（当前共 ${rows.length} 条活跃会话），先用 /sessions 看看`;
                    return `没找到活跃会话「${token}」，先用 /sessions 看看列表（归档会话不在列表里，需先在 GUI 恢复）`;
                }
                if (!exact && matches.length > 1)
                    return `「${token}」匹配到多个会话，多给几位再试或用序号`;
                target = exact ?? matches[0];
            }
            const key = manager.sessionKey(scope, peerId);
            if (manager.currentSessionId(key) === target.id)
                return `当前已经在这个会话里了（${shortId(target.id)}）`;
            await manager.switchTo(scope, peerId, target.id);
            return [
                `✅ 已切换到会话 ${shortId(target.id)}（${safe(cwdName(target))}）。`,
                '接下来在 QQ 里发的消息会进这个会话，它的回复与完成通知也会回到 QQ。',
                '用 /sessions 查看全部、/use 切到别的会话、/new 新建一个。',
            ].join('\n');
        },
    };
}
