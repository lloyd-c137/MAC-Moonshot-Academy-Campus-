import type { DisplayViewModel } from './model';
import type { DisplayProfile } from './profiles';
import QRCode from 'qrcode/lib/core/qrcode.js';

const esc = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const stateText: Record<DisplayViewModel['state'], string> = {
  before: '课前', in_class: '正在上课', between: '课间', finished: '今日课程结束', no_classes: '今日无课程安排',
  conflict: '课表冲突', out_of_scope: '不在范围', unavailable: '数据不可用', stale: '数据已过期',
};

function wrap(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const part of text.split(/\s+/)) {
    const candidate = line ? `${line} ${part}` : part;
    if (candidate.length <= maxChars) line = candidate;
    else {
      if (line) lines.push(line);
      if (part.length > maxChars) {
        for (let i = 0; i < part.length; i += maxChars) lines.push(part.slice(i, i + maxChars));
        line = '';
      } else line = part;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

export function renderDisplaySvg(view: DisplayViewModel, profile: DisplayProfile): string {
  const { width: w, height: h } = profile;
  const pad = Math.round(w * 0.035);
  const headerBottom = Math.round(h * 0.19);
  const footerTop = h - Math.round(h * 0.075);
  const warning = view.dataState !== 'valid' || view.state === 'conflict';
  const multi = view.rows.length > 8;
  const columnCount = multi ? 2 : 1;
  const colGap = Math.round(w * 0.035);
  const colWidth = (w - pad * 2 - colGap * (columnCount - 1)) / columnCount;
  const rowsPerColumn = Math.ceil(view.rows.length / columnCount);
  const planStateHeight = view.availability ? 20 : 0;
  const contentTop = headerBottom + planStateHeight + (view.currentActivity ? 47 : 0);
  const availableH = footerTop - contentTop - 14;
  const rowH = view.rows.length ? Math.min(multi ? 56 : 48, availableH / rowsPerColumn) : 52;
  const rowFont = multi ? Math.max(13, Math.min(18, rowH * 0.29)) : Math.max(16, Math.min(22, rowH * 0.39));
  const timeFont = Math.max(12, Math.min(16, rowFont * 0.78));
  const children: string[] = [];
  const qrSize = view.bookingUrl ? Math.round(Math.min(76, h * .16)) : 0;
  const qrX = w - pad - qrSize;
  const qrY = Math.round(h * .008);
  children.push(`<rect width="${w}" height="${h}" fill="#fff"/>`);
  children.push(`<text x="${pad}" y="${Math.round(h * .085)}" font-family="Arial,'Noto Sans CJK SC',sans-serif" font-size="${Math.round(h * .074)}" font-weight="700" fill="#000">${esc(view.roomId)}</text>`);
  const dateText = `${view.date} · Asia/Shanghai`;
  children.push(`<text x="${pad}" y="${Math.round(h * .14)}" font-family="Arial,'Noto Sans CJK SC',sans-serif" font-size="${Math.round(h * .032)}" fill="#000">${esc(dateText)}</text>`);
  if (view.bookingUrl) {
    const code = QRCode.create(view.bookingUrl, { errorCorrectionLevel: 'M' });
    const quiet = 4;
    const cell = qrSize / (code.modules.size + quiet * 2);
    const path: string[] = [];
    for (let row = 0; row < code.modules.size; row += 1) {
      for (let col = 0; col < code.modules.size; col += 1) {
        if (code.modules.get(row, col)) path.push(`M${(col + quiet) * cell} ${(row + quiet) * cell}h${cell}v${cell}h-${cell}z`);
      }
    }
    children.push(`<g transform="translate(${qrX} ${qrY})" shape-rendering="crispEdges"><rect width="${qrSize}" height="${qrSize}" fill="#fff"/><path d="${path.join('')}" fill="#000"/></g>`);
    children.push(`<text x="${qrX + qrSize / 2}" y="${qrY + qrSize + 10}" text-anchor="middle" font-family="Arial,'Noto Sans CJK SC',sans-serif" font-size="10" fill="#000">扫码预约</text>`);
  }
  const headerStatus = warning ? `⚠ ${view.message ?? (view.state === 'stale' ? '请核对缓存数据' : '课程数据暂不可用')}` : stateText[view.state];
  children.push(`<text x="${pad}" y="${headerBottom - 7}" font-family="Arial,'Noto Sans CJK SC',sans-serif" font-size="${warning ? 14 : Math.round(h * .031)}" font-weight="700" fill="#000">${esc(headerStatus)}</text>`);
  children.push(`<path d="M${pad} ${headerBottom}H${w - pad}" stroke="#000" stroke-width="2"/>`);

  if (view.availability) {
    const planState = view.availability === 'open' ? '暂无计划占用' : view.availability === 'occupied' ? '有计划占用' : view.availability === 'conflict' ? '计划冲突' : '未知';
    children.push(`<text x="${pad}" y="${headerBottom + 14}" font-family="Arial,'Noto Sans CJK SC',sans-serif" font-size="11" fill="#000">空间计划状态：${planState} · 非现场感知</text>`);
  }

  if (view.currentActivity) {
    const y = headerBottom + planStateHeight + 4;
    const activityFont = 15;
    const roomForTitle = Math.max(8, Math.floor((w - pad * 2 - 114) / (activityFont * 0.95)));
    const activityTitle = view.currentActivity.title.length > roomForTitle
      ? `${view.currentActivity.title.slice(0, roomForTitle - 1)}…` : view.currentActivity.title;
    children.push(`<rect x="${pad}" y="${y}" width="${w - pad * 2}" height="39" fill="#fff" stroke="#000" stroke-width="1.5"/>`);
    children.push(`<text x="${pad + 8}" y="${y + 15}" font-family="Arial,'Noto Sans CJK SC',sans-serif" font-size="11" font-weight="700" fill="#000">计划活动</text>`);
    children.push(`<text x="${pad + 8}" y="${y + 31}" font-family="Arial,sans-serif" font-size="11" fill="#000">${esc(view.currentActivity.start)}–${esc(view.currentActivity.end)}</text>`);
    children.push(`<text x="${pad + 112}" y="${y + 25}" font-family="Arial,'Noto Sans CJK SC',sans-serif" font-size="${activityFont}" font-weight="600" fill="#000">${esc(activityTitle)}</text>`);
  }

  if (!view.rows.length) {
    const label = view.state === 'no_classes' ? '今日无课程安排' : stateText[view.state];
    children.push(`<text x="${w / 2}" y="${(contentTop + footerTop) / 2}" text-anchor="middle" font-family="Arial,'Noto Sans CJK SC',sans-serif" font-size="26" font-weight="600" fill="#000">${esc(label)}</text>`);
  } else {
    view.rows.forEach((row, index) => {
      const col = multi ? Math.floor(index / rowsPerColumn) : 0;
      const rowIndex = multi ? index % rowsPerColumn : index;
      const x = pad + col * (colWidth + colGap);
      const y = contentTop + 8 + rowIndex * rowH;
      const inset = Math.max(3, rowH * .08);
      if (row.emphasis === 'current') children.push(`<rect x="${x}" y="${y}" width="${colWidth}" height="${rowH - 2}" fill="#000"/>`);
      else if (row.emphasis === 'next') children.push(`<rect x="${x}" y="${y}" width="${colWidth}" height="${rowH - 2}" fill="#fff" stroke="#000" stroke-width="2"/>`);
      const color = row.emphasis === 'current' ? '#fff' : '#000';
      const baseline = y + Math.max(timeFont + inset, rowH * .42);
      children.push(`<text x="${x + inset}" y="${baseline}" font-family="Arial,sans-serif" font-size="${timeFont}" font-weight="700" fill="${color}">${esc(row.start)}–${esc(row.end)}</text>`);
      const note = row.noteText ? ` · ${row.noteText}` : '';
      const title = `${row.title}${note}`;
      const textX = x + inset;
      let titleFont = rowFont;
      let maxChars = Math.max(8, Math.floor((colWidth - inset * 2) / (titleFont * .92)));
      let titleLines = wrap(title, maxChars);
      while (titleLines.length * titleFont * 1.02 > rowH * .54 && titleFont > 9) {
        titleFont -= 1;
        maxChars = Math.max(8, Math.floor((colWidth - inset * 2) / (titleFont * .92)));
        titleLines = wrap(title, maxChars);
      }
      titleLines.forEach((line, lineIndex) => children.push(`<text x="${textX}" y="${baseline + titleFont * (lineIndex + 1.02)}" font-family="Arial,'Noto Sans CJK SC',sans-serif" font-size="${titleFont}" font-weight="${row.emphasis === 'current' ? 700 : 500}" fill="${color}">${esc(line)}</text>`));
      children.push(`<path d="M${x} ${y + rowH - 1}H${x + colWidth}" stroke="#000" stroke-opacity=".26"/>`);
    });
  }
  children.push(`<path d="M${pad} ${footerTop}H${w - pad}" stroke="#000" stroke-width="2"/>`);
  const sourceLabel = view.sourceMode === 'demo'
    ? `${view.sourceType === 'seiue' ? 'SEIUE TEST' : 'FIXED DEMO'} · 非实时占用`
    : `${view.sourceType === 'seiue' ? 'SEIUE' : 'FIXED SCHEDULE'} · 非实时占用`;
  const footer = view.dataState === 'valid' ? `${sourceLabel}${view.lastSuccessfulSync ? ` · 同步 ${view.lastSuccessfulSync}` : ''}` : `DATA ${view.dataState.toUpperCase()} · ${view.message ?? '未验证数据不作为实时课表'}`;
  children.push(`<text x="${pad}" y="${h - Math.round(h * .028)}" font-family="Arial,'Noto Sans CJK SC',sans-serif" font-size="${Math.round(h * .025)}" fill="#000">${esc(footer)}</text>`);
  children.push(`<text x="${w - pad}" y="${h - Math.round(h * .028)}" text-anchor="end" font-family="Arial,'Noto Sans CJK SC',sans-serif" font-size="${Math.round(h * .025)}" fill="#000">不代表实际占用</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${children.join('')}</svg>`;
}
