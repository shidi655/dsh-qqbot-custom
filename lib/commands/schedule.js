/**
 * 定时 / 审批增强命令 —— 远程助理工作侧交互。
 *
 * 全部命令都是用户显式发起才动作，不主动给用户发消息。
 * 依赖（scheduleService / approvalChannel）在 handler 里经 deps.manager 惰性访问：
 * setupMiddlewares 在 bootstrap 里早于两者的赋值，不能在 buildCommandList 时捕获。
 */
import { randomUUID } from 'node:crypto';
import { parseWhen, formatAt } from "../schedule/time-parse.js";
import { ScheduleStore } from "../schedule/store.js";
function services(deps) {
    return {
        approval: deps.manager.approvalChannel,
        schedule: deps.manager.scheduleService,
        store: new ScheduleStore(deps.config, deps.logger),
    };
}
function jobLine(job) {
    const kind = job.kind === 'task' ? '任务' : '提醒';
    const repeat = job.repeat ? ` · ${job.repeat.kind === 'daily' ? '每天' : job.repeat.kind === 'weekly' ? '每周' : '周期'}` : '';
    const text = String(job.text ?? '').slice(0, 40);
    return `• \`${job.id}\` [${kind}] ${formatAt(job.at)}${repeat}\n  ${text}`;
}
/** /remind <时间> <内容> —— 定时提醒（纯文本到固定目标） */
export function remindCommand(deps) {
    return {
        name: 'remind',
        category: 'qqbot',
        scope: 'all',
        description: '定时提醒：/remind 30m 内容',
        usage: '/remind <时间> <内容>\n时间：30m / 2h / 09:30 / 明天 09:30 / 每天 09:30 / 每 2 小时',
        handler: (cmdCtx) => {
            const raw = (cmdCtx.command?.raw ?? '').trim();
            const parsed = parseWhen(raw);
            if ('error' in parsed)
                return `⚠️ ${parsed.error}`;
            const text = parsed.rest.trim();
            if (!text)
                return '⚠️ 提醒内容不能为空';
            const job = {
                id: randomUUID().slice(0, 8),
                kind: 'reminder',
                at: parsed.at,
                repeat: parsed.repeat,
                text,
                status: 'active',
                createdAt: Date.now(),
                createdBy: cmdCtx.message?.senderId ?? 'unknown',
            };
            services(deps).store.add(job);
            return `✅ 提醒已设定：${formatAt(job.at)}${job.repeat ? '（周期）' : ''}\nID \`${job.id}\` · ${text}`;
        },
    };
}
/** /task <时间> <prompt> —— 自动化任务（到点把 prompt 交给 agent 执行） */
export function taskCommand(deps) {
    return {
        name: 'task',
        category: 'qqbot',
        scope: 'all',
        description: '定时自动化任务：/task 每天 09:00 汇总……',
        usage: '/task <时间> <要执行的任务>\n到点把任务内容作为一条消息发给机器人执行，结果推到 QQ',
        handler: (cmdCtx) => {
            const raw = (cmdCtx.command?.raw ?? '').trim();
            const parsed = parseWhen(raw);
            if ('error' in parsed)
                return `⚠️ ${parsed.error}`;
            const text = parsed.rest.trim();
            if (!text)
                return '⚠️ 任务内容不能为空';
            const job = {
                id: randomUUID().slice(0, 8),
                kind: 'task',
                at: parsed.at,
                repeat: parsed.repeat,
                text,
                status: 'active',
                createdAt: Date.now(),
                createdBy: cmdCtx.message?.senderId ?? 'unknown',
            };
            services(deps).store.add(job);
            return `✅ 任务已设定：${formatAt(job.at)}${job.repeat ? '（周期）' : ''}\nID \`${job.id}\` · ${text}`;
        },
    };
}
/** /jobs —— 列出所有未完成的定时任务 */
export function jobsCommand(deps) {
    return {
        name: 'jobs',
        category: 'qqbot',
        scope: 'all',
        description: '列出定时任务 / 提醒',
        handler: () => {
            const list = services(deps).store.list().sort((a, b) => a.at - b.at);
            if (list.length === 0)
                return '当前没有定时任务。用 /remind 或 /task 创建。';
            return ['📋 **定时任务**', '', ...list.map(jobLine)].join('\n');
        },
    };
}
/** /cancel <id> —— 取消定时任务 */
export function cancelCommand(deps) {
    return {
        name: 'cancel',
        category: 'qqbot',
        scope: 'all',
        description: '取消定时任务：/cancel <id>',
        handler: (cmdCtx) => {
            const id = (cmdCtx.command?.raw ?? '').trim().split(/\s+/)[0] ?? '';
            if (!id)
                return '⚠️ 用法：/cancel <id>（id 见 /jobs）';
            const ok = services(deps).store.cancel(id);
            return ok ? `✅ 已取消 \`${id}\`` : `没找到任务 \`${id}\`（用 /jobs 查看）`;
        },
    };
}
/** /always —— 当前会话后续审批自动允许，并放行当前这张卡片 */
export function alwaysCommand(deps) {
    return {
        name: 'always',
        category: 'qqbot',
        scope: 'all',
        description: '本会话审批总是允许',
        handler: () => {
            const approval = services(deps).approval;
            if (!approval)
                return '⚠️ 审批通道未就绪';
            return approval.approveAlways();
        },
    };
}
/** /auto on|off —— 全局自动批准开关 */
export function autoCommand(deps) {
    return {
        name: 'auto',
        category: 'qqbot',
        scope: 'all',
        description: '自动批准：/auto on|off',
        handler: (cmdCtx) => {
            const approval = services(deps).approval;
            if (!approval)
                return '⚠️ 审批通道未就绪';
            const arg = (cmdCtx.command?.raw ?? '').trim().toLowerCase();
            if (!arg)
                return approval.autoState();
            if (arg === 'on' || arg === 'off')
                return approval.setAutoAll(arg === 'on');
            return '⚠️ 用法：/auto on 或 /auto off';
        },
    };
}
/** /deny [理由] —— 拒绝当前显示的审批卡片 */
export function denyCommand(deps) {
    return {
        name: 'deny',
        category: 'qqbot',
        scope: 'all',
        description: '拒绝当前审批：/deny [理由]',
        handler: (cmdCtx) => {
            const approval = services(deps).approval;
            if (!approval)
                return '⚠️ 审批通道未就绪';
            const reason = (cmdCtx.command?.raw ?? '').trim();
            return approval.denyActive(reason);
        },
    };
}
