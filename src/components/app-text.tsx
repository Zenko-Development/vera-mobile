import type { ComponentProps } from 'react';
import { StyleSheet, Text as NativeText } from 'react-native';

type AppTextProps = ComponentProps<typeof NativeText>;

/**
 * One text baseline for the managed Android tablet.
 * QuadroOS may expose an enlarged system font and a non-LTR locale direction;
 * capping only the multiplier keeps text readable without letting fixed tablet
 * controls collapse or shift sideways.
 */
export function AppText({ maxFontSizeMultiplier = 1, style, ...props }: AppTextProps) {
  return (
    <NativeText
      {...props}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[styles.base, style]}
    />
  );
}

const styles = StyleSheet.create({
  base: {
    direction: 'ltr',
    includeFontPadding: false,
    textAlign: 'left',
    writingDirection: 'ltr',
  },
});
