import React from 'react';
import { Modal, View, Pressable, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './ui/AppText';
import { Divider } from './ui/Divider';
import { colors, radius, shadow, spacing } from '../constants/tokens';

interface Props {
  visible: boolean;
  onPaste: () => void;
  onType: () => void;
  onImportFile: () => void;
  onClose: () => void;
}

/** The ways to add a recipe. */
export function AddRecipeSheet({ visible, onPaste, onType, onImportFile, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const options = [
    { label: 'Paste a link or text', hint: 'A website, or a caption you copied', icon: 'clipboard-outline', onPress: onPaste },
    { label: 'Type it in', hint: 'Start with a blank recipe', icon: 'create-outline', onPress: onType },
    { label: 'Import a file', hint: 'A recipes file saved on this phone', icon: 'document-outline', onPress: onImportFile },
  ] as const;

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing[4] }]}>
          <AppText weight="bold" size="xl" style={styles.title}>Add a recipe</AppText>
          {options.map((o, i) => (
            <View key={o.label}>
              {i > 0 && <Divider />}
              <TouchableOpacity
                style={styles.option}
                onPress={o.onPress}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={o.label}
                accessibilityHint={o.hint}
              >
                <Ionicons name={o.icon} size={24} color={colors.green} />
                <View style={styles.optionText}>
                  <AppText weight="bold" size="lg">{o.label}</AppText>
                  <AppText color="textSecondary">{o.hint}</AppText>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: {
    backgroundColor: colors.cream, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing[5], paddingTop: spacing[5], ...shadow.sheet,
  },
  title: { marginBottom: spacing[2] },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing[4], paddingVertical: spacing[3], minHeight: 44 },
  optionText: { flex: 1 },
});
