import React from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import * as Clipboard from 'expo-clipboard';
import { AppText } from './ui/AppText';
import { ActionButton } from './ui/ActionButton';
import { Pill } from './ui/Pill';
import { TextField } from './ui/TextField';
import { spacing } from '../constants/tokens';

interface Props {
  text: string;
  onChangeText: (text: string) => void;
  onRead: () => void;
  reading: boolean;
  error: string | null;
}

/** One box for a link or a recipe's text. */
export function PasteRecipe({ text, onChangeText, onRead, reading, error }: Props) {
  async function paste() {
    const copied = await Clipboard.getStringAsync();
    if (copied) onChangeText(copied);
  }

  return (
    <KeyboardAwareScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      bottomOffset={spacing[6]}
    >
      <TextField
        label="Recipe link or text"
        value={text}
        onChangeText={onChangeText}
        multiline
        style={styles.box}
        editable={!reading}
      />
      <View style={styles.paste}><Pill label="Paste" icon="clipboard-outline" onPress={paste} disabled={reading} /></View>
      {error ? (
        <AppText weight="semibold" color="terracotta" accessibilityLiveRegion="polite">{error}</AppText>
      ) : (
        <AppText color="textNote">Instagram links hide the caption, so copy the caption text instead.</AppText>
      )}
      <ActionButton
        label={reading ? 'Reading…' : 'Find the recipe'}
        onPress={onRead}
        disabled={reading || !text.trim()}
      />
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing[4], paddingBottom: spacing[10], gap: spacing[4] },
  box: { height: 220 },
  paste: { alignSelf: 'flex-start' },
});
