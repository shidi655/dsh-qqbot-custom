/** A dedicated data root isolates preferences and media between Host instances. */
export declare function resolvePluginHome(dataDir: string | undefined, userHome: string): string;
/** 默认保持已有数据路径；隔离实例通过 QQBOT_DATA_DIR 指定独立目录。 */
export declare const PLUGIN_HOME: string;
/**
 * agent 工作目录：显式配置优先（空串视为未配置），缺省 PLUGIN_HOME/workspace。
 * 前导 `~` / `~/...` 展开为家目录；`~user` 等其余写法按字面路径解析。
 * `~/` 之后一律相对家目录：`~//etc` 得到 `<家目录>/etc`，而不是被 resolve 当成绝对路径 `/etc`。
 *
 * session 创建、路径白名单（send-file 工具与交付物投递）共用此解析，
 * 保证「agent 在哪写文件」与「白名单允许哪个目录」不漂移。
 */
export declare function resolveAgentCwd(cwdConfig: string | undefined): string;
/**
 * 路径白名单根目录（sendFile.extraRoots）的解析 — 发送附件与交付物投递共用。
 *
 * `~` / `~/…` 展开为家目录（与 resolveAgentCwd 的写法约定一致）：调用方随后对根做 realpath，
 * 字面的 `~` 解析不到，会让这条白名单静默失效。
 * 其余写法（绝对路径、`~user` 等）按字面返回，不存在时由调用方按「该根无效」处理。
 */
export declare function resolveAllowedRoot(root: string): string;
//# sourceMappingURL=dirs.d.ts.map