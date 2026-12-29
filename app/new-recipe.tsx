import React, { useCallback, useEffect, useState } from 'react';
import { Alert, BackHandler, Modal, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { CheckRecipe } from '../components/CheckRecipe';
import { PasteRecipe } from '../components/PasteRecipe';
import { AppText } from '../components/ui/AppText';
import { GreenHeader } from '../components/ui/GreenHeader';
import { HeaderAction } from '../components/ui/HeaderAction';
import { Row } from '../components/ui/Row';
import { colors, spacing } from '../constants/tokens';
import { useSaveRecipe } from '../hooks/useSaveRecipe';
import { toForm, type DraftForm } from '../lib/import/draft/form';
import { ReadError, readSource } from '../lib/import/draft/readSource';
import { emptyDraft } from '../lib/import/draft/recipeText';

/** Add a recipe: paste a link or its text, check what was read, save. `?mode=type` starts from a blank one. */
const BLANK = JSON.stringify(toForm(emptyDraft()));

export default function NewRecipeScreen() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const typing = mode === 'type';
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<DraftForm | null>(() => (typing ? toForm(emptyDraft()) : null));
  const [showOriginal, setShowOriginal] = useState(false);
  const { save, saving } = useSaveRecipe();

  async function read() {
    setReading(true);
    setError(null);
    try {
      setForm(toForm(await readSource(text)));
    } catch (e) {
      if (!(e instanceof ReadError)) console.warn('Reading a recipe failed', e);
      setError(e instanceof ReadError ? e.message : "Couldn't read that recipe.");
    } finally {
      setReading(false);
    }
  }

  // Checking takes effort, so leaving it asks first. A pasted recipe goes back to its text.
  const checking = form !== null;
  const untouched = typing && JSON.stringify(form) === BLANK;
  const back = useCallback(() => {
    if (!checking || untouched) { router.back(); return; }
    Alert.alert('Discard this recipe?', 'Your changes to it will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => (typing ? router.back() : setForm(null)) },
    ]);
  }, [checking, typing, untouched]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; });
    return () => sub.remove();
  }, [back]);

  async function handleSave() {
    if (!form) return;
    try {
      router.replace(`/recipe/${await save(form)}`);
    } catch (e) {
      console.warn('Saving a new recipe failed', e);
      Alert.alert("Couldn't save that recipe.", 'Please try again.');
    }
  }

  // A page read from its link has nothing pasted worth showing: open the page itself.
  const isLinkOnly = !!form?.source_url && !text.trim().includes('\n');

  return (
    <View style={styles.container}>
      <GreenHeader>
        <Row gap={2} align="center">
          <TouchableOpacity onPress={back} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color={colors.onGreen} />
          </TouchableOpacity>
          <AppText weight="extrabold" size="2xl" color="onGreen">
            {typing ? 'New recipe' : checking ? 'Check the recipe' : 'Paste a link or text'}
          </AppText>
        </Row>
      </GreenHeader>

      {form ? (
        <CheckRecipe
          form={form}
          onChange={setForm}
          onSave={handleSave}
          saving={saving}
          onSeeOriginal={typing ? undefined : () => {
            if (isLinkOnly && form.source_url) WebBrowser.openBrowserAsync(form.source_url);
            else setShowOriginal(true);
          }}
        />
      ) : (
        <PasteRecipe text={text} onChangeText={setText} onRead={read} reading={reading} error={error} />
      )}

      <Modal visible={showOriginal} animationType="slide" onRequestClose={() => setShowOriginal(false)}>
        <View style={styles.container}>
          <GreenHeader>
            <Row justify="space-between" align="center">
              <AppText weight="extrabold" size="2xl" color="onGreen">Original</AppText>
              <HeaderAction label="Close" icon="close" onPress={() => setShowOriginal(false)} />
            </Row>
          </GreenHeader>
          <ScrollView contentContainerStyle={styles.original}>
            <AppText size="lg" selectable>{text}</AppText>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.cream },
  back: { width: 44, height: 44, marginLeft: -spacing[3], alignItems: 'center', justifyContent: 'center' },
  original: { padding: spacing[4], paddingBottom: spacing[10] },
});
