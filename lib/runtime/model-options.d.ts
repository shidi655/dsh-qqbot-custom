/**
 * 设置页的模型/预设候选来源 — 聚合宿主 `llm` 与 `agentPresets` 服务。
 *
 * 全部 fail-soft：服务未注入（headless 等）或读取失败时返回空列表，
 * 设置页据此降级为纯文本输入，不影响保存。
 */
import type { Context } from '@deepseek-ai/cordis';
import type { Logger } from '../types.ts';
/** 一个可选项（provider / model / preset 共用形态） */
export interface ModelOptionItem {
    id: string;
    name: string;
    description?: string;
    /** preset 不可加载时的原因（设置页置灰展示） */
    broken?: string;
    /** 模型接受的输入模态；缺省表示宿主未声明（未知） */
    inputModalities?: string[];
}
/** 设置页候选数据源 */
export interface ModelOptionsProvider {
    providers(): ModelOptionItem[];
    presets(): Promise<ModelOptionItem[]>;
    models(provider: string): Promise<ModelOptionItem[]>;
}
export declare function createModelOptionsProvider(ctx: Context, logger?: Logger): ModelOptionsProvider;
//# sourceMappingURL=model-options.d.ts.map