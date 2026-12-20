/**
 * 结果文本清洗 —— 安静模式共用。
 *
 * 只保留「最终回复」：从 assistant/message 的 content 里取纯文本块，
 * 并剥掉模型可能夹带进正文的 <think>/<reasoning> 推理段落。
 * reasoning-delta 帧、tool-* 事件不在这里处理（由 outbound 路由拦截）。
 */

/** 取 content 里的纯文本块（与旧 onMessage / global-bridge.textOf 口径一致） */
export function textFromContent(content) {
    if (!Array.isArray(content))
        return '';
    const parts = [];
    for (const block of content) {
        if (block && block.type === 'text' && typeof block.text === 'string' && block.text)
            parts.push(block.text);
    }
    return parts.join('\n');
}

const THINK_BLOCK = /<(think|thinking|reasoning|thought|analysis)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const THINK_OPEN = /<(think|thinking|reasoning|thought|analysis)\b[^>]*>[\s\S]*$/gi;
const THINK_CLOSE = /<\/(think|thinking|reasoning|thought|analysis)\s*>/gi;

/** 去掉思考/推理块，返回可直接发给用户的正文 */
export function cleanResult(text) {
    if (typeof text !== 'string')
        return '';
    return text
        .replace(THINK_BLOCK, '')
        .replace(THINK_OPEN, '')
        .replace(THINK_CLOSE, '')
        .trim();
}

/** 一步到位：content → 最终回复文本（纯文本块 + 去推理块） */
export function finalReplyText(content) {
    return cleanResult(textFromContent(content));
}
