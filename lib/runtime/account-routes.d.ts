import type { RpcMethodHandler } from '../rpc-carrier.ts';
import type { AccountAccessService } from './account-service.ts';
/**
 * 创建账号端点的方法处理器（bootstrap 经 registerPluginRpc 注册）。
 *
 * @param service - 账号访问服务（配对码与名单）
 */
export declare function createAccountRpcHandler(service: AccountAccessService): RpcMethodHandler;
//# sourceMappingURL=account-routes.d.ts.map