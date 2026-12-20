/**
 * 宿主侧 RPC 载体 —— 把方法处理器挂到宿主 Connection 共享通道。
 *
 * 与 dsh-im 的 registerManagementRpc 同款方案：在 ctx.connection.fetch 上
 * 注册一条 POST 精确路由，实现 client-request / server-response 信封协议，
 * 以 payload.method 分发到插件方法处理器。来源围栏（Host/Origin trust）
 * 与浏览器认证由宿主在 fetch handler 之前施加——插件不再自建围栏。
 *
 * 处理器返回 { ok, value | error:{code, message, details} }；抛错收敛为
 * qqbot/internal。注册随 ctx.inject(['connection']) 子 fiber 生命周期
 * 自动清理（宿主注册表按 fiber 记账），disposer 仅作提前卸载用。
 */
import type { Context } from '@deepseek-ai/cordis';
import type { ConnectionRpcResult } from '@deepseek-ai/dsh-client-connection';
/** 方法处理器的返回形态，直接复用宿主契约。 */
export type RpcResult = ConnectionRpcResult<unknown>;
/** 一个端点内的方法处理器：按 method 分发，payload 为调用参数 */
export type RpcMethodHandler = (method: string, payload: Record<string, unknown>, signal: AbortSignal) => Promise<RpcResult> | RpcResult;
declare function ok(value: unknown): RpcResult;
declare function failure(code: string, message: string): RpcResult;
/**
 * 注册一个插件 RPC 端点。ctx.inject(['connection']) 子 fiber 内注册：
 * connection 服务缺席（极老宿主）时静默跳过；fiber 卸载时路由随之注销。
 *
 * @returns 注入子 fiber（thenable + dispose）：dispose 即注销该端点全部
 *          路由；HMR 时宿主随插件 fiber 卸载自动调用，调用方通常无需触碰。
 */
export declare function registerPluginRpc(ctx: Context, endpoint: string, handler: RpcMethodHandler): {
    dispose(): Promise<void>;
};
export { ok as rpcOk, failure as rpcFailure };
//# sourceMappingURL=rpc-carrier.d.ts.map