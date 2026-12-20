/**
 * 全局会话事件桥 —— 非 QQ 会话的轮末状态推送到固定 QQ 目标。
 * - 监听 session/event（{global:true}），跳过 QQ 自己的会话（由 transport/outbound 负责）；
 * - 完成通知附会话名（sessionQuery.readTitle）+ 最后一条 assistant/message 摘要；
 * - 安静完成：摘要含表格/代码块时不发正文，只发标题 + 一行提示（QQ 渲染超长表格会变代码）；
 * - 发送按 textChunkLimit 分块；单块限流/临时错误退避重试（304076 等无权限错误不重试）。
 */
import { extractTurnError } from "../transport/events.js";
import { cleanResult, finalReplyText } from "../transport/result-filter.js";
import { chunkMarkdownText } from "../transport/chunker.js";
import { toQQMarkdown } from "../transport/qq-markdown.js";
const DEFAULT_SUMMARY_LIMIT = 4500;
const DEDUP_WINDOW_MS = 1500;
export class GlobalEventBridge {
    manager;
    sender;
    logger;
    config;
    lastNotified = new Map();
    summaries = new Map();
    names = new Map();
    constructor(manager, sender, config, logger) {
        this.manager = manager;
        this.sender = sender;
        this.config = config;
        this.logger = logger;
    }
    fixedTarget() {
        const id = (this.config.notifyTargetId ?? '').trim();
        if (!id) return undefined;
        return { scope: this.config.notifyScope === 'group' ? 'group' : 'c2c', targetId: id, msgId: undefined };
    }
    install(ctx) {
        const self = this;
        ctx.on('session/event', (session, raw) => { self.onEvent(session, raw); }, { global: true });
        this.logger.info('im-qqbot: global event bridge installed (notify -> QQ)');
    }
    isSubagent(session) {
        const h = session?.header ?? {};
        if (h.origin === 'subagent') return true;
        if (h.parentSession !== undefined && h.parentSession !== null) return true;
        if (typeof h.delegationDepth === 'number' && h.delegationDepth > 0) return true;
        return false;
    }
    textOf(raw) {
        return finalReplyText(raw?.data?.message?.content);
    }
    safeName(s) {
        return String(s ?? '').replace(/[`*\[\]_\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
    }
    async sessionName(sessionId) {
        if (!sessionId || typeof sessionId !== 'string') return '';
        const cached = this.names.get(sessionId);
        if (cached !== undefined) return cached;
        const query = this.manager.host?.globalService?.('sessionQuery');
        if (typeof query?.readTitle !== 'function') return '';
        let timer;
        try {
            const t = await Promise.race([
                Promise.resolve(query.readTitle(sessionId)),
                new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 8000); }),
            ]);
            let title = t;
            if (t && typeof t === 'object') title = t.title;
            if (title && typeof title === 'object') title = title.title;
            const name = this.safeName(typeof title === 'string' ? title : '');
            if (name) this.names.set(sessionId, name);
            return name;
        }
        catch { return ''; }
        finally { if (timer) clearTimeout(timer); }
    }
    isRetryable(err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/304076|no\s*permission|无.*权限|invalid\s*appid/i.test(msg)) return false;
        return /429|限流|频率|too\s*many|rate\s*limit|busy|服务忙|timeout|超时|fetch\s*failed|network|econn|socket|500|502|503|504/i.test(msg);
    }
    async sendChunk(target, chunk) {
        const delays = [0, 2000, 4000];
        let lastErr;
        for (let attempt = 0; attempt < delays.length; attempt++) {
            if (delays[attempt]) await new Promise((r) => setTimeout(r, delays[attempt]));
            try {
                await this.sender.sendMarkdown(target, chunk);
                return;
            }
            catch (err) {
                lastErr = err;
                if (!this.isRetryable(err)) throw err;
                this.logger.warn(`im-qqbot: notify send retry ${attempt + 1}/2: ${err instanceof Error ? err.message : String(err)}`);
            }
        }
        throw lastErr;
    }
    async sendText(target, text) {
        const configured = Number(this.config.textChunkLimit);
        const limit = Number.isFinite(configured) && configured > 0 ? configured : 4500;
        for (const chunk of chunkMarkdownText(toQQMarkdown(text), limit)) {
            if (chunk.length <= limit) await this.sendChunk(target, chunk);
            else for (let i = 0; i < chunk.length; i += limit) await this.sendChunk(target, chunk.slice(i, i + limit));
        }
    }
    /** 摘要含表格行/代码块围栏 → 不发送正文（用户要求：宁可不发也别发乱码） */
    summaryHasRichText(s) {
        if (!s) return false;
        return /```/.test(s) || /^\s*\|.*\|\s*$/m.test(s) || /^\s*\|[\s|:-]+\|\s*$/m.test(s);
    }
    async notifyTurn({ sessionId, target, shortId, kind, completed, reason }) {
        const name = await this.sessionName(sessionId);
        const label = name ? `「${name}」` : `会话 \`${shortId}\``;
        let text;
        if (completed) {
            const rawLimit = Number(this.config.notifySummaryLimit);
            const limit = Math.max(0, Math.min(50000, Number.isFinite(rawLimit) ? rawLimit : DEFAULT_SUMMARY_LIMIT));
            const rawSummary = cleanResult(this.summaries.get(sessionId) ?? '');
            const rich = this.summaryHasRichText(rawSummary);
            const summary = !rich && limit > 0 && rawSummary
                ? (rawSummary.length > limit ? `${rawSummary.slice(0, limit)}…` : rawSummary) : '';
            text = `✅ **任务完成 · ${label}**`;
            if (summary) text += `\n\n${summary}`;
            else if (rich) text += '\n\n> 报告含表格/代码，完整结果请在 DSH 会话查看';
            if (rich) this.logger.info('im-qqbot: notify suppressed rich summary (table/code), title only');
        }
        else {
            const failure = extractTurnError(reason);
            const code = failure?.code ?? kind;
            const message = failure?.message ?? (kind === 'blocked' ? '被闸门拦下，这一轮没执行' : '这一轮没跑完');
            text = `⚠️ **任务异常 · ${label}**\n> \`${code}\` · ${message}`;
        }
        await this.sendText(target, text);
    }
    onEvent(session, raw) {
        if (!raw) return;
        const sessionId = session?.header?.id;
        if (raw.type === 'session/title' && sessionId) {
            const t = raw.data?.title;
            const name = this.safeName(typeof t === 'string' ? t : (t && typeof t === 'object' ? t.title : ''));
            if (name) this.names.set(sessionId, name);
            return;
        }
        if (raw.type === 'assistant/message' && sessionId) {
            const text = this.textOf(raw);
            if (text) {
                this.summaries.set(sessionId, text);
                if (this.summaries.size > 200) {
                    const first = this.summaries.keys().next().value;
                    if (first !== undefined) this.summaries.delete(first);
                }
            }
            return;
        }
        if (raw.type !== 'turn/end') return;
        const target = this.fixedTarget();
        if (!target) return;
        if (sessionId && this.manager.findBySessionId(sessionId) !== undefined) return;
        if (!this.config.notifyIncludeSubagents && this.isSubagent(session)) return;
        const reason = raw.data?.reason ?? {};
        const kind = typeof reason.kind === 'string' ? reason.kind : 'unknown';
        const completed = kind === 'completed';
        if (!completed && (kind === 'interrupted' || kind === 'cancelled' || kind === 'aborted')) return;
        if (completed && !this.config.notifyOnComplete) return;
        if (!completed && !this.config.notifyOnError) return;
        const turn = typeof raw.data?.turn === 'number' ? raw.data.turn : undefined;
        const sig = `${sessionId ?? '?'}:${turn ?? 'na'}:${kind}`;
        const now = Date.now();
        const prev = this.lastNotified.get(sig);
        if (prev !== undefined && now - prev < DEDUP_WINDOW_MS) return;
        this.lastNotified.set(sig, now);
        if (this.lastNotified.size > 200) {
            for (const [key, at] of this.lastNotified) if (now - at > DEDUP_WINDOW_MS * 10) this.lastNotified.delete(key);
        }
        const shortId = String(sessionId ?? 'unknown').slice(0, 8);
        void this.notifyTurn({ sessionId, target, shortId, kind, completed, reason }).catch((err) => {
            this.logger.error(`im-qqbot: notify send failed: ${err instanceof Error ? err.message : String(err)}`);
        });
    }
}
