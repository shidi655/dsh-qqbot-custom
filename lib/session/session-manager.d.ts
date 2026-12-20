import type { Context } from '@deepseek-ai/cordis';
import type { ChatScope, Logger, ReplyTarget } from '../types.ts';
import type { ImQQBotConfig } from '../config.ts';
import type { ModelRoute, ModelEntry } from '../model/types.ts';
import type { QuestionChannel } from '../features/question-channel.ts';
import type { ApprovalChannel } from '../features/approval-channel.ts';
import type { DshAgent, DshAgentRegistry, PresetEntry, PresetSwitchOutcome, SessionRecord, SessionStatus, TokenUsageStats, CompactOutcome, UnarchiveOutcome } from './types.ts';
/** 复刻宿主 latestCompletedPrefixBoundary：最后一个 turn/end 起到下一 turn 开始前的边界 */
export declare function latestCompletedPrefixBoundary(events: readonly unknown[]): number | undefined;
export declare class SessionManager {
    accountAccess?: import('../runtime/account-service.ts').AccountAccessService;
    private sessions;
    /**
     * 同 key 正在进行的 getOrCreate（singleflight）。
     *
     * 斜杠命令与待答问题截获位于 concurrencyGuard 之前（见 gateway/middleware-setup），
     * 与普通消息不串行：同 key 并发进入会各自 resume/create，产出两个 agent，
     * 后写入 sessions 的覆盖前者且前者无人 dispose（泄漏）。
     */
    private inflight;
    /**
     * 正在释放的会话句柄：key → 释放完成的 Promise。
     *
     * `handle.dispose()` 先注销 agent、后释放写句柄；中间窗口里到达的消息如果直接
     * resume，会被宿主当成"会话被别人占着"。`getOrCreate` 先等这里的 Promise。
     *
     * 只登记「下一条消息仍会落到同一条会话」的释放（空闲回收、fork 降级）；
     * `/new` 不登记——它已把对话换到新会话，旧句柄释放快慢与新消息无关。
     */
    private readonly disposing;
    /** 每个会话最近一次已提示的失败种类与时间（提示去重用）。 */
    private readonly failureNoticeAt;
    private readonly evictor;
    private readonly modelResolver;
    private readonly ctx;
    private readonly host;
    private readonly agents;
    private readonly config;
    private readonly logger;
    /** 由 bootstrap 注入的问答通道（ask_user_question → QQ），会话回收时清理其待答问题 */
    questionChannel?: QuestionChannel;
    /** 由 bootstrap 注入的审批通道（approval/request → QQ），会话回收时清理其待批审批 */
    approvalChannel?: ApprovalChannel;
    constructor(ctx: Context, agents: DshAgentRegistry, config: ImQQBotConfig, logger: Logger);
    /**
     * 登记句柄释放：把释放过程挂到 key 上，下一次 `getOrCreate` 会等它结束。
     *
     * 只用于「下一条消息仍落回同一条会话」的路径（空闲回收、fork 降级）；
     * `/new` 换到新会话，不登记。
     */
    private releaseHandle;
    /**
     * 等一件可能很久的事，但最多 `ms` 毫秒。
     *
     * 无上限等待会把用户消息永久挂起；超时只记一行 warn 就继续，
     * 真正的占用交给 resume 重试与 `session-busy` 提示兜底。
     */
    private waitAtMost;
    /** 已装 prompt 的 agent → 句柄。释放时须同步 delete：live 复用的 agent 要能重装，否则 prompt 永久丢失。 */
    private readonly promptHandles;
    /**
     * 在 agent.ctx 上安装 QQ prompt（幂等、fail-soft）：失败仅 warn，不打断会话建立。
     * TODO(split-2): personaCard / turnContext 由 inbound 接线，当前恒空。
     */
    private attachPrompt;
    /** 释放 prompt 注册项；须在 handle.dispose() 之前（agent 销毁后 ctx 可能失效）。 */
    private releasePrompt;
    /**
     * 动态获取 agentPresets 服务（可选，未注入时返回 undefined）
     */
    private getPresetsService;
    /**
     * 从 session 持久化 header 读 session 当初的 preset（started 锁定语义）。
     * 读不到（服务缺失 / session 不存在 / 未记录 agentPreset）返回 undefined。
     */
    private resolvePersistedPreset;
    getEffectiveModel(scope: ChatScope, peerId: string): ModelRoute | undefined;
    /**
     * 获取指定 peer 的生效 preset（per-peer 覆盖 > config.preset）
     */
    getEffectivePreset(scope: ChatScope, peerId: string): string | undefined;
    /** 按 sessionKey 解析生效 preset */
    private getEffectivePresetByKey;
    /**
     * 列出所有可用 preset（/preset 命令用）
     */
    listPresets(): Promise<PresetEntry[]>;
    /**
     * 切换模型（fork + 重建会话，保留历史）
     */
    setModelOverride(scope: ChatScope, peerId: string, route: ModelRoute): Promise<void>;
    /**
     * 切换指定 peer 的 agent preset（per-peer 覆盖）
     *
     * 已开始的会话保持锁定（blank-session contract）：只持久化为新会话默认，
     * 不 fork/rebuild 当前会话，避免历史工具调用与新 preset 工具集冲突。
     */
    setPresetOverride(scope: ChatScope, peerId: string, presetId: string): Promise<PresetSwitchOutcome>;
    /**
     * 清除 per-peer preset 覆盖，回到 config.preset / 默认（新会话生效）
     */
    clearPresetOverride(scope: ChatScope, peerId: string): Promise<PresetSwitchOutcome>;
    /**
     * fork + 重建会话（保留历史，换 model）
     *
     * options.route 缺省时沿用当前生效值。preset 沿用当前生效 preset（getEffectivePresetByKey）。
     * fork 不可用或失败时降级为 dispose（下次消息重建）。
     */
    private rebuildSession;
    clearModelOverride(scope: ChatScope, peerId: string): void;
    listAvailableModels(): Promise<ModelEntry[]>;
    listProviders(): string[];
    getSessionRecord(scope: ChatScope, peerId: string): SessionRecord | undefined;
    getStatus(scope: ChatScope, peerId: string): SessionStatus;
    getTokenUsage(scope: ChatScope, peerId: string): TokenUsageStats;
    exportMarkdown(scope: ChatScope, peerId: string): string;
    private countMessages;
    private sessionKey;
    /** prefs 命中沿用；miss 返回 0.5.x 派生候选，由 getOrCreate 按 resume 结果迁移或铸造 */
    private currentSessionId;
    /** 候选命中后落盘，后续永远走 prefs */
    private persistSessionId;
    private composePreset;
    /** 获取或恢复或创建会话（get → resume → create）；同 key 并发合并为一次 */
    getOrCreate(scope: ChatScope, peerId: string, senderId: string, replyTarget: ReplyTarget): Promise<SessionRecord>;
    /** getOrCreate 的实际打开流程（已通过 singleflight 保证同 key 串行） */
    private openSession;
    /**
     * 恢复会话；写句柄被瞬时占用时短暂重试。
     *
     * 占用窗口来自释放链（先注销 agent、后释放句柄）与插件热重载的双 fiber 窗口，
     * 通常几十毫秒内自解。重试只跨过这段瞬时占用；确实被其他界面长期持有时，
     * 转成 {@link SessionBusyError} 让用户收到可操作提示，而不是笼统的"处理异常"。
     *
     * 不能在这里"拿到 live agent 就直接复用"：那份 agent 不属于本 manager，
     * 返回空 dispose 句柄会让回收无法释放写句柄。
     */
    private resumeWithOwnershipRetry;
    /**
     * resume 失败后是否允许首次创建。
     *
     * 只有「会话确实不在盘上」才可创建：损坏/占用/后端故障沿用同一 id 重建，会把
     * 同一 sessionId 写进多个 project 目录，宿主 `list()` 随后报 duplicate，会话
     * 列表整体打不开（对齐宿主 `restoreOrCreateConfigured` 的 fail-loud 语义）。
     *
     * @returns 允许创建返回 true；拒绝时已记录 warn，调用方应抛出原 resume 错误。
     */
    private mayCreateAfterResumeFailure;
    /**
     * 确认候选会话缺失后决定用哪个 id 新建。
     *
     * - resume 等待期间 prefs 被并发改写（`/new` 换新会话）：采用 prefs 的最新 id，
     *   否则内存与 prefs 指向不同会话，重启后用户被切走；
     * - 候选来自 0.5.x 确定性派生：一律铸造新 id，确定性 id 不进入新建路径；
     * - 候选来自 prefs 且确认缺失：沿用该 id 新建，prefs 无需改写。
     */
    private resolveCreateId;
    findBySessionId(sessionId: string): SessionRecord | undefined;
    /**
     * 会话是否处于宿主的归档集合。
     *
     * 同步只读：直接问 workspaceRegistry 的 archivedSessionIds，没有 registry
     *（headless profile）时按未归档处理 —— 那种部署也没有归档 UI。
     */
    isSessionArchived(sessionId: string): boolean;
    /**
     * 本次失败是否应回复用户。
     *
     * 归档/占用这类状态在同一会话上往往连续触发（用户连发几条、或一次发多段），
     * 每条都回一遍只会刷屏。同一会话 + 同一原因在窗口内只提示一次；换了原因、
     * 或过了窗口仍然失败，会再次提示。
     *
     * @returns false 表示本次跳过提示（日志仍会记录）
     */
    shouldNotifyFailure(scope: ChatScope, peerId: string, kind: string): boolean;
    /**
     * 取消当前会话的归档（QQ 里唯一的自助入口，对应 `/unarchive`）。
     *
     * 只把 id 从宿主的归档集合里摘掉，不动会话内容，也不换 sessionId ——
     * 恢复成功后原绑定照旧，用户重发一条消息即可继续。
     */
    unarchive(scope: ChatScope, peerId: string): Promise<UnarchiveOutcome>;
    /**
     * 归档会话的 followup 会被宿主的 archived-session-gate 在 `agent/pre-step` 拒绝：
     * turn 以 `blocked` 结束、本轮消息被丢弃，模型一次都没跑。与其让用户等到超时
     * 或者完全没回应，这里直接抛 {@link SessionArchivedError}，由入站层转成可操作提示。
     *
     * 不自动反归档：归档是用户/宿主的显式状态，插件不替它反转；恢复入口交给
     * 用户（`/unarchive`、DSH 里取消归档，或 `/new` 换新会话）。
     */
    private assertSessionNotArchived;
    /**
     * 这条 session 对应的 QQ 地址。只读：不把宿主里的 agent 收进会话表，也不拥有它的生命周期。
     * 内存里有记录时沿用它的 replyTarget（含 msgId）；否则按 prefs 的 sessionId 反查对端。
     */
    deliveryAddress(sessionId: string): ReplyTarget | undefined;
    /** `qqbot:${appId}:${scope}:${peerId}` → scope + peer。只认本机器人的 key。 */
    private parseSessionKey;
    findByAgent(agent: DshAgent): SessionRecord | undefined;
    remove(scope: ChatScope, peerId: string): Promise<void>;
    /** Agent 工作目录：显式配置优先，缺省独立目录 ~/.dsh-qqbot/workspace（不随宿主进程 cwd） */
    private workspaceCache;
    private workspaceDir;
    /**
     * 原地压缩当前会话历史（保留 sessionId，用摘要替换旧历史）。
     *
     * compaction 是 preset 作用域服务，经 host adapter 从会话 preset 解析，
     * 全局注册的部署再兜底。这是「压缩上下文」的语义，区别于 remove() 的「换新会话」。
     */
    compact(scope: ChatScope, peerId: string, revive?: {
        senderId: string;
        replyTarget: ReplyTarget;
    }): Promise<CompactOutcome>;
    disposeAll(): Promise<void>;
    get size(): number;
}
//# sourceMappingURL=session-manager.d.ts.map