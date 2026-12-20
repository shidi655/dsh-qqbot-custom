/**
 * 通知开关命令 —— 在 QQ 上直接开关「完成 / 异常 / 审批 / 提问 / 安静模式」推送。
 *
 * 写入走与 /config 面板相同的 updateProfileConfig 链路（合并进 cordis.patch.yml
 * 的 im-qqbot config 并触发 HMR 热重载），不新建配置键、不碰凭据。
 *
 * 个人用 / 工作向：scope=c2c，文案干练。
 */
import { updateProfileConfig } from "../setup/persist.js";
import { getProfileDir } from "../shared/index.js";

/** 可开关项：命令别名 → { 配置键, 中文名 } */
const SWITCHES = {
    complete: { key: 'notifyOnComplete', label: '完成通知' },
    error: { key: 'notifyOnError', label: '异常通知' },
    approval: { key: 'notifyApproval', label: '审批推送' },
    question: { key: 'notifyQuestion', label: '提问推送' },
    quiet: { key: 'quietMode', label: '安静模式' },
};
// 中文别名
const ZH = {
    '完成': 'complete', '完成通知': 'complete',
    '异常': 'error', '报错': 'error', '异常通知': 'error',
    '审批': 'approval', '审批推送': 'approval',
    '提问': 'question', '提问推送': 'question',
    '安静': 'quiet', '安静模式': 'quiet', '静默': 'quiet',
};

function onOff(token) {
    const t = String(token ?? '').toLowerCase();
    if (['on', '开', '开启', '打开', '1', 'true', 'yes'].includes(t))
        return true;
    if (['off', '关', '关闭', '0', 'false', 'no'].includes(t))
        return false;
    return undefined;
}

function statusLines(config) {
    const lines = ['**通知开关**（当前状态）', ''];
    for (const [name, def] of Object.entries(SWITCHES)) {
        const on = config?.[def.key] !== false && config?.[def.key] !== undefined ? true : !!config?.[def.key];
        lines.push(`• ${def.label}：${on ? '开' : '关'}`);
    }
    lines.push('', '用法：`/notify <项> on|off`，如 `/notify approval off`；`/notify` 查看状态。');
    return lines.join('\n');
}

/** /notify —— 查看或切换通知类开关 */
export function notifySwitchCommand({ config, logger }) {
    return {
        name: ['notify', '通知开关'],
        category: 'qqbot',
        scope: 'c2c',
        description: '查看/开关通知类推送（完成/异常/审批/提问/安静模式）',
        usage: '/notify 查看状态\n/notify <complete|error|approval|question|quiet> <on|off>',
        handler: (cmdCtx) => {
            const raw = (cmdCtx.command?.raw ?? '').trim();
            if (!raw)
                return statusLines(config);
            const parts = raw.split(/\s+/);
            const keyToken = (parts[0] ?? '').toLowerCase();
            const valToken = parts[1];
            const name = SWITCHES[keyToken] ? keyToken : ZH[keyToken];
            if (!name)
                return `未知项「${parts[0]}」。可用：complete / error / approval / question / quiet（或中文：完成/异常/审批/提问/安静）`;
            const val = onOff(valToken);
            if (val === undefined)
                return `用法：/notify ${parts[0]} on|off（当前：${config?.[SWITCHES[name].key] ? '开' : '关'}）`;
            const def = SWITCHES[name];
            const ok = updateProfileConfig({ [def.key]: val }, getProfileDir(), logger);
            if (!ok)
                return `⚠️ 保存失败，${def.label}未改动（profile 目录不可写？）`;
            return `✅ ${def.label}已${val ? '开' : '关'}，插件正在重载。<具体状态重载后用 /notify 查看>`;
        },
    };
}

/** /安静模式（别名 /quiet-toggle）—— 直接切换安静模式 */
export function quietToggleCommand({ config, logger }) {
    return {
        name: ['安静模式', 'quiet-toggle'],
        category: 'qqbot',
        scope: 'c2c',
        description: '切换安静模式（开↔关）：只发最终结果，不刷过程',
        usage: '/安静模式',
        handler: () => {
            const next = !config?.quietMode;
            const ok = updateProfileConfig({ quietMode: next }, getProfileDir(), logger);
            if (!ok)
                return '⚠️ 保存失败，安静模式未改动（profile 目录不可写？）';
            return `✅ 安静模式已${next ? '开' : '关'}，插件正在重载。`;
        },
    };
}