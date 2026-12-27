import stringWidth from 'string-width';

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Terminal columns `text` occupies. Wide characters count as 2. */
export function displayWidth(text: string): number {
  return stringWidth(text);
}

function take(text: string, budget: number): string {
  let out = '';
  let used = 0;
  for (const { segment } of graphemes.segment(text)) {
    const width = displayWidth(segment);
    if (used + width > budget) break;
    out += segment;
    used += width;
  }
  return out;
}

/** Keep a row on one terminal line. The tail is replaced by an ellipsis. */
export function clipLine(text: string, budget: number): string {
  if (budget <= 0) return '';
  if (displayWidth(text) <= budget) return text;
  if (budget === 1) return '…';
  return take(text, budget - 1) + '…';
}

/** Fit `text` into exactly `width` columns, slicing or padding on the right. */
export function fitColumns(text: string, width: number): string {
  if (width <= 0) return '';
  const fitted = displayWidth(text) <= width ? text : take(text, width);
  return fitted + ' '.repeat(Math.max(0, width - displayWidth(fitted)));
}
