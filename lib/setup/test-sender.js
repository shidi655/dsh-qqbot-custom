/**
 * 测试消息发送器 —— 进程内单例，持有「当前活跃网关」的主动推送函数。
 *
 * 由 gateway/bootstrap.js 在 bot 实例就绪后注册，dispose 时注销。
 * 配置面板的「发送测试消息」按钮经 /qqbot/im-qqbot/test 路由调用它，
 * 复用同一个 bot 实例（含已缓存的 access_token），不再另起连接。
 *
 * HMR 重载会重新 import 本模块（状态归零），随后 bootstrapGateway 重新
 * 注册；因此不会残留指向已停止 bot 的旧引用。
 */
let current = null;

export function setTestSender(fn) {
    current = fn;
}

/** 仅当传入的仍是当前注册者时清除，避免 HMR 双 fiber 交错误清 */
export function clearTestSender(fn) {
    if (current === fn)
        current = null;
}

export function getTestSender() {
    return current;
}
