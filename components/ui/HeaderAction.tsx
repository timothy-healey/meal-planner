import React from 'react';
import { TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { colors, spacing } from '../../constants/tokens';

interface HeaderActionProps {
  label: string;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  accessibilityLabel?: string;
  disabled?: boolean;
}

/**
 * A text action on the green header, level with the screen title. It has no background, so it has
 * no side padding either: the label ends exactly on the screen's right margin.
 */
export function HeaderAction({ label, onPress, icon, accessibilityLabel, disabled }: HeaderActionProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={[styles.action, disabled && styles.disabled]}
      hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
    >
      {icon ? <Ionicons name={icon} size={16} color={colors.onGreen} /> : null}
      <AppText weight="bold" size="sm" color="onGreen">{label}</AppText>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  action: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[1], minHeight: 44,
    // The title's larger type sits a touch low in its line box; this puts the label level with it.
    paddingTop: spacing[1],
  },
  disabled: { opacity: 0.5 },
});
