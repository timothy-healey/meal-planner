import React from 'react';
import { StyleProp, StyleSheet, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { AppText } from './AppText';
import { colors, font, radius, spacing } from '../../constants/tokens';

interface TextFieldProps extends TextInputProps {
  label: string;
  containerStyle?: StyleProp<ViewStyle>;
}

/** A labelled text box. */
export function TextField({ label, containerStyle, style, multiline, ...props }: TextFieldProps) {
  return (
    <View style={containerStyle}>
      <AppText weight="semibold" size="sm" color="textSecondary" style={styles.label}>{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.textTertiary}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        style={[styles.input, multiline && styles.multiline, style]}
        {...props}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  label: { marginBottom: spacing[1] },
  input: {
    minHeight: 44, paddingHorizontal: spacing[3], paddingVertical: spacing[2],
    borderWidth: 1, borderColor: colors.divider, borderRadius: radius.md, backgroundColor: colors.card,
    fontFamily: font.family.semibold, fontSize: font.size.lg, color: colors.textPrimary,
  },
  multiline: { minHeight: 96, paddingVertical: spacing[3], fontFamily: font.family.regular },
});
