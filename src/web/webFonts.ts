import { Platform, StyleSheet } from 'react-native';

import { fontFamilies } from '../theme/stitch';

// Many screens set a size and a weight but no font: phones then use their own font, and a computer
// showed Segoe UI next to Sora and Inter. In the browser, every such text gets the brand font.
// Must be imported before the screens: their styles are created at import.
type AnyStyle = Record<string, unknown>;

const brandFamily = ({ fontSize, fontWeight }: AnyStyle): string => {
  const weight = fontWeight === 'bold' ? 700 : Number(fontWeight) || 400;
  if (weight >= 700 && Number(fontSize) >= 17) return fontFamilies.display;
  if (weight >= 600) return fontFamilies.interSemi;
  return weight >= 500 ? fontFamilies.interMedium : fontFamilies.inter;
};

const withBrandFont = (style: AnyStyle): AnyStyle => {
  if (!style || typeof style !== 'object') return style;
  // Inter is loaded as one file per weight: "regular" with a bold weight needs the bold file.
  if (style.fontFamily === fontFamilies.inter && style.fontWeight) return { ...style, fontFamily: brandFamily({ fontWeight: style.fontWeight }) };
  if (style.fontFamily) return style;
  // A lone size only adjusts another style, which already names its font.
  const isText = style.fontWeight || (style.fontSize && style.color);
  return isText ? { ...style, fontFamily: brandFamily(style) } : style;
};

if (Platform.OS === 'web') {
  const create = StyleSheet.create as (styles: AnyStyle) => AnyStyle;
  (StyleSheet as { create: unknown }).create = (styles: Record<string, AnyStyle>) =>
    create(Object.fromEntries(Object.entries(styles).map(([name, style]) => [name, withBrandFont(style)])));
}
