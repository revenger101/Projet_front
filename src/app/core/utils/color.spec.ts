import { CATEGORY_COLORS } from '../../features/categories/category-options';
import { hexToRgb, whiteContrast } from './color';

describe('hexToRgb', () => {
  it('reads a 6-digit hex color', () => {
    expect(hexToRgb('#3e8e5e')).toEqual([62, 142, 94]);
    expect(hexToRgb('#FFFFFF')).toEqual([255, 255, 255]);
  });

  it('refuses anything else', () => {
    expect(hexToRgb('#fff')).toBeNull();
    expect(hexToRgb('red')).toBeNull();
  });
});

describe('whiteContrast', () => {
  it('gives the WCAG ratio of white on the color', () => {
    expect(whiteContrast('#000000')).toBeCloseTo(21, 5);
    expect(whiteContrast('#ffffff')).toBeCloseTo(1, 5);
    // #767676 is the classic "just 4.5:1 on white" grey.
    expect(whiteContrast('#767676')).toBeCloseTo(4.54, 1);
  });

  it('keeps every preset color readable under a white icon (>= 3:1)', () => {
    for (const { value, name } of CATEGORY_COLORS) {
      expect(whiteContrast(value), name).toBeGreaterThanOrEqual(3);
    }
  });
});
