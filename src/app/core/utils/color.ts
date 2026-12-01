/** "#3e8e5e" -> [62, 142, 94]; null when the text is not a 6-digit hex color. */
export function hexToRgb(hex: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const n = parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance([r, g, b]: [number, number, number]): number {
  const linear = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/**
 * Contrast ratio (1 to 21) of the white icon on a category color.
 * WCAG asks 3:1 for an icon; below that the icon is hard to see.
 */
export function whiteContrast(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 21;
  return 1.05 / (relativeLuminance(rgb) + 0.05);
}
