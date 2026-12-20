import { newCommand, compactCommand, unarchiveCommand } from "./session.js";
import { modelCommand } from "./model.js";
import { presetCommand } from "./preset.js";
import { statusCommand } from "./status.js";
import { helpCommand } from "./help.js";
import { pingCommand, versionCommand, stopCommand, meCommand } from "./misc.js";
import { sessionsCommand, useCommand } from "./sessions.js";
import { notifySwitchCommand, quietToggleCommand } from "./notify-switch.js";
import { remindCommand, taskCommand, jobsCommand, cancelCommand, alwaysCommand, autoCommand, denyCommand } from "./schedule.js";
/** 中文命令别名：与英文名并列注册（原定制功能，保留 / 前缀显式意图） */
const ZH_ALIASES = {
    'new': ['新会话', '新建'],
    'compact': ['整理', '压缩'],
    'unarchive': ['恢复归档', '取消归档'],
    'model': ['模型'],
    'preset': ['预设'],
    'stop': ['停止'],
    'bot-ping': ['自检'],
    'bot-version': ['版本'],
    'bot-me': ['我的信息'],
    'bot-status': ['运行状态'],
    'remind': ['提醒'],
    'task': ['定时任务'],
    'jobs': ['任务列表'],
    'cancel': ['取消', '取消任务'],
    'always': ['总是允许'],
    'auto': ['自动批准'],
    'deny': ['拒绝'],
    'sessions': ['会话', '会话列表', '列出会话'],
    'use': ['切换', '切换会话'],
    'notify': ['通知开关'],
    'bot-help': ['帮助', '指令列表'],
};
function withChineseAliases(commands) {
    for (const cmd of commands) {
        const primary = Array.isArray(cmd.name) ? cmd.name[0] : cmd.name;
        const zh = ZH_ALIASES[primary];
        if (!zh || zh.length === 0) continue;
        const names = Array.isArray(cmd.name) ? [...cmd.name] : [cmd.name];
        for (const alias of zh) if (!names.includes(alias)) names.push(alias);
        cmd.name = names;
    }
    return commands;
}
/**
 * 构建标准命令列表
 */
export function buildCommandList(deps) {
    const commands = [
        // 通用能力（底层 agent）
        newCommand(deps),
        unarchiveCommand(deps),
        compactCommand(deps),
        modelCommand(deps),
        presetCommand(deps),
        stopCommand(deps),
        // QQBot 特有
        pingCommand(),
        versionCommand(deps),
        meCommand(deps),
        statusCommand(deps),
        // 定时提醒 / 定时任务 + 审批增强命令（/always /auto /deny）
        remindCommand(deps),
        taskCommand(deps),
        jobsCommand(deps),
        cancelCommand(deps),
        alwaysCommand(deps),
        autoCommand(deps),
        denyCommand(deps),
        // 会话管理（列出 / 切换到宿主里的其它会话）
        sessionsCommand(deps),
        useCommand(deps),
        // 通知开关
        notifySwitchCommand(deps),
        quietToggleCommand(deps),
    ];
    // help 需要访问完整列表（含自身），通过闭包惰性引用
    commands.push(helpCommand(deps, () => commands));
    withChineseAliases(commands);
    for (const command of commands) {
        const original = command.handler;
        command.handler = ctx => {
            const service = deps.manager.accountAccess;
            const error = service ? service.commandAccessError(ctx.message.senderId) : '斜杠命令服务尚未就绪。';
            return error ? Promise.resolve(error) : original(ctx);
        };
    }
    return commands;
}
export function describeCommands(deps) {
    const mode = deps.manager.accountAccess?.currentAccess().commandMode ?? deps.config.access.commandMode ?? 'open';
    return buildCommandList(deps).map((command) => {
        const names = Array.isArray(command.name) ? command.name : [command.name];
        return {
            name: names[0] ?? '',
            aliases: names.slice(1),
            description: command.description ?? '',
            category: command.category,
            scope: mode === 'open' ? 'all' : mode === 'disabled' ? 'disabled' : 'owner',
            ...(command.hidden === true ? { hidden: true } : {}),
        };
    }).filter((descriptor) => descriptor.name !== '');
}
//# sourceMappingURL=index.js.map
