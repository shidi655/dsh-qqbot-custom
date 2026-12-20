import { parseAnswer } from "./answer-parser.js";
import { buildKeyboard, formatQuestion } from "./question-renderer.js";
import { decodeButtonData } from "./button-utils.js";
// ── 错误语义（code 约定与宿主 user-questions 一致） ──
/** 问答中断错误码：上层（如 plan-mode）按 code 区分「用户未作答」与普通发送/网络错误 */
const ASK_ABORTED = 'ASK_ABORTED';
/** 宿主限时等待到期（ask_user_question 自带 timeout，默认 120s），不是本插件自己的 askTimeoutMs */
const ASK_TIMED_OUT = 'ASK_TIMED_OUT';
function isHostAskTimeout(reason) { return typeof reason === 'object' && reason !== null && reason.code === ASK_TIMED_OUT; }
class QuestionChannelError extends Error {
    code;
    constructor(message, code) {
        super(message);
        this.code = code;
        this.name = 'QuestionChannelError';
    }
}
export class QuestionChannel {
    pending = new Map();
    /** 固定目标（非 QQ 会话）提问按钮的 nonce -> entry */
    pendingByNonce = new Map();
    offListen;
    manager;
    sender;
    config;
    logger;
    targets;
    /**
     * @param targets 回合投递目标解析（与出站共享）。缺省时按会话 replyTarget 被动回复。
     */
    constructor(manager, sender, config, logger, targets) {
        this.manager = manager;
        this.sender = sender;
        this.config = config;
        this.logger = logger;
        this.targets = targets;
    }
    /** 固定通知目标（与 GlobalEventBridge 同源语义） */
    fixedTarget() {
        const id = String(this.config?.notifyTargetId ?? '').trim();
        if (!id) return undefined;
        return { scope: this.config.notifyScope === 'group' ? 'group' : 'c2c', targetId: id, msgId: undefined };
    }
    /** 固定目标提问的默认可答人：显式 notifyQuestionAllow，回退 notifyApprovalAllow / 目标本人 */
    fixedAllowClickers() {
        const explicit = this.config?.notifyQuestionAllow;
        if (Array.isArray(explicit) && explicit.length > 0) return new Set(explicit);
        const approval = this.config?.notifyApprovalAllow;
        if (Array.isArray(approval) && approval.length > 0) return new Set(approval);
        const allow = new Set();
        if (this.config?.notifyScope !== 'group' && this.config?.notifyTargetId) allow.add(this.config.notifyTargetId);
        return allow;
    }
    canAnswerFixed() {
        return this.fixedAllowClickers().size > 0;
    }
    /**
     * 注册 `user-questions/request` waterfall answerer。
     * 监听不依赖服务激活：宿主校验完请求才经 waterfall 派发，未挂载时无请求到达。
     * `global` 必需（事件按 agent 作用域派发）；`prepend` 排链首——route 会替换
     * request.signal，须先于其他 answerer 收到请求。
     */
    install(ctx) {
        this.offListen = ctx.on('user-questions/request', (request, next) => {
            return this.route(request, next);
        }, { global: true, prepend: true });
        this.logger.info('im-qqbot: QQ question channel installed');
    }
    uninstall() {
        this.offListen?.();
        this.offListen = undefined;
        for (const [, entry] of this.pending) {
            this.clearTimer(entry);
            this.removeAbort(entry);
            entry.reject(new QuestionChannelError('QQ question channel was unloaded before the user answered', ASK_ABORTED));
        }
        this.pending.clear();
        this.pendingByNonce.clear();
    }
    /** 会话回收时清理其待答问题，避免 pending 悬挂导致 Promise 与闭包泄漏 */
    cancelPending(sessionKey) {
        const entry = this.pending.get(sessionKey);
        if (!entry)
            return;
        this.pending.delete(sessionKey);
        if (entry.nonce) this.pendingByNonce.delete(entry.nonce);
        this.clearTimer(entry);
        this.removeAbort(entry);
        entry.reject(new QuestionChannelError('ask_user_question was cancelled before the user answered', ASK_ABORTED));
    }
    /** 入站文本作答：该会话若有待答问题且本条消息有文本，解析为答案并推进 */
    tryAnswer(scope, peerId, text) {
        const record = this.manager.getSessionRecord(scope, peerId);
        let key = record?.sessionKey;
        let entry = key ? this.pending.get(key) : undefined;
        if (!entry) {
            // 固定目标的非 QQ 会话提问：入站文本作答也能推进
            key = `fixed:${scope}:${peerId}`;
            entry = this.pending.get(key);
        }
        if (!entry)
            return false;
        // 固定目标的文本作答也必须来自允许的答主（与按钮 fail-closed 一致）
        if (entry.fixed && !this.fixedAllowClickers().has(String(peerId))) {
            this.logger.warn(`im-qqbot: fixed question text answer rejected (sender not allowed) peer=${peerId}`);
            return false;
        }
        if (!text)
            return false; // 纯图片/表情等：继续等待，消息走常规流程
        const current = entry.request.questions[entry.index];
        if (!current)
            return false;
        const answer = parseAnswer(current, text);
        this.advance(entry, key, answer);
        return true;
    }
    /** 按钮点击作答：解码 button_data 选项下标，推进状态机 */
    handleInteraction(event) {
        const peerId = event.group_openid ?? event.user_openid;
        if (!peerId)
            return false;
        const scope = event.group_openid ? 'group' : 'c2c';
        const record = this.manager.getSessionRecord(scope, peerId);
        let entry = record ? this.pending.get(record.sessionKey) : undefined;
        // 非 QQ 会话若也在桌面同时弹卡，两个会话可能共用同一人点击；按钮若带 nonce
        // （固定目标给按钮编码 nonce），按 nonce 优先定位，避免错找到同名 QQ 会话 pending。
        const decoded = decodeButtonData(event.data?.resolved?.button_data);
        if (!decoded || decoded.t !== 'question') return false;
        const byNonce = decoded.n ? this.pendingByNonce?.get(decoded.n) : undefined;
        if (byNonce) entry = byNonce;
        if (!entry) {
            // 非 QQ 会话推到固定目标的提问：pending key 为 fixed:<scope>:<peerId>
            const fixedKey = `fixed:${scope}:${peerId}`;
            entry = this.pending.get(fixedKey);
        }
        if (!entry)
            return false;
        if (entry.fixed) {
            const clicker = event.group_member_openid ?? event.user_openid;
            if (!clicker || !this.fixedAllowClickers().has(clicker)) {
                this.logger.warn(`im-qqbot: fixed question click rejected (clicker not allowed): user=${clicker ?? '(missing)'}`);
                return false;
            }
            // 若按钮带 nonce，必须与 entry 吻合（旧题按钮/其它固定目标不串）
            if (decoded.n && entry.nonce && decoded.n !== entry.nonce) return false;
        }
        const button = decoded;
        const current = entry.request.questions[entry.index];
        if (!current)
            return false;
        // 校验按钮归属题：旧题按钮在新题推进后被点击（误点/延迟事件），
        // 其 q 不等于当前题 id，直接忽略，避免错位映射到当前题选项。
        if (button.q !== current.id)
            return false;
        const idx = button.i;
        const opts = current.options ?? [];
        if (idx < 0 || idx >= opts.length)
            return false;
        this.advance(entry, entry.key ?? entry.record.sessionKey, { id: current.id, selected: [opts[idx].label] });
        return true;
    }
    /** 走 QQ 通道：发送首题 + 挂起 Promise，等待逐题作答 */
    async askViaQQ(record, target, request) {
        const key = record.sessionKey;
        // 会话回收/取消可能在发送前发生：signal 已 abort 则直接失败，避免悬挂
        if (request.signal?.aborted) {
            throw new QuestionChannelError('ask_user_question was aborted before delivery', ASK_ABORTED);
        }
        // 同会话已有待答问题（回合阻塞在第一个问题上，理论上不会发生）→ 拒绝旧的
        this.dismissPending(key, 'superseded by a new question');
        const first = request.questions[0];
        if (!first)
            throw new Error('ask_user_question with empty questions');
        // 非 QQ 会话固定目标：每题按钮带 nonce，切到下一题时旧按钮不会推进新题
        const nonce = randomUUID().slice(0, 8);
        const fixedRecord = record.fixedTarget === true ? { ...record, _nonce: nonce } : record;
        await this.sendQuestion(fixedRecord, target, first);
        return new Promise((resolve, reject) => {
            const entry = { record: fixedRecord, target, request, resolve, reject, index: 0, collected: [], fixed: record.fixedTarget === true, scope: record.scope, targetId: record.replyTarget?.targetId, nonce };
            if (request.signal) {
                const onAbort = () => {
                    if (this.pending.get(key) !== entry)
                        return;
                    this.pending.delete(key);
                    if (entry.nonce) this.pendingByNonce.delete(entry.nonce);
                    this.clearTimer(entry);
                    // 宿主限时等待到期：模型会继续，但 QQ 里的问题已不可作答——给出提示，
                    // 否则用户面对一个看似仍在等待的提问
                    if (isHostAskTimeout(request.signal?.reason)) {
                        void this.sender.sendMarkdown(entry.target, '⏱ 提问等待已超时，任务将继续进行。').catch(() => { });
                    }
                    reject(new QuestionChannelError('ask_user_question was aborted before the user answered', ASK_ABORTED));
                };
                entry.onAbort = onAbort;
                request.signal.addEventListener('abort', onAbort, { once: true });
            }
            entry.timer = setTimeout(() => this.onTimeout(key), this.config.askTimeoutMs);
            this.pending.set(key, entry);
            if (entry.fixed) this.pendingByNonce.set(nonce, entry);
            this.logger.info(`im-qqbot: question sent to QQ, waiting for answer key=${key}`);
        });
    }
    /** 推进状态机：收集答案 → 有下一题则发送，否则 resolve 全部答案 */
    advance(entry, key, answer) {
        entry.collected.push(answer);
        entry.index += 1;
        if (entry.index < entry.request.questions.length) {
            const next = entry.request.questions[entry.index];
            this.resetTimer(entry, key);
            // 用户刚在 QQ 作答：后续题被动回复其作答（replyTarget 携带最新 msgId 候选）
            void this.sendQuestion(entry.record, entry.record.replyTarget, next).catch((err) => {
                this.pending.delete(key);
                if (entry.nonce) this.pendingByNonce.delete(entry.nonce);
                this.clearTimer(entry);
                this.removeAbort(entry);
                entry.reject(err instanceof Error ? err : new Error(String(err)));
            });
            return;
        }
        this.pending.delete(key);
        if (entry.nonce) this.pendingByNonce.delete(entry.nonce);
        this.clearTimer(entry);
        this.removeAbort(entry);
        this.logger.info(`im-qqbot: question answered via QQ key=${key}`);
        entry.resolve({ answers: entry.collected });
    }
    /** 发送单个问题：优先带按钮，按钮发送失败降级纯文本 */
    async sendQuestion(record, target, question) {
        const hint = record.scope === 'group' && this.config.requireMention === true;
        const keyboard = buildKeyboard(question, record.fixedTarget ? record._nonce : undefined);
        try {
            if (keyboard) {
                try {
                    await this.sender.sendMarkdown(target, formatQuestion(question, hint, true), { keyboard });
                    return;
                }
                catch (err) {
                    this.logger.warn(`im-qqbot: keyboard send failed, fallback to text: ${err instanceof Error ? err.message : String(err)}`);
                }
            }
            await this.sender.sendMarkdown(target, formatQuestion(question, hint, false));
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            this.logger.error(`im-qqbot: question send failed key=${record.sessionKey}: ${msg}`);
            throw new Error(`failed to deliver question to QQ: ${msg}`);
        }
    }
    onTimeout(key) {
        const entry = this.pending.get(key);
        if (!entry)
            return;
        this.dismissPending(key, 'ask_user_question timed out before the user answered');
        void this.sender.sendMarkdown(entry.target, '⚠️ 提问已超时，未收到回答。').catch(() => { });
    }
    /**
     * waterfall 路由：QQ 与宿主 answerer（Web）race，先答先赢。
     *
     * - 问题持有私有 AbortController：turn signal 为本轮所有工具共享，透传会让
     *   撤卡误杀同轮其他工具；只转发真实取消进来。request 是 per-call 副本，
     *   替换 signal 使链上 answerer 与本问题共生命周期——QQ 先答时 abort 即撤宿主卡片。
     * - NO_PROVIDER / ASK_ABORTED 是预期态（无 Web answerer、撤卡），挂起等 QQ
     *   作答；其余宿主错误记 warn，问题在 QQ 保持可答。
     * - QQ 投递失败（普通 Error）不输掉 race：宿主仍可作答；宿主已败则透传其错误，
     *   避免双挂起。仲裁撤销（uninstall / superseded / 超时）穿透 race，让工具调用如实失败。
     *
     * 输方清理（finally，幂等）：宿主先答 → 撤 QQ pending（迟到按钮不再推进）；
     * QQ 先答 → abort 问题生命周期撤宿主卡片。
     */
    async route(request, next) {
        const sessionId = request?.agent?.id;
        const record = sessionId ? this.manager.findBySessionId(sessionId) : undefined;
        // 本回合按策略不投递到 QQ（如桌面发起的群会话回合）→ 委托宿主 answerer
        const target = record && sessionId ? this.resolveTarget(sessionId, record) : undefined;
        if (!record || !target) {
            // 非 QQ 会话（DSH GUI / 定时任务）：notifyQuestion 开启且配置了固定目标时推 QQ，与 GUI 先答先赢
            const fixed = this.config?.notifyQuestion ? this.fixedTarget() : undefined;
            if (request?.agent && fixed && this.canAnswerFixed()) {
                const fixedRecord = {
                    sessionKey: `fixed:${fixed.scope}:${fixed.targetId}`,
                    scope: fixed.scope,
                    peerId: fixed.targetId,
                    replyTarget: fixed,
                    fixedTarget: true,
                };
                return this.routeWithRecord(fixedRecord, fixed, request, next);
            }
            return next();
        }
        return this.routeWithRecord(record, target, request, next);
    }
    async routeWithRecord(record, target, request, next) {
        const turnSignal = request.signal;
        if (turnSignal?.aborted) {
            throw new QuestionChannelError('ask_user_question was aborted before delivery', ASK_ABORTED);
        }
        const question = new AbortController();
        const forwardAbort = () => { question.abort(turnSignal?.reason); };
        turnSignal?.addEventListener('abort', forwardAbort, { once: true });
        request.signal = question.signal;
        const key = record.sessionKey;
        let imAvailable = true;
        let nativeError;
        const errorText = (err) => (err instanceof Error ? err.message : String(err));
        const imPromise = this.askViaQQ(record, target, request).then((value) => value, (err) => {
            if (err instanceof QuestionChannelError)
                throw err;
            imAvailable = false;
            if (nativeError !== undefined)
                throw nativeError;
            return new Promise(() => { });
        });
        const native = Promise.resolve().then(() => next()).catch((err) => {
            nativeError = err;
            if (!imAvailable)
                throw err;
            const code = err.code;
            if (code !== 'NO_PROVIDER' && code !== 'ASK_ABORTED') {
                this.logger.warn(`im-qqbot: host question answerer failed, waiting for QQ answer: ${errorText(err)}`);
            }
            return new Promise(() => { });
        });
        let answeredByIm = false;
        try {
            return await Promise.race([
                native,
                imPromise.then((value) => { answeredByIm = true; return value; }),
            ]);
        }
        finally {
            this.dismissPending(key, 'another client answered this question');
            turnSignal?.removeEventListener('abort', forwardAbort);
            if (answeredByIm) {
                question.abort(new QuestionChannelError('the question was answered on QQ', ASK_ABORTED));
            }
        }
    }
    /** 撤销指定会话的待答问题（race 输方 / 仲裁复用）；幂等。 */
    dismissPending(key, reason) {
        const entry = this.pending.get(key);
        if (!entry)
            return;
        this.pending.delete(key);
        if (entry.nonce) this.pendingByNonce.delete(entry.nonce);
        this.clearTimer(entry);
        this.removeAbort(entry);
        entry.reject(new QuestionChannelError(reason, ASK_ABORTED));
    }
    /** 本回合的投递目标；未注入解析器时沿用会话 replyTarget */
    resolveTarget(sessionId, record) {
        return this.targets ? this.targets.targetFor(sessionId) : record.replyTarget;
    }
    resetTimer(entry, key) {
        if (entry.timer)
            clearTimeout(entry.timer);
        entry.timer = setTimeout(() => this.onTimeout(key), this.config.askTimeoutMs);
    }
    clearTimer(entry) {
        if (entry.timer)
            clearTimeout(entry.timer);
        entry.timer = undefined;
    }
    removeAbort(entry) {
        if (entry.onAbort && entry.request.signal) {
            entry.request.signal.removeEventListener('abort', entry.onAbort);
        }
    }
}
//# sourceMappingURL=question-channel.js.map
