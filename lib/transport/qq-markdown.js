/**
 * QQ Markdown 归一器 —— QQ 官方 markdown 不支持 GFM 表格。
 * 普通表格降级为 `- 列：值 ｜ 列：值` 列表；把 `---` 统一成 `***`。
 * 模型有时把表格（连同说明文字）塞进 ``` 围栏：块内只要出现表格行，
 * 就去掉围栏、逐行转换表格并保留其余文字，避免 QQ 把整段渲染成代码。
 * 真正的代码块（无 |...| 表格行）原样保留。
 */
const CODE_FENCE = /^\s*```/;
const TABLE_LINE = /^\s*\|.*\|\s*$/;
const SEPARATOR_ONLY = /^[\s|:-]+$/;
const HR_LINE = /^\s*([-*_])\1{2,}\s*$/;

function isSeparatorRow(line) {
  const trimmed = line.trim();
  if (!trimmed || !SEPARATOR_ONLY.test(trimmed)) return false;
  const cells = trimmed.split('|').map((s) => s.trim()).filter((s) => s.length > 0);
  return cells.length > 0 && cells.every((cell) => /^:?-{1,}:?$/.test(cell));
}
function splitRow(line) {
  let body = line.trim();
  if (body.startsWith('|')) body = body.slice(1);
  if (body.endsWith('|')) body = body.slice(0, -1);
  const ESCAPED_PIPE = '\u0000';
  return body.replace(/\\\|/g, ESCAPED_PIPE).split('|')
    .map((cell) => cell.replace(new RegExp(ESCAPED_PIPE, 'g'), '|').trim());
}
function renderRow(cells, header) {
  const parts = [];
  for (let i = 0; i < cells.length; i += 1) {
    const value = cells[i];
    if (!value) continue;
    const key = header !== undefined ? (header[i] ?? '') : '';
    parts.push(key ? `${key}：${value}` : value);
  }
  return parts.length > 0 ? parts.join(' ｜ ') : '';
}
function convertTable(tableLines) {
  if (tableLines.length === 0) return [];
  const rows = tableLines.map(splitRow);
  const separators = tableLines.map(isSeparatorRow);
  const dataRows = rows.filter((_, i) => !separators[i]);
  const hasSeparator = separators.some(Boolean);
  const header = hasSeparator && !separators[0] ? dataRows[0] : undefined;
  const body = header !== undefined ? dataRows.slice(1) : dataRows;
  if (body.length === 0) return tableLines.slice();
  const out = [];
  for (const cells of body) {
    const line = renderRow(cells, header);
    if (line) out.push(`- ${line}`);
  }
  return out.length > 0 ? out : tableLines.slice();
}
function hasTable(bodyLines) {
  return bodyLines.some((l) => TABLE_LINE.test(l));
}
function convertFakeCodeBlock(bodyLines) {
  const out = [];
  let buf = [];
  const flush = () => {
    if (buf.length === 0) return;
    out.push(...convertTable(buf));
    buf = [];
  };
  for (const line of bodyLines) {
    if (TABLE_LINE.test(line)) buf.push(line);
    else { flush(); out.push(line); }
  }
  flush();
  return out;
}
export function toQQMarkdown(text) {
  if (typeof text !== 'string' || text.length === 0) return text ?? '';
  const lines = text.split('\n');
  const out = [];
  let tableBuffer = [];
  let inFence = false;
  const flushTable = () => {
    if (tableBuffer.length === 0) return;
    out.push(...convertTable(tableBuffer));
    tableBuffer = [];
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (CODE_FENCE.test(line)) {
      if (!inFence) {
        let j = i + 1;
        while (j < lines.length && !CODE_FENCE.test(lines[j])) j += 1;
        if (j < lines.length) {
          const body = lines.slice(i + 1, j);
          if (hasTable(body)) {
            flushTable();
            out.push(...convertFakeCodeBlock(body));
            i = j;
            continue;
          }
        }
      }
      flushTable();
      inFence = !inFence;
      out.push(line);
      continue;
    }
    if (inFence) { out.push(line); continue; }
    if (TABLE_LINE.test(line)) { tableBuffer.push(line); continue; }
    flushTable();
    if (HR_LINE.test(line)) {
      const marker = line.trim()[0];
      out.push(marker === '*' ? line : line.trim().replace(/^[-_]+$/, '***'));
      continue;
    }
    out.push(line);
  }
  flushTable();
  return out.join('\n');
}
