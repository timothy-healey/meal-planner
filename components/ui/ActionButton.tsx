import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { AppText } from './AppText';
import { colors, radius, spacing } from '../../constants/tokens';

interface ActionButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

/** The one orange action at the foot of a screen or sheet. */
export function ActionButton({ label, onPress, disabled }: ActionButtonProps) {
  return (
    <TouchableOpacity
      style={[styles.button, disabled && styles.disabled]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
    >
      <AppText weight="extrabold" size="lg" color="onGreen">{label}</AppText>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing[4],
    borderRadius: radius.full, backgroundColor: colors.orange,
  },
  disabled: { opacity: 0.5 },
});
