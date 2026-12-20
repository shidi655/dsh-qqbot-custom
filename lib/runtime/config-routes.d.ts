/**
 * 配置端点 RPC 处理器 — /api/dsh-qqbot/config
 *
 * 已绑定态的配置页数据面：
 * - config.get / config.set：配置回显与白名单写入（账号一致性 + 授权版本校验）
 * - commands.list：斜杠命令清单（供权限 UI 展示）
 * - model.options / model.catalog：模型提供方、模型（含输入模态）、Agent 预设候选
 *
 * 经宿主 Connection 共享通道调用（rpc-carrier.ts 注册）：来源围栏与浏览器
 * 认证由宿主在 handler 之前施加，本模块只做授权后的业务校验。
 */
import type { Logger } from '../types.ts';
import type { RpcMethodHandler } from '../rpc-carrier.ts';
import type { ModelOptionsProvider } from './model-options.ts';
/** 配置端点的行为注入 */
export interface ConfigRpcOptions {
    /** 当前生效配置（apply 时 loader 合并值，含默认值填充），config.get 回显用 */
    currentConfig?: () => Record<string, unknown>;
    /** 已绑定账号的脱敏 appId；null 表示未绑定 */
    boundAppId?: () => string | null;
    /** 斜杠命令清单（未绑定态注入空数组） */
    commands?: () => unknown;
    /** 模型/预设候选；缺省时各方法返回空列表（设置页降级为文本输入） */
    modelOptions?: ModelOptionsProvider;
    /** 配置写入处理（默认：最小合并写入 profile patch） */
    onUpdateConfig?: (config: Record<string, unknown>) => boolean;
}
/**
 * 创建配置端点的方法处理器（bootstrap / setup 经 registerPluginRpc 注册）。
 *
 * @param logger - 日志
 * @param options - 行为注入（配置回显/写入、命令清单、模型候选）
 */
export declare function createConfigRpcHandler(logger: Logger, options?: ConfigRpcOptions): RpcMethodHandler;
//# sourceMappingURL=config-routes.d.ts.map