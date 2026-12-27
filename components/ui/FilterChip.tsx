import React from 'react';
import { TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { colors, radius, spacing } from '../../constants/tokens';

interface FilterChipProps {
  label: string;
  active: boolean;
  onPress: () => void;
  /** Shown after the label. */
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  accessibilityLabel?: string;
}

/** A filter that is on or off. Green when on: terracotta labels things, it never fills a button. */
export function FilterChip({ label, active, onPress, icon, accessibilityLabel }: FilterChipProps) {
  return (
    <TouchableOpacity
      style={[styles.chip, active && styles.active]}
      onPress={onPress}
      activeOpacity={0.85}
      hitSlop={{ top: 4, bottom: 4 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: active }}
    >
      <AppText weight="bold" size="sm" color={active ? 'onGreen' : 'textPrimary'}>{label}</AppText>
      {icon ? <Ionicons name={icon} size={14} color={active ? colors.onGreen : colors.textPrimary} /> : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[1],
    minHeight: 36, paddingHorizontal: spacing[3],
    borderRadius: radius.full, backgroundColor: colors.card,
    borderWidth: 1, borderColor: colors.divider,
  },
  active: { backgroundColor: colors.green, borderColor: colors.green },
});
