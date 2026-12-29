import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from './ui/AppText';
import { ActionButton } from './ui/ActionButton';
import { TextField } from './ui/TextField';
import { colors, radius, shadow, spacing } from '../constants/tokens';

interface Props {
  title: string;
  /** Shown above the fields, such as why this line needs checking. */
  hint?: string;
  /** The amount, for an ingredient. Left out for a step. */
  amount?: string;
  text: string;
  textLabel: string;
  onSave: (text: string, amount: string) => void;
  onRemove?: () => void;
  onClose: () => void;
}

/** Edits one ingredient or step. Mount it only while open, so each opening starts from its props. */
export function EditLineSheet({ title, hint, amount, text, textLabel, onSave, onRemove, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(text);
  const [quantity, setQuantity] = useState(amount ?? '');
  const isStep = amount === undefined;

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.overlay} behavior="padding">
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing[4] }]}>
          <AppText weight="bold" size="xl">{title}</AppText>
          {hint ? <AppText color="textNote">{hint}</AppText> : null}
          <TextField label={textLabel} value={name} onChangeText={setName} multiline={isStep} autoFocus={!text} />
          {!isStep && (
            <TextField label="Amount" value={quantity} onChangeText={setQuantity} placeholder="200 g, 2 tbsp, to taste" />
          )}
          <ActionButton label="Done" onPress={() => onSave(name.trim(), quantity.trim())} disabled={!name.trim()} />
          {onRemove && (
            <TouchableOpacity style={styles.remove} onPress={onRemove} accessibilityRole="button">
              <AppText weight="bold" color="terracotta">Remove</AppText>
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: {
    backgroundColor: colors.cream, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
    padding: spacing[5], gap: spacing[3], ...shadow.sheet,
  },
  remove: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
