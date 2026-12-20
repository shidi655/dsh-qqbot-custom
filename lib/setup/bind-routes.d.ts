/**
 * 绑定端点 RPC 处理器 — /api/dsh-qqbot/bind
 *
 * 只负责凭据生命周期：扫码状态机、手动提交、解绑。配置读写与配置页候选
 * 数据在 `/api/dsh-qqbot/config`（runtime/config-routes.ts）。
 *
 * 经宿主 Connection 共享通道调用（rpc-carrier.ts 注册）：来源围栏与浏览器
 * 认证由宿主在 handler 之前施加；本模块只做授权后的业务校验。
 */
import type { Logger } from '../types.ts';
import type { BindingService } from './binding-service.ts';
import type { RpcMethodHandler } from '../rpc-carrier.ts';
import { type SetupCredentials } from './persist.ts';
import type { BotConnectionInfo } from '../shared/bind-protocol.ts';
/** 手动凭据提交的处理结果 */
export interface ManualSubmitResult {
    /** 是否已持久化（false = 落盘失败，需展示手动配置指引） */
    persisted: boolean;
    /** 失败原因（persisted=false 时回传给表单展示） */
    error?: string;
}
/** 解绑处理结果 */
export interface UnbindResult {
    persisted: boolean;
    error?: string;
}
/** 处理器行为注入 */
export interface BindRpcOptions {
    /**
     * 已绑定态：返回脱敏的 appId（可回显，非机密），null 表示未绑定。
     * 已绑定 fiber 注册处理器时提供；待绑定流程不提供。
     */
    boundAppId?: () => string | null;
    /**
     * 手动凭据提交处理（默认：persist 到 profile patch）。
     * 待绑定流程会注入「先终止扫码轮询」的包装。
     */
    onManualCredentials?: (credentials: SetupCredentials) => ManualSubmitResult;
    /**
     * 解绑处理（默认：移除 profile patch 中的凭据字段）。
     * 未绑定态调用返回 not-bound 错误，不触达本回调。
     */
    onUnbind?: () => UnbindResult;
    /**
     * 已绑定态：返回网关（QQ WebSocket）连接详情（状态、起点、延迟、重连次数、原因）。
     * 缺省时不带 connection 字段，客户端不展示状态点。
     */
    connection?: () => BotConnectionInfo;
}
/**
 * 创建绑定端点的方法处理器（setup/index.ts 经 registerPluginRpc 注册）。
 *
 * @param service - 绑定状态机；已绑定 fiber 传 null（无扫码流程）
 * @param logger - 日志
 * @param options - 行为注入（bound 态回显、manual/unbind 处理）
 */
export declare function createBindRpcHandler(service: BindingService | null, logger: Logger, options?: BindRpcOptions): RpcMethodHandler;
//# sourceMappingURL=bind-routes.d.ts.map