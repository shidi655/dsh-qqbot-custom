/**
 * QuestionChannel — 把 dsh 的 ask_user_question 桥接到 QQ 通道。
 *
 * 以 `user-questions/request` waterfall answerer 接入，按 `request.agent.id`
 * 路由到 QQ 会话，与宿主 answerer（Web）race、先答先赢；非 QQ 会话直接 next()。
 *
 * 每会话一个显式状态机，三态语义：
 *   - 待答（pending 中）：等待当前题的回答
 *   - 逐题推进：多问题时一次问一题，答完一题再问下一题
 *   - 完成 / 中断（abort / 超时 / 会话回收）：reject(ASK_ABORTED)
 */
import type { InlineKeyboard, InteractionEvent } from '@tencent-connect/qqbot-nodejs';
import type { ChatScope, Logger, ReplyTarget } from '../types.ts';
import type { DeliveryTargetResolver } from '../transport/turn-tracker.ts';
export interface UserQuestionOption {
    label: string;
    description?: string;
}
export interface UserQuestion {
    id: string;
    header?: string;
    question: string;
    options?: UserQuestionOption[];
    multiSelect?: boolean;
}
export interface UserQuestionAnswer {
    id: string;
    selected: string[];
    custom?: string;
}
export interface UserQuestionRequest {
    questions: UserQuestion[];
    agent?: {
        id?: string;
    };
    signal?: AbortSignal;
}
export interface UserQuestionResult {
    answers: UserQuestionAnswer[];
}
/** 事件宿主的最小投影：on 返回 disposer。监听挂在插件 ctx 上，生命周期随之，无需探测服务。 */
export interface QuestionChannelHost {
    on(event: string, handler: (request: unknown, next: () => Promise<UserQuestionResult>) => unknown, options?: {
        global?: boolean;
        prepend?: boolean;
    }): () => void;
}
export interface QuestionSessionRecordLike {
    sessionKey: string;
    scope: ChatScope;
    replyTarget: ReplyTarget;
}
export interface QuestionChannelManagerLike {
    findBySessionId(sessionId: string): QuestionSessionRecordLike | undefined;
    getSessionRecord(scope: ChatScope, peerId: string): QuestionSessionRecordLike | undefined;
}
export interface QuestionChannelSenderLike {
    sendMarkdown(target: ReplyTarget, content: string, opts?: {
        keyboard?: InlineKeyboard;
    }): Promise<unknown>;
}
export interface QuestionChannelConfigLike {
    requireMention: boolean;
    askTimeoutMs: number;
}
export declare class QuestionChannel {
    private readonly pending;
    private offListen?;
    private readonly manager;
    private readonly sender;
    private readonly config;
    private readonly logger;
    private readonly targets;
    /**
     * @param targets 回合投递目标解析（与出站共享）。缺省时按会话 replyTarget 被动回复。
     */
    constructor(manager: QuestionChannelManagerLike, sender: QuestionChannelSenderLike, config: QuestionChannelConfigLike, logger: Logger, targets?: DeliveryTargetResolver);
    /**
     * 注册 `user-questions/request` waterfall answerer。
     * 监听不依赖服务激活：宿主校验完请求才经 waterfall 派发，未挂载时无请求到达。
     * `global` 必需（事件按 agent 作用域派发）；`prepend` 排链首——route 会替换
     * request.signal，须先于其他 answerer 收到请求。
     */
    install(ctx: QuestionChannelHost): void;
    uninstall(): void;
    /** 会话回收时清理其待答问题，避免 pending 悬挂导致 Promise 与闭包泄漏 */
    cancelPending(sessionKey: string): void;
    /** 入站文本作答：该会话若有待答问题且本条消息有文本，解析为答案并推进 */
    tryAnswer(scope: ChatScope, peerId: string, text: string): boolean;
    /** 按钮点击作答：解码 button_data 选项下标，推进状态机 */
    handleInteraction(event: InteractionEvent): boolean;
    /** 走 QQ 通道：发送首题 + 挂起 Promise，等待逐题作答 */
    private askViaQQ;
    /** 推进状态机：收集答案 → 有下一题则发送，否则 resolve 全部答案 */
    private advance;
    /** 发送单个问题：优先带按钮，按钮发送失败降级纯文本 */
    private sendQuestion;
    private onTimeout;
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
    private route;
    /** 撤销指定会话的待答问题（race 输方 / 仲裁复用）；幂等。 */
    private dismissPending;
    /** 本回合的投递目标；未注入解析器时沿用会话 replyTarget */
    private resolveTarget;
    private resetTimer;
    private clearTimer;
    private removeAbort;
}
//# sourceMappingURL=question-channel.d.ts.map