/**
 * 宿主 API 适配层 — 收口所有版本漂移点，一次探测按需复用。
 *
 * 宿主新旧版本 API 形态不同（本插件踩过的漂移：events → snapshotEvents、
 * presets.serviceFor 实例方法 → serviceForAgent 模块函数、./fork 子路径导出）。
 * 调用方只依赖本模块的稳定签名，不再直接假设宿主形态。
 */
import type { Context } from '@deepseek-ai/cordis';
/** 日志最小接口 */
export interface AdapterLogger {
    info(msg: string): void;
    warn(msg: string): void;
    debug?(msg: string): void;
}
export interface HostAdapter {
    /** 会话事件读取：新宿主 snapshotEvents()，旧宿主 events getter */
    sessionEvents(session: {
        snapshotEvents?: () => readonly unknown[];
        events?: readonly unknown[];
    }): readonly unknown[];
    /** preset 作用域服务解析：旧宿主实例方法 / 新宿主模块函数 */
    serviceFor(agent: {
        ctx: unknown;
    }, name: string): Promise<unknown | undefined>;
    /** 全局服务读取（未注册返回 undefined，不抛） */
    globalService(name: string): unknown | undefined;
    /** 官方 fork seed 构造；旧宿主无导出时返回 undefined */
    buildForkSeed(events: readonly unknown[], boundary: number): Promise<readonly unknown[] | undefined>;
    /** 会话 header 读取（取 agentPreset 等）；会话不存在、服务缺失或读取失败返回 undefined */
    sessionHeader(sessionId: string): Promise<SessionHeaderLike | undefined>;
    /**
     * 会话是否存在于持久化层。
     *
     * `undefined` = 没有求证手段（宿主未注册 sessionPersistence，或其形态不含
     * `stat`）。调用方不得把它当成「不存在」——那正是重建已存在会话、撞出重复
     * id 的根因。后端真故障时照常抛出。
     */
    sessionExists(sessionId: string): Promise<boolean | undefined>;
    /**
     * 将会话挂载到其 cwd 对应的工作区（侧边栏可见性）。
     *
     * 全部 fail-soft：workspaceRegistry 未挂载（如 headless profile）→ debug；
     * create/attach 失败或宿主接口演进（无 attachSession）→ warn，绝不抛出。
     * `attachSession` 幂等，创建与恢复路径都可安全调用；升级后老会话自动补挂。
     */
    attachSessionToWorkspace(sessionId: string, cwd: string): Promise<void>;
    /**
     * 会话是否被宿主归档。
     *
     * 归档会话在 `agent/pre-step` 就被 archived-session-gate 拒绝：turn 以
     * `blocked` 收场，且本轮消息被丢弃。同步只读 workspaceRegistry 的归档集合，
     * 每次现读（归档是宿主 UI 随时可写的状态）；无 registry 视为未归档。
     */
    isSessionArchived(sessionId: string): boolean;
    /**
     * 把会话从宿主的归档集合恢复。
     *
     * @returns 宿主提供并成功执行返回 true；能力缺失或执行失败返回 false
     *（调用方据此提示用户手动取消归档，绝不把失败当成已恢复）。
     */
    unarchiveSession(sessionId: string): Promise<boolean>;
    /** 探测结果摘要（启动契约检查用） */
    readonly capabilities: string[];
}
/** 会话 header 的最小结构（只读插件关心的字段；`agentPreset` 在 header 顶层） */
export interface SessionHeaderLike {
    agentPreset?: string;
}
/** 工作区实体最小契约（对齐 dsh-workspace Workspace） */
export interface WorkspaceLike {
    readonly path?: string;
    attachSession(sessionId: string): Promise<void>;
}
/** workspaceRegistry 服务最小契约（对齐 dsh-workspace WorkspaceRegistry） */
export interface WorkspaceRegistryLike {
    /** 获取目录对应的现有工作区；不存在时创建（幂等；路径须已存在且为目录） */
    create(path: string, title?: string): Promise<WorkspaceLike>;
    /** 全局归档会话 id（getter；缺失表示当前宿主无法判定归档） */
    readonly archivedSessionIds?: readonly string[];
    /** 把会话从归档集合恢复；缺失表示宿主未提供该能力 */
    unarchiveSession?: (sessionId: string) => Promise<void>;
}
export declare function createHostAdapter(ctx: Context, logger?: AdapterLogger): HostAdapter;
/** 测试辅助：清空模块缓存 */
export declare function _resetAdapterCache(): void;
//# sourceMappingURL=adapter.d.ts.map