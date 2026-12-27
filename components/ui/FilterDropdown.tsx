import React, { useRef, useState } from 'react';
import { Modal, Pressable, TouchableOpacity, View, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { FilterChip } from './FilterChip';
import { colors, radius, shadow, spacing } from '../../constants/tokens';

const MENU_WIDTH = 180;

interface FilterDropdownProps<T extends string> {
  /** Shown on the chip while nothing is chosen. */
  label: string;
  /** The first menu row, which clears the choice. */
  allLabel: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
}

/** A filter chip that opens a short menu under itself, and shows the choice once there is one. */
export function FilterDropdown<T extends string>({
  label, allLabel, options, value, onChange,
}: FilterDropdownProps<T>) {
  const chip = useRef<View>(null);
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  // Null until measured; the menu stays invisible until then rather than jumping into place.
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const chosen = options.find((o) => o.value === value);

  const show = () => {
    setAnchor(null);
    setOpen(true);
    // Page position, not measureInWindow: on Android that leaves out the status bar, which this menu covers.
    chip.current?.measure((_x, _y, _w, h, pageX, pageY) => setAnchor({ x: pageX, y: pageY + h + spacing[1] }));
  };
  const pick = (next: T | null) => {
    setOpen(false);
    onChange(next);
  };

  const rows: { value: T | null; label: string }[] = [{ value: null, label: allLabel }, ...options];

  return (
    <>
      <View ref={chip} collapsable={false}>
        <FilterChip
          label={chosen?.label ?? label}
          accessibilityLabel={`${label}: ${chosen?.label ?? allLabel}`}
          active={chosen !== undefined}
          icon="chevron-down"
          onPress={show}
        />
      </View>
      <Modal
        visible={open}
        transparent
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setOpen(false)}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => setOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Close menu"
        />
        <View
          style={[
            styles.menu,
            anchor
              ? { top: anchor.y, left: Math.min(anchor.x, width - MENU_WIDTH - spacing[4]) }
              : styles.unplaced,
          ]}
        >
          {rows.map((row) => {
            const selected = row.value === value;
            return (
              <TouchableOpacity
                key={row.value ?? 'all'}
                style={styles.row}
                onPress={() => pick(row.value)}
                activeOpacity={0.7}
                accessibilityRole="menuitem"
                accessibilityLabel={row.label}
                accessibilityState={{ selected }}
              >
                <AppText weight={selected ? 'bold' : 'medium'} size="md" color="textPrimary">{row.label}</AppText>
                {selected ? <Ionicons name="checkmark" size={18} color={colors.green} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  menu: {
    position: 'absolute', width: MENU_WIDTH, paddingVertical: spacing[1],
    backgroundColor: colors.card, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.divider, ...shadow.lift,
  },
  unplaced: { opacity: 0 },
  row: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    minHeight: 44, paddingHorizontal: spacing[4],
  },
});
