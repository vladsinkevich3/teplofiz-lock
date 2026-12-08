/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Экспорт SVG-чертежей и графиков курсовой работы в PDF, JPEG, PNG, SVG и ZIP-архивы.
 * Все кириллические подписи рендерятся через HTML5 Canvas, чтобы исключить искажение шрифтов в jsPDF.
 */

import { jsPDF } from 'jspdf';
import JSZip from 'jszip';

export interface ExportableDrawingItem {
  id: string;
  figureNumber: string; // например, '2.1'
  title: string; // например, 'Конструктивная схема наружной стены С13'
  section: 'wall' | 'roof' | 'window' | 'basement';
  sectionLabel: string;
  fileStem: string; // например, 'ris_2_1_stena_S13'
  svg: string;
}

interface ParsedSvgSize {
  width: number;
  height: number;
  normalizedSvg: string;
}

function parseSvgDimensions(svgString: string): ParsedSvgSize {
  const trimmed = svgString.trim();
  const vbMatch = trimmed.match(/viewBox\s*=\s*["']\s*([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  let width = 800;
  let height = 500;

  if (vbMatch) {
    const vbW = parseFloat(vbMatch[3]);
    const vbH = parseFloat(vbMatch[4]);
    if (Number.isFinite(vbW) && vbW > 0) width = vbW;
    if (Number.isFinite(vbH) && vbH > 0) height = vbH;
  } else {
    const wMatch = trimmed.match(/<svg[^>]*\bwidth\s*=\s*["']([\d.]+)/i);
    const hMatch = trimmed.match(/<svg[^>]*\bheight\s*=\s*["']([\d.]+)/i);
    if (wMatch) {
      const w = parseFloat(wMatch[1]);
      if (Number.isFinite(w) && w > 0) width = w;
    }
    if (hMatch) {
      const h = parseFloat(hMatch[1]);
      if (Number.isFinite(h) && h > 0) height = h;
    }
  }

  let normalizedSvg = trimmed;
  if (!/xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(normalizedSvg)) {
    normalizedSvg = normalizedSvg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  // Явно задаем числовые width/height, чтобы Image() корректно декодировал SVG во всех браузерах
  normalizedSvg = normalizedSvg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    let cleaned = attrs
      .replace(/\swidth\s*=\s*["'][^"']*["']/gi, '')
      .replace(/\sheight\s*=\s*["'][^"']*["']/gi, '');
    if (!/\bviewBox\s*=/i.test(cleaned)) {
      cleaned += ` viewBox="0 0 ${width} ${height}"`;
    }
    return `<svg${cleaned} width="${width}" height="${height}">`;
  });

  return { width, height, normalizedSvg };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function loadSvgImage(normalizedSvg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([normalizedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось отрисовать SVG-чертёж'));
    };
    img.src = url;
  });
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth || !current) {
      current = test;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface RasterResult {
  dataUrl: string;
  blob: Blob;
  width: number;
  height: number;
}

export async function svgToRaster(
  svgString: string,
  format: 'image/png' | 'image/jpeg',
  options?: {
    scale?: number;
    paddingPx?: number;
    caption?: string;
    headerText?: string;
    quality?: number;
  }
): Promise<RasterResult> {
  const scale = options?.scale ?? 3;
  const paddingPx = options?.paddingPx ?? 24;
  const caption = options?.caption?.trim();
  const headerText = options?.headerText?.trim();
  const quality = options?.quality ?? 0.95;

  const { width, height, normalizedSvg } = parseSvgDimensions(svgString);
  const img = await loadSvgImage(normalizedSvg);

  const drawW = Math.round(width * scale);
  const drawH = Math.round(height * scale);
  const pad = Math.round(paddingPx * scale);

  // Предварительно оцениваем высоту кириллического заголовка и подписи под рисунком
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  const captionFontSize = Math.round(13 * scale);
  const headerFontSize = Math.round(10 * scale);
  const captionLineHeight = Math.round(captionFontSize * 1.35);

  let captionLines: string[] = [];
  if (caption && mCtx) {
    mCtx.font = `${captionFontSize}px "Times New Roman", Georgia, serif`;
    captionLines = wrapCanvasText(mCtx, caption, drawW);
  }

  const headerSpace = headerText ? Math.round(headerFontSize * 2.2) : 0;
  const captionSpace =
    captionLines.length > 0 ? Math.round(14 * scale + captionLines.length * captionLineHeight) : 0;

  const totalW = drawW + pad * 2;
  const totalH = drawH + pad * 2 + headerSpace + captionSpace;

  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Браузер не поддерживает 2D Canvas для экспорта');
  }

  // Белый фон обязателен для JPEG и печати PDF
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, totalW, totalH);

  if (headerText) {
    ctx.fillStyle = '#475569';
    ctx.font = `${headerFontSize}px "Times New Roman", Georgia, serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(headerText, totalW - pad, Math.round(pad * 0.55));
  }

  ctx.drawImage(img, pad, pad + headerSpace, drawW, drawH);

  if (captionLines.length > 0) {
    ctx.fillStyle = '#0f172a';
    ctx.font = `${captionFontSize}px "Times New Roman", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const startY = pad + headerSpace + drawH + Math.round(12 * scale);
    captionLines.forEach((line, idx) => {
      ctx.fillText(line, totalW / 2, startY + idx * captionLineHeight);
    });
  }

  const dataUrl = canvas.toDataURL(format, quality);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Не удалось сформировать файл изображения'))),
      format,
      quality
    );
  });

  return { dataUrl, blob, width: totalW, height: totalH };
}

export function downloadDrawingSvg(item: ExportableDrawingItem): void {
  const { normalizedSvg } = parseSvgDimensions(item.svg);
  const blob = new Blob([normalizedSvg], { type: 'image/svg+xml;charset=utf-8' });
  triggerBlobDownload(blob, `${item.fileStem}.svg`);
}

export async function downloadDrawingRaster(
  item: ExportableDrawingItem,
  format: 'png' | 'jpeg',
  includeCaption = true,
  scale = 3
): Promise<void> {
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : 'jpg';
  const caption = includeCaption ? `Рисунок ${item.figureNumber} – ${item.title}` : undefined;
  const { blob } = await svgToRaster(item.svg, mime, {
    scale,
    paddingPx: 20,
    caption,
    quality: 0.96,
  });
  triggerBlobDownload(blob, `${item.fileStem}.${ext}`);
}

export async function downloadDrawingPdf(
  item: ExportableDrawingItem,
  headerLabel?: string
): Promise<void> {
  const caption = `Рисунок ${item.figureNumber} – ${item.title}`;
  const { dataUrl, width, height } = await svgToRaster(item.svg, 'image/jpeg', {
    scale: 3,
    paddingPx: 22,
    caption,
    headerText: headerLabel,
    quality: 0.96,
  });

  const orientation = width >= height ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;
  const maxW = pageW - margin * 2;
  const maxH = pageH - margin * 2;

  const aspect = width / height;
  let imgW = maxW;
  let imgH = imgW / aspect;
  if (imgH > maxH) {
    imgH = maxH;
    imgW = imgH * aspect;
  }

  const x = (pageW - imgW) / 2;
  const y = (pageH - imgH) / 2;
  doc.addImage(dataUrl, 'JPEG', x, y, imgW, imgH, undefined, 'FAST');
  doc.save(`${item.fileStem}.pdf`);
}

export async function downloadAllDrawingsPdf(
  items: ExportableDrawingItem[],
  headerLabel: string,
  filename = 'chertezhi_i_grafiki.pdf'
): Promise<void> {
  if (items.length === 0) return;

  let doc: jsPDF | null = null;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const caption = `Рисунок ${item.figureNumber} – ${item.title}`;
    const { dataUrl, width, height } = await svgToRaster(item.svg, 'image/jpeg', {
      scale: 2.5,
      paddingPx: 22,
      caption,
      headerText: `${headerLabel}  |  Лист ${i + 1} из ${items.length}`,
      quality: 0.94,
    });

    const orientation = width >= height ? 'landscape' : 'portrait';
    if (!doc) {
      doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
    } else {
      doc.addPage('a4', orientation);
    }

    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 10;
    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;

    const aspect = width / height;
    let imgW = maxW;
    let imgH = imgW / aspect;
    if (imgH > maxH) {
      imgH = maxH;
      imgW = imgH * aspect;
    }

    const x = (pageW - imgW) / 2;
    const y = (pageH - imgH) / 2;
    doc.addImage(dataUrl, 'JPEG', x, y, imgW, imgH, undefined, 'FAST');
  }

  if (doc) {
    doc.save(filename);
  }
}

export async function downloadAllDrawingsZip(
  items: ExportableDrawingItem[],
  format: 'svg' | 'png' | 'jpeg',
  filename: string
): Promise<void> {
  if (items.length === 0) return;
  const zip = new JSZip();

  for (const item of items) {
    if (format === 'svg') {
      const { normalizedSvg } = parseSvgDimensions(item.svg);
      zip.file(`${item.fileStem}.svg`, normalizedSvg);
    } else {
      const mime = format === 'png' ? 'image/png' : 'image/jpeg';
      const ext = format === 'png' ? 'png' : 'jpg';
      const caption = `Рисунок ${item.figureNumber} – ${item.title}`;
      const { blob } = await svgToRaster(item.svg, mime, {
        scale: 3,
        paddingPx: 20,
        caption,
        quality: 0.95,
      });
      zip.file(`${item.fileStem}.${ext}`, blob);
    }
  }

  const archiveBlob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(archiveBlob, filename);
}
