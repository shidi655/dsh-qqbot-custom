import { randomUUID } from 'node:crypto';
import { decodeButtonData } from "./button-utils.js";
import { buildApprovalKeyboard, buildApprovalText } from "./approval-renderer.js";
const COMMAND_CLIP = 500;
/**
 * 从 session log 按 callId 找回被 gate 的命令（审批请求本身不重复携带 arguments）。
 * 对齐 TUI/web 的 `commandOf` 语义。
 */
function commandOf(req) {
    if (req.callId === undefined)
        return undefined;
    // 审批请求可能来自没有 live session 的上下文（例如跨进程/投影后的 Agent），
    // 此时只是拿不到命令原文，不能因此让整个审批失败。
    const events = req.agent.session?.snapshotEvents?.();
    if (!Array.isArray(events))
        return undefined;
    for (let i = events.length - 1; i >= 0; i -= 1) {
        const event = events[i];
        if (!event || event.type !== 'tool/call')
            continue;
        const data = event.data;
        if (String(data?.callId) !== String(req.callId))
            continue;
        const raw = data?.arguments;
        if (typeof raw !== 'string')
            return undefined;
        try {
            const parsed = JSON.parse(raw);
            if (parsed !== null && typeof parsed === 'object' && 'command' in parsed) {
                const command = parsed.command;
                if (typeof command === 'string')
                    return command;
            }
        }
        catch {
            // 非 JSON，回退到原始字符串
        }
        return raw.length <= COMMAND_CLIP ? raw : `${raw.slice(0, COMMAND_CLIP)}…`;
    }
    return undefined;
}
/**
 * QQ 审批通道。
 *
 * 在原有「QQ 会话 / 固定目标」两类接管之上，补上远程助理需要的审批增强：
 *   - 一个会话同一时间只显示一张审批卡片，卡片写明「后面还有几条」（一次只处理一条）；
 *   - 第三个按钮「总是允许」= 把该会话记为自动批准，后续请求直接放行；
 *   - /always、/auto on|off、/deny [理由] 走命令通道，与按钮等价；
 *   - 自动批准只在插件内存里生效（宿主 outcome 闭合集合没有 allow-always），
 *     会话回收或 /auto off 即清除，不越权、不持久化。
 *
 * 注意：approval/request 是 waterfall，`install` 的监听器必须带
 * { global: true, prepend: true }（按 agent 作用域派发 + 优先于其它 answerer）。
 */
export class ApprovalChannel {
    /** nonce -> entry（按钮回执按 nonce 定位，天然防旧卡片/伪造） */
    pendingByNonce = new Map();
    /** queueKey -> { active?: entry, waiting: entry[] }（一次只处理一条） */
    queues = new Map();
    /** 全局自动批准（/auto on） */
    autoAll = false;
    /** 按会话自动批准（按钮「总是允许」/ /always） */
    autoApprove = new Set();
    manager;
    sender;
    logger;
    config;
    /** 非 QQ 会话审批：先给 DSH GUI 处理的时间，超时才回退 QQ（默认 5 分钟） */
    guiFirstMs;
    constructor(manager, sender, config, logger) {
        this.manager = manager;
        this.sender = sender;
        this.config = config;
        this.logger = logger;
        const configured = Number(config?.approvalGuiFirstMs);
        this.guiFirstMs = Number.isFinite(configured) && configured > 0 ? configured : 5 * 60 * 1000;
    }
    /** 固定通知目标（与 GlobalEventBridge.fixedTarget 同源语义） */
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
    /** 固定目标审批的默认可批准人：访问白名单 + 固定私聊目标本人 */
    fixedAllowClickers() {
        const allow = new Set(this.config.access?.c2cMode === 'allowlist'
            ? (this.config.access.c2cAllow ?? [])
            : []);
        if (this.config.notifyScope !== 'group' && this.config.notifyTargetId)
            allow.add(this.config.notifyTargetId);
        return allow;
    }
    /** 能否接管非 QQ 会话审批：必须存在明确可批准的人（fail-closed，避免群里谁都能提权） */
    canApproveFixed() {
        const explicit = this.config.notifyApprovalAllow;
        if (Array.isArray(explicit) && explicit.length > 0)
            return true;
        return this.fixedAllowClickers().size > 0;
    }
    isAuto(queueKey) {
        return this.autoAll || this.autoApprove.has(queueKey);
    }
    install(ctx) {
        const self = this;
        ctx.on('approval/request', (req, next) => {
            const request = req;
            const nextFn = next;
            const record = self.manager.findBySessionId(request.agent.id);
            // QQ 会话：直接弹 QQ 卡片（本插件本来就是给 QQ 用户用的）
            if (record) {
                const queueKey = `session:${record.sessionKey}`;
                if (self.isAuto(queueKey)) {
                    self.logger.info(`im-qqbot: approval auto-allowed (queue=${queueKey})`);
                    return Promise.resolve('allowed-once');
                }
                return self.enqueue(record.replyTarget, record.sessionKey, queueKey, request, false);
            }
            // 非 QQ 会话：DSH 优先——先 next() 让 GUI 转发层接手，GUI 先批/拒就直接用；
            // 超过 guiFirstMs（默认 5 分钟）没处理，才回退弹 QQ 卡片兜底。
            if (self.config.notifyApproval && self.fixedTarget() && self.canApproveFixed()) {
                if (self.isAuto('fixed')) {
                    self.logger.info('im-qqbot: approval auto-allowed (queue=fixed)');
                    return Promise.resolve('allowed-once');
                }
                const guiPromise = Promise.resolve().then(nextFn);
                const TIMEOUT = Symbol.for('approval-gui-timeout');
                const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve(TIMEOUT), self.guiFirstMs));
                return Promise.race([guiPromise, timeoutPromise]).then((outcome) => {
                    if (outcome !== TIMEOUT)
                        return outcome;
                    self.logger.info(`im-qqbot: GUI approval not handled in ${self.guiFirstMs}ms, fallback to QQ card`);
                    return self.enqueue(self.fixedTarget(), '__fixed__', 'fixed', request, true);
                });
            }
            return nextFn();
        }, { global: true, prepend: true });
        this.logger.info('im-qqbot: QQ approval channel installed (DSH-first + QQ fallback + auto-approve)');
    }
    /** 入队并立即激活队首（同一 queueKey 同时只显示一张卡片） */
    enqueue(target, sessionKey, queueKey, request, fixed) {
        const self = this;
        return new Promise((resolve) => {
            // 会话回收/取消可能在入队前发生
            if (request.signal?.aborted) {
                resolve('cancelled');
                return;
            }
            const nonce = randomUUID().slice(0, 8);
            const entry = { request, resolve, nonce, sessionKey, queueKey, fixed, target, sent: false, onAbort: undefined };
            if (request.signal) {
                const onAbort = () => {
                    if (self.pendingByNonce.has(nonce))
                        self.settle(entry, 'cancelled');
                };
                entry.onAbort = onAbort;
                request.signal.addEventListener('abort', onAbort, { once: true });
            }
            self.pendingByNonce.set(nonce, entry);
            let q = self.queues.get(queueKey);
            if (!q) {
                q = { active: undefined, waiting: [] };
                self.queues.set(queueKey, q);
            }
            if (!q.active) {
                q.active = entry;
                // 延后一个微任务再发卡片：同一拨连续到达的审批会先全部入队，
                // 第一张卡片就能正确显示「后面还有几条」，而不是永远 0。
                queueMicrotask(() => {
                    if (q.active === entry && self.pendingByNonce.has(entry.nonce))
                        self.activate(q, entry);
                });
            }
            else {
                q.waiting.push(entry);
            }
        });
    }
    /** 发一张审批卡片；remaining 是它后面还排着的条数 */
    async activate(q, entry) {
        if (entry.sent)
            return;
        entry.sent = true;
        const command = commandOf(entry.request);
        const remaining = q.waiting.length;
        try {
            await this.sender.sendMarkdown(entry.target, buildApprovalText(entry.request, command, remaining), { keyboard: buildApprovalKeyboard(entry.nonce) });
            this.logger.info(`im-qqbot: approval sent (${entry.fixed ? 'fixed target' : 'session'}) nonce=${entry.nonce} remaining=${remaining}`);
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            this.logger.error(`im-qqbot: approval send failed nonce=${entry.nonce}: ${msg}`);
            this.settle(entry, 'unavailable');
        }
    }
    /**
     * 按钮点击决策：先按 button_data 的 nonce 定位 pending，再校验点击者授权。
     * d=always 额外把该队列记为自动批准（宿主 outcome 仍是 allowed-once）。
     */
    handleInteraction(event) {
        const data = event.data?.resolved?.button_data;
        if (!data)
            return false;
        const button = decodeButtonData(data);
        if (!button || button.t !== 'approval')
            return false;
        const entry = this.pendingByNonce.get(button.n);
        if (!entry) {
            this.logger.debug?.(`im-qqbot: approval button nonce not pending: n=${button.n}`);
            return false;
        }
        const clicker = event.group_member_openid ?? event.user_openid;
        if (!this.mayClick(entry, clicker)) {
            this.logger.warn(`im-qqbot: approval button rejected (clicker not authorized): user=${clicker ?? '(missing)'} nonce=${button.n}`);
            return false;
        }
        if (button.d === 'always') {
            this.autoApprove.add(entry.queueKey);
            this.logger.info(`im-qqbot: approval auto-approve enabled for queue=${entry.queueKey}`);
            this.settle(entry, 'allowed-once');
        }
        else if (button.d === 'allow') {
            this.settle(entry, 'allowed-once');
        }
        else {
            this.settle(entry, 'rejected');
        }
        return true;
    }
    /** 点击者授权判定 */
    mayClick(entry, clicker) {
        if (!clicker)
            return false; // fail-closed：身份缺失一律拒绝
        const explicit = this.config.notifyApprovalAllow;
        if (Array.isArray(explicit) && explicit.length > 0)
            return explicit.includes(clicker);
        if (entry.fixed)
            return this.fixedAllowClickers().has(clicker);
        // 原有 QQ 会话语义：仅白名单模式才按 access.c2cAllow 拦
        if (this.config.access?.c2cMode === 'allowlist')
            return (this.config.access.c2cAllow ?? []).includes(clicker);
        return true;
    }
    /** 统一结算：清表 + 摘 abort 监听 + 激活下一条 + resolve */
    settle(entry, outcome) {
        if (!this.pendingByNonce.has(entry.nonce))
            return; // 已结算，幂等
        this.pendingByNonce.delete(entry.nonce);
        this.removeAbort(entry);
        const q = this.queues.get(entry.queueKey);
        if (q) {
            if (q.active === entry) {
                q.active = undefined;
                // 自动批准后，队列里排着的后续请求全部直接放行，不再弹卡片
                if (this.isAuto(entry.queueKey)) {
                    const waiting = q.waiting.splice(0);
                    this.queues.delete(entry.queueKey);
                    for (const w of waiting) {
                        if (!this.pendingByNonce.has(w.nonce))
                            continue;
                        this.pendingByNonce.delete(w.nonce);
                        this.removeAbort(w);
                        w.resolve('allowed-once');
                    }
                }
                else {
                    while (q.waiting.length > 0) {
                        const next = q.waiting.shift();
                        if (this.pendingByNonce.has(next.nonce)) {
                            q.active = next;
                            this.activate(q, next);
                            break;
                        }
                    }
                    if (!q.active && q.waiting.length === 0)
                        this.queues.delete(entry.queueKey);
                }
            }
            else {
                q.waiting = q.waiting.filter((e) => e.nonce !== entry.nonce);
            }
        }
        entry.resolve(outcome);
    }
    /** 当前正在显示的一张卡片（个人用场景通常只有一张） */
    activeEntry() {
        for (const q of this.queues.values()) {
            if (q.active && this.pendingByNonce.has(q.active.nonce))
                return q.active;
        }
        return undefined;
    }
    /** /auto on|off —— 全局自动批准开关；off 同时清掉按会话的自动批准 */
    setAutoAll(on) {
        this.autoAll = on;
        if (!on)
            this.autoApprove.clear();
        return on ? '自动批准已开启：后续审批不再弹卡片，直接放行' : '自动批准已关闭：恢复逐条审批';
    }
    autoState() {
        const queues = this.autoApprove.size;
        return `自动批准：${this.autoAll ? '全局开启' : '关闭'}，按会话开启 ${queues} 个队列`;
    }
    /** /always —— 记住当前会话自动批准，并放行正在显示的那张卡片 */
    approveAlways() {
        const entry = this.activeEntry();
        const queueKey = entry?.queueKey ?? 'fixed';
        this.autoApprove.add(queueKey);
        if (entry)
            this.settle(entry, 'allowed-once');
        return `已记住：该会话后续审批自动允许${entry ? '（当前这条已放行）' : ''}`;
    }
    /** /deny [理由] —— 拒绝正在显示的卡片；理由只记日志（宿主 outcome 闭合） */
    denyActive(reason) {
        const entry = this.activeEntry();
        if (!entry)
            return '当前没有待审批的请求';
        if (reason)
            this.logger.info(`im-qqbot: approval denied by command, reason=${reason}`);
        this.settle(entry, 'rejected');
        return reason ? `已拒绝（理由：${reason}）` : '已拒绝';
    }
    /** 会话回收时清理其 pending 审批，避免 Promise 悬挂 */
    cancelPending(sessionKey) {
        for (const entry of [...this.pendingByNonce.values()]) {
            if (entry.sessionKey === sessionKey)
                this.settle(entry, 'cancelled');
        }
        this.autoApprove.delete(`session:${sessionKey}`);
    }
    removeAbort(entry) {
        if (entry.onAbort && entry.request.signal) {
            entry.request.signal.removeEventListener('abort', entry.onAbort);
        }
    }
}
