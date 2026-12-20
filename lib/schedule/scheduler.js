/**
 * 定时调度服务 —— 到点执行两类用户显式创建的 job：
 *   - reminder：发一条纯文本到固定 QQ 目标（不调 agent，工作侧干练文案）；
 *   - task：把 prompt 作为用户消息 followup 给 agent，结果经既有 outbound 推到 QQ。
 *
 * 不主动、不定时闲聊、不自己创建任何 job —— 全部由 /remind /task 命令显式建立。
 * 每 30s 一拍；触发前先落盘标记（at-least-once 近似），重启后从 JSON 按 at 恢复。
 * 内存 seen 做「同一 job + 同一触发时刻」幂等，防止一拍内重复。
 */
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { ScheduleStore } from "./store.js";
import { advanceAt, formatAt } from "./time-parse.js";
const TICK_MS = 30000;
export class ScheduleService {
    manager;
    sender;
    config;
    logger;
    store;
    timer;
    ticking = false;
    seen = new Map();
    constructor(manager, sender, config, logger) {
        this.manager = manager;
        this.sender = sender;
        this.config = config;
        this.logger = logger;
        this.store = new ScheduleStore(config, logger);
    }
    start() {
        if (this.timer)
            return;
        this.timer = setInterval(() => {
            void this.tick();
        }, TICK_MS);
        this.logger.info(`im-qqbot: schedule service started (${TICK_MS}ms tick)`);
    }
    stop() {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = undefined;
        }
    }
    /** 固定目标（与 global-bridge / approval-channel 同源语义） */
    fixedTarget() {
        const id = (this.config.notifyTargetId ?? '').trim();
        if (!id)
            return undefined;
        return {
            scope: this.config.notifyScope === 'group' ? 'group' : 'c2c',
            targetId: id,
            msgId: undefined,
        };
    }
    async tick() {
        if (this.ticking)
            return;
        this.ticking = true;
        try {
            const now = Date.now();
            const jobs = this.store.list();
            for (const job of jobs) {
                if (typeof job.at !== 'number' || job.at > now)
                    continue;
                const sig = `${job.id}:${job.at}`;
                if (this.seen.get(sig) && now - this.seen.get(sig) < 120000)
                    continue;
                this.seen.set(sig, now);
                // 先落盘推进/完成，再执行（at-least-once：宁可重复也不丢）
                const next = advanceAt(job, now);
                this.store.markFired(job, next);
                void this.fire(job, now).catch((err) => {
                    this.logger.error(`im-qqbot: schedule fire failed id=${job.id}: ${err instanceof Error ? err.message : String(err)}`);
                });
            }
            // 清理过期的 seen
            if (this.seen.size > 500) {
                for (const [k, at] of this.seen) {
                    if (now - at > 300000)
                        this.seen.delete(k);
                }
            }
        }
        catch (err) {
            this.logger.warn(`im-qqbot: schedule tick error: ${err instanceof Error ? err.message : String(err)}`);
        }
        finally {
            this.ticking = false;
        }
    }
    async fire(job, now) {
        const target = this.fixedTarget();
        const at = formatAt(job.at ?? now);
        if (job.kind === 'reminder') {
            if (!target)
                return;
            const text = `⏰ **定时提醒** · ${at}\n${job.text ?? ''}`.trim();
            await this.sender.sendMarkdown(target, text);
            return;
        }
        // 自动化任务：把 prompt 作为用户消息发给 agent，结果由 outbound 推到 QQ
        if (!target)
            return;
        const prefix = `[定时任务 · ${at}] `;
        const body = `${prefix}${job.text ?? ''}`;
        const scope = this.config.notifyScope === 'group' ? 'group' : 'c2c';
        const peerId = (this.config.notifyTargetId ?? '').trim();
        const record = await this.manager.getOrCreate(scope, peerId, peerId, target);
        const message = createUserMessage({ content: [{ type: 'text', text: body }], source: { kind: 'user' } });
        record.agent.followup(message);
        // 不等 whenIdle：定时任务可能很长，不阻塞 tick
    }
}
