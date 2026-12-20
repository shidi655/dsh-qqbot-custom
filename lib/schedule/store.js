/**
 * 定时任务存储 —— JSON 文件，放在项目目录下（复用 memoryDir）。
 *
 * 原子写（tmp + rename）；写前重读磁盘合并，避免多入口互相覆盖。
 * 只读 Node 内置模块，不引后端依赖。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';

export const SCHEDULE_FILE_NAME = 'SCHEDULES.json';

export function scheduleDir(config) {
    const configured = config?.memoryDir;
    return typeof configured === 'string' && configured.trim().length > 0
        ? resolve(configured.trim())
        : resolve(homedir(), '.dsh-qqbot', 'memory');
}
export function scheduleFile(config) {
    return join(scheduleDir(config), SCHEDULE_FILE_NAME);
}

function readJobs(config, logger) {
    const file = scheduleFile(config);
    try {
        if (!existsSync(file))
            return [];
        const parsed = JSON.parse(readFileSync(file, 'utf8'));
        if (Array.isArray(parsed))
            return parsed;
        if (parsed && Array.isArray(parsed.jobs))
            return parsed.jobs;
        return [];
    }
    catch (err) {
        logger?.warn?.(`qqbot-schedule: 读取失败 ${err instanceof Error ? err.message : String(err)}`);
        return [];
    }
}

function writeJobs(config, jobs, logger) {
    const dir = scheduleDir(config);
    mkdirSync(dir, { recursive: true });
    const file = scheduleFile(config);
    const tmp = `${file}.tmp`;
    // 写前重读：把本次没碰到的其它入口写入的 job 合回来
    const onDisk = readJobs(config, logger);
    const ids = new Set(jobs.map((j) => j.id));
    const merged = [...jobs, ...onDisk.filter((j) => !ids.has(j.id))];
    writeFileSync(tmp, JSON.stringify({ jobs: merged }, null, 2), 'utf8');
    renameSync(tmp, file);
    return merged;
}

export class ScheduleStore {
    config;
    logger;
    constructor(config, logger) {
        this.config = config;
        this.logger = logger;
    }
    list() {
        return readJobs(this.config, this.logger).filter((j) => j && j.id && j.status === 'active');
    }
    all() {
        return readJobs(this.config, this.logger);
    }
    add(job) {
        const jobs = readJobs(this.config, this.logger);
        jobs.push(job);
        writeJobs(this.config, jobs, this.logger);
        return job;
    }
    /** 取消（标记 canceled，不物理删除，便于审计） */
    cancel(id) {
        const jobs = readJobs(this.config, this.logger);
        const job = jobs.find((j) => j.id === id);
        if (!job)
            return false;
        job.status = 'canceled';
        writeJobs(this.config, jobs, this.logger);
        return true;
    }
    /** 触发后更新：周期任务推进 nextAt，一次性任务标记 done */
    markFired(job, nextAt) {
        const jobs = readJobs(this.config, this.logger);
        const cur = jobs.find((j) => j.id === job.id);
        if (!cur)
            return;
        if (nextAt === undefined) {
            cur.status = 'done';
        }
        else {
            cur.at = nextAt;
        }
        cur.lastFiredAt = Date.now();
        writeJobs(this.config, jobs, this.logger);
    }
    /** 幂等：同一 job + 同一触发时刻只认一次（at-least-once 的下游去重） */
    purgeFired(seen) {
        // seen: Map<id, at> —— 本次进程内已发过的触发时刻
        // 这里不落盘，交给 scheduler 的内存去重；文件只保留状态真源
        return seen;
    }
}
