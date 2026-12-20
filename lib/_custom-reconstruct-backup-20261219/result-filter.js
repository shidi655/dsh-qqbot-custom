/**
 * 结果清洗 —— 安静模式/完成通知用：剥掉思考块，只保留给人看的内容。
 * 支持数组 content blocks 与纯字符串两种形态。
 */
function stripThinking(text) {
  let s = String(text ?? '');
  // XML / HTML 风格的思考块（成对）
  s = s.replace(/<(think|thinking|thought|reasoning|analysis)>[\s\S]*?<\/\1>/gi, '');
  // 代码围栏形式的思考块（成对）
  s = s.replace(/```(?:think|thinking|thought|reasoning|analysis)\b[^\n]*\n[\s\S]*?```/gi, '');
  // 行首的思考前缀行（模型偶尔把推理不加标签直接吐出来）
  s = s.split('\n').filter((l) => !/^\s*(Thinking|Reasoning|Thought|Analysis)\s*:/i.test(l)).join('\n');
  return s.replace(/\n{3,}/g, '\n\n').trim();
}
export function finalReplyText(content) {
  if (typeof content === 'string') return stripThinking(content);
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (!block) continue;
    if (typeof block === 'string') { parts.push(block); continue; }
    if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text);
  }
  return stripThinking(parts.join('\n'));
}
export function cleanResult(text) {
  return stripThinking(text);
}
