import React from 'react';
import { TextInput, TouchableOpacity, View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, font, radius, spacing } from '../../constants/tokens';

interface SearchFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  /** Also the accessible name. */
  placeholder: string;
  style?: StyleProp<ViewStyle>;
}

export function SearchField({ value, onChangeText, placeholder, style }: SearchFieldProps) {
  return (
    <View style={[styles.wrap, style]}>
      <Ionicons name="search" size={16} color={colors.textTertiary} style={styles.icon} />
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        accessibilityLabel={placeholder}
        returnKeyType="search"
      />
      {value.length > 0 && (
        <TouchableOpacity
          onPress={() => onChangeText('')}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
        >
          <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.card, borderRadius: radius.full,
    paddingHorizontal: spacing[3], minHeight: 40,
  },
  icon: { marginRight: 6 },
  input: {
    flex: 1, fontFamily: font.family.semibold, fontSize: font.size.md,
    color: colors.textPrimary, padding: 0,
  },
});
