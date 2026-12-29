import React from 'react';
import { TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { colors, spacing } from '../../constants/tokens';

interface HeaderActionProps {
  /** Leave out for an icon on its own, with an accessibilityLabel. */
  label?: string;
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
      {icon ? <Ionicons name={icon} size={20} color={colors.onGreen} style={styles.icon} /> : null}
      {label ? <AppText weight="bold" size="md" color="onGreen">{label}</AppText> : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  action: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2], minHeight: 44, minWidth: 44,
    justifyContent: 'flex-end',
    // Text sits low in its line box, more so at larger sizes. This puts the label level with the title.
    paddingTop: 2,
  },
  // Icons sit centred in theirs, so they need the same nudge down to match.
  icon: { transform: [{ translateY: 2 }] },
  disabled: { opacity: 0.5 },
});
