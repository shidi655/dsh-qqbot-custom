/**
 * 定时表达式解析 —— 纯函数，无副作用。
 *
 * 输入一段「以时间表达式开头」的文本，产出：
 *   { at: number, repeat?: {kind, ...}, rest: string }
 * `rest` 是时间表达式之后剩下的正文（提醒内容 / 任务 prompt）。
 *
 * 支持：
 *   - 相对：30m / 2h / 1d / 90s / 10分钟 / 2小时 / 1天
 *   - 绝对：09:30（今天，过了顺延明天）/ 明天 09:30 / 后天 09:30 / 2026-11-20 09:30
 *   - 周期：每天 09:30 / 每周一 09:30 / 每隔 30 分钟 / 每 2 小时
 */
const MS = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
const REL_UNIT = {
    '秒钟': 's', '秒': 's', 'seconds': 's', 'second': 's', 'secs': 's', 'sec': 's', 's': 's',
    '分钟': 'm', '分': 'm', 'minutes': 'm', 'minute': 'm', 'mins': 'm', 'min': 'm', 'm': 'm',
    '小时': 'h', '时': 'h', 'hours': 'h', 'hour': 'h', 'hrs': 'h', 'hr': 'h', 'h': 'h',
    '天': 'd', 'days': 'd', 'day': 'd', 'd': 'd',
};
// 长单位放前面，避免「分钟」被「分」抢先匹配
const REL_RE = /^(\d+)\s*(秒钟|秒|seconds|second|secs|sec|分钟|分|minutes|minute|mins|min|小时|时|hours|hour|hrs|hr|天|days|day|m|h|d|s)\s*/i;
const CN_WEEK = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 0, '天': 0 };

function weekday(ch) {
    if (ch in CN_WEEK)
        return CN_WEEK[ch];
    const n = Number(ch);
    if (Number.isInteger(n) && n >= 0 && n <= 7)
        return n === 7 ? 0 : n;
    return 1;
}
function atTime(now, daysAhead, hh, mm) {
    const d = new Date(now + daysAhead * 86400000);
    d.setHours(hh, mm, 0, 0);
    if (d.getTime() <= now)
        d.setTime(d.getTime() + 86400000);
    return d.getTime();
}
function atWeekday(now, wd, hh, mm) {
    const d = new Date(now);
    d.setHours(hh, mm, 0, 0);
    let diff = (wd - d.getDay() + 7) % 7;
    if (diff === 0 && d.getTime() <= now)
        diff = 7;
    d.setTime(d.getTime() + diff * 86400000);
    return d.getTime();
}
function isHourUnit(u) {
    return /^(小时|时|hours?|hrs?|h)$/i.test(u);
}

export function parseWhen(text, now = Date.now()) {
    const s = String(text ?? '').trim();
    if (!s)
        return { error: '缺少时间表达式' };
    let m;
    // ── 周期 ──
    if ((m = /^每天\s*(\d{1,2}):(\d{2})\s*/.exec(s))) {
        return { at: atTime(now, 0, +m[1], +m[2]), repeat: { kind: 'daily' }, rest: s.slice(m[0].length).trim() };
    }
    if ((m = /^每周\s*([一二三四五六日天0-7])\s*(\d{1,2}):(\d{2})\s*/.exec(s))) {
        const wd = weekday(m[1]);
        return { at: atWeekday(now, wd, +m[2], +m[3]), repeat: { kind: 'weekly', weekday: wd }, rest: s.slice(m[0].length).trim() };
    }
    if ((m = /^每(?:隔)?\s*(\d+)\s*(分钟|分|小时|时|minutes?|mins?|hours?|hrs?|m|h)\s*/i.exec(s))) {
        const n = Math.max(1, +m[1]);
        const intervalMs = n * (isHourUnit(m[2]) ? 3600000 : 60000);
        return { at: now + intervalMs, repeat: { kind: 'interval', intervalMs }, rest: s.slice(m[0].length).trim() };
    }
    // ── 绝对 ──
    if ((m = /^(明天|后天)\s*(\d{1,2}):(\d{2})\s*/.exec(s))) {
        const days = m[1] === '明天' ? 1 : 2;
        return { at: atTime(now, days, +m[2], +m[3]), rest: s.slice(m[0].length).trim() };
    }
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})\s*/.exec(s))) {
        const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0, 0);
        if (Number.isNaN(d.getTime()))
            return { error: '日期不合法' };
        return { at: d.getTime(), rest: s.slice(m[0].length).trim() };
    }
    if ((m = /^(\d{1,2}):(\d{2})\s*/.exec(s))) {
        const hh = +m[1], mm = +m[2];
        if (hh > 23 || mm > 59)
            return { error: '时间不合法' };
        return { at: atTime(now, 0, hh, mm), rest: s.slice(m[0].length).trim() };
    }
    // ── 相对 ──
    if ((m = REL_RE.exec(s))) {
        const unit = REL_UNIT[m[2].toLowerCase()] ?? 'm';
        return { at: now + (+m[1]) * MS[unit], rest: s.slice(m[0].length).trim() };
    }
    return { error: `无法识别时间表达式：${s.slice(0, 20)}` };
}

/**
 * 计算周期任务的下一次触发时间（一次性任务返回 undefined）。
 * 从 job.at 起按固定步长推进到 > now，避免宿主停机期间产生漂移；
 * 有迭代上限兜底，防止极端情况下死循环。
 */
export function advanceAt(job, now = Date.now()) {
    const r = job.repeat;
    if (!r)
        return undefined;
    const step = r.kind === 'interval' ? Math.max(60000, r.intervalMs || 60000)
        : r.kind === 'daily' ? 86400000
            : 7 * 86400000;
    let next = job.at;
    let guard = 0;
    while (next <= now && guard < 2000) {
        next += step;
        guard += 1;
    }
    return guard >= 2000 ? now + step : next;
}

/** 本地时区可读时间（不用 toISOString，避免 UTC 差 8 小时）。 */
export function formatAt(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
