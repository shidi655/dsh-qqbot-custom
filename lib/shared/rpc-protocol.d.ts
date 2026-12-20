/**
 * 端内 RPC 协议 —— 宿主 Connection 通道上的共享契约。
 *
 * 浏览器可写面不再注册裸 webServer 路由，而是挂宿主 `/api` 共享通道
 * （ctx.connection.fetch）：来源围栏（Host/Origin trust）与浏览器认证由
 * 宿主在 handler 之前施加，插件只做授权后的业务校验。
 *
 * 通道模型：一个端点 = 一条 connection fetch 路由（POST + 信封协议），
 * 端点内以 method 字段分发。本模块必须保持纯常量（零 node 依赖）：
 * 客户端 bundle 会内联。
 */
/** 共享 Fetch 通道（宿主 connection 固定值） */
export declare const RPC_CHANNEL = "/api";
/** 凭证生命周期端点（fetch 路由 path = `/api/dsh-qqbot/bind`） */
export declare const BIND_RPC_ENDPOINT = "dsh-qqbot/bind";
/** 配置页数据端点（fetch 路由 path = `/api/dsh-qqbot/config`） */
export declare const CONFIG_RPC_ENDPOINT = "dsh-qqbot/config";
/** 访问控制端点（fetch 路由 path = `/api/dsh-qqbot/account`） */
export declare const ACCOUNT_RPC_ENDPOINT = "dsh-qqbot/account";
/** 绑定端点的方法名（仅凭证生命周期） */
export declare const BIND_METHODS: {
    readonly state: "bind.state";
    readonly refresh: "bind.refresh";
    readonly manual: "bind.manual";
    readonly unbind: "bind.unbind";
};
/** 配置端点的方法名（配置读写 + 配置页候选数据） */
export declare const CONFIG_METHODS: {
    readonly configGet: "config.get";
    readonly configSet: "config.set";
    readonly commands: "commands.list";
    readonly modelOptions: "model.options";
    readonly modelCatalog: "model.catalog";
};
/** model.catalog 的单个模型条目 */
export interface ModelCatalogModel {
    id: string;
    name: string;
    /**
     * 模型接受的输入模态（宿主词表：text / image）。
     * 缺省表示宿主未声明（未知）；显式给出但不含 image 表示明确不支持。
     */
    inputModalities?: string[];
}
/** model.catalog 的单个提供方条目 */
export interface ModelCatalogProvider {
    id: string;
    name: string;
    models: ModelCatalogModel[];
}
/** model.catalog 的返回载荷：一次聚合全部提供方及其公开模型 */
export interface ModelCatalogResult {
    providers: ModelCatalogProvider[];
}
/** 账号端点的方法名（仅访问控制：配对码与名单） */
export declare const ACCOUNT_METHODS: {
    readonly pairStatus: "pair.status";
    readonly pairIssue: "pair.issue";
    readonly pairEnd: "pair.end";
    readonly pairManual: "pair.manual";
    readonly pairRename: "pair.rename";
    readonly pairRevoke: "pair.revoke";
};
/** 错误码（客户端按 code 区分冲突/重载/传输失败等语义） */
export declare const RPC_ERROR_CODES: {
    /** 配置保存与他人写入冲突（旧 HTTP 409） */
    readonly configConflict: "config/conflict";
    /** 配置草稿所属账号已变化，禁止跨账号写入。 */
    readonly accountChanged: "config/account-changed";
    /** 插件正在重载，动作未生效（旧 HTTP 503） */
    readonly pluginReloading: "plugin/reloading";
    /** 传输层 404：端点未注册（插件未启用/已卸载） */
    readonly routeMissing: "transport/404";
    /** 未知方法名（客户端 bug，非用户可见状态） */
    readonly unknownMethod: "qqbot/unknown-method";
};
//# sourceMappingURL=rpc-protocol.d.ts.map