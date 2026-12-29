import React, { useState } from 'react';
import { Keyboard, StyleSheet, TouchableOpacity, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EditLineSheet } from './EditLineSheet';
import { AppText } from './ui/AppText';
import { ActionButton } from './ui/ActionButton';
import { Card } from './ui/Card';
import { CategoryHeader } from './ui/CategoryHeader';
import { Divider } from './ui/Divider';
import { FilterChip } from './ui/FilterChip';
import { Pill } from './ui/Pill';
import { TextField } from './ui/TextField';
import { colors, spacing } from '../constants/tokens';
import { formatAmount } from '../lib/amount';
import { missingToSave, sortLine, thingsToCheck, type DraftForm } from '../lib/import/draft/form';
import { estimateNutrition } from '../lib/nutrition/estimate';
import { estimateNote } from '../lib/nutrition/note';
import { parseAmount } from '../lib/import/draft/ingredientLine';

const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack']] as const;

interface Props {
  form: DraftForm;
  onChange: (form: DraftForm) => void;
  onSave: () => void;
  saving: boolean;
  /** Shows what the recipe was read from. Omitted for one typed in by hand. */
  onSeeOriginal?: () => void;
}

/** `index` is null while adding a new line. */
type Editing = { kind: 'ingredient' | 'step'; index: number | null } | null;

/** A read recipe laid out to check, fix and save. */
export function CheckRecipe({ form, onChange, onSave, saving, onSeeOriginal }: Props) {
  const insets = useSafeAreaInsets();
  const [editing, setEditing] = useState<Editing>(null);
  const set = (change: Partial<DraftForm>) => onChange({ ...form, ...change });
  const left = thingsToCheck(form);
  const missing = missingToSave(form);
  const estimate = Number(form.calories) > 0 ? null : estimateNutrition(form.ingredients, Number(form.servings));
  const note = estimate && estimateNote(estimate);

  const numberField = (label: string, key: 'servings' | 'prep' | 'cook' | 'calories' | 'protein') => (
    <TextField
      label={label}
      value={form[key]}
      onChangeText={(v) => set({ [key]: v.replace(/\D/g, '') })}
      keyboardType="number-pad"
      containerStyle={styles.flex}
    />
  );

  function edit(line: Editing) {
    // Android hands focus back when the sheet closes, which would bring the keyboard back over the list.
    Keyboard.dismiss();
    setEditing(line);
  }

  function acceptIngredient(index: number) {
    set({ ingredients: form.ingredients.map((ing, i) => (i === index ? { ...ing, check: undefined } : ing)) });
  }

  function saveLine(text: string, amountText: string) {
    if (!editing) return;
    const { kind, index } = editing;
    if (kind === 'step') {
      set({ method_steps: index === null
        ? [...form.method_steps, text]
        : form.method_steps.map((s, i) => (i === index ? text : s)) });
    } else {
      const old = index === null ? undefined : form.ingredients[index];
      // An untouched amount keeps its exact value: its text may be rounded.
      const amount = old && formatAmount(old.amount) === amountText ? old.amount : parseAmount(amountText);
      const next = { item: text, amount, source: old?.source ?? text };
      set({ ingredients: index === null
        ? [...form.ingredients, next]
        : form.ingredients.map((ing, i) => (i === index ? next : ing)) });
    }
    setEditing(null);
  }

  function removeLine() {
    if (!editing) return;
    const keep = (_: unknown, i: number) => i !== editing.index;
    set(editing.kind === 'step'
      ? { method_steps: form.method_steps.filter(keep) }
      : { ingredients: form.ingredients.filter(keep) });
    setEditing(null);
  }

  const edited = editing?.kind === 'ingredient' && editing.index !== null ? form.ingredients[editing.index] : undefined;

  return (
    <View style={styles.flex}>
      <KeyboardAwareScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        bottomOffset={spacing[6]}
      >
        {onSeeOriginal && (
          <View style={styles.status}>
            <AppText weight="bold" size="lg">
              {left === 0 ? 'Nothing left to check' : `${left} thing${left === 1 ? '' : 's'} to check`}
            </AppText>
            <TouchableOpacity style={styles.link} onPress={onSeeOriginal} accessibilityRole="button">
              <AppText weight="bold" style={styles.underline}>See original</AppText>
            </TouchableOpacity>
          </View>
        )}

        <TextField label="Name" value={form.title} onChangeText={(title) => set({ title })} />
        <View style={styles.chips}>
          {MEALS.map(([value, label]) => (
            <FilterChip key={value} label={label} active={form.meal_type === value} onPress={() => set({ meal_type: value })} />
          ))}
        </View>
        <View style={styles.fields}>
          {numberField('Serves', 'servings')}
          {numberField('Prep (min)', 'prep')}
          {numberField('Cook (min)', 'cook')}
        </View>
        <View style={styles.fields}>
          {numberField('Calories per serve', 'calories')}
          {numberField('Protein per serve (g)', 'protein')}
        </View>
        {note && (
          <View>
            {estimate?.perServe && (
              <AppText weight="semibold" size="sm" color="textPrimary">
                {`About ${estimate.perServe.cal} cal and ${form.protein || estimate.perServe.protein_g}g protein per serve`}
              </AppText>
            )}
            <AppText weight="regular" size="sm" color="textSecondary">{note}</AppText>
          </View>
        )}

        {form.unsorted.length > 0 && (
          <View style={styles.cards}>
            <CategoryHeader label="What are these?" />
            {form.unsorted.map((line, i) => (
              <Card key={`${i}-${line}`} style={styles.card}>
                <AppText weight="medium" size="lg">{line}</AppText>
                <View style={styles.choices}>
                  {([['Ingredient', 'ingredient'], ['Step', 'step'], ['Ignore', 'ignore']] as const).map(([label, to]) => (
                    <Pill
                      key={to}
                      label={label}
                      accessibilityLabel={`${label}: ${line}`}
                      onPress={() => onChange(sortLine(form, i, to))}
                      style={styles.flex}
                    />
                  ))}
                </View>
              </Card>
            ))}
          </View>
        )}

        <View>
          <CategoryHeader label="Ingredients" />
          {form.ingredients.map((ing, i) => (
            <View key={`${i}-${ing.source}`}>
              <TouchableOpacity
                style={styles.row}
                onPress={() => edit({ kind: 'ingredient', index: i })}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${ing.item}, ${formatAmount(ing.amount) || 'no amount'}`}
              >
                <AppText weight="semibold" style={styles.flex}>{ing.item}</AppText>
                <AppText weight="bold" color="terracotta">{formatAmount(ing.amount)}</AppText>
              </TouchableOpacity>
              {ing.check ? (
                <View style={styles.check}>
                  <AppText color="textNote" style={styles.flex}>{ing.check}</AppText>
                  <Pill label="Looks right" accessibilityLabel={`${ing.item} looks right`} onPress={() => acceptIngredient(i)} />
                </View>
              ) : null}
              <Divider />
            </View>
          ))}
          <TouchableOpacity style={styles.add} onPress={() => edit({ kind: 'ingredient', index: null })} accessibilityRole="button">
            <AppText weight="bold">+ Add ingredient</AppText>
          </TouchableOpacity>
        </View>

        <View>
          <CategoryHeader label="Method" />
          {form.method_steps.length === 0 && (
            <AppText color="textNote">No method yet. You can save without one.</AppText>
          )}
          {form.method_steps.map((step, i) => (
            <View key={`${i}-${step}`}>
              <TouchableOpacity
                style={styles.row}
                onPress={() => edit({ kind: 'step', index: i })}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Edit step ${i + 1}: ${step}`}
              >
                <AppText weight="bold" color="terracotta" style={styles.stepNumber}>{String(i + 1)}</AppText>
                <AppText style={styles.flex}>{step}</AppText>
              </TouchableOpacity>
              <Divider />
            </View>
          ))}
          <TouchableOpacity style={styles.add} onPress={() => edit({ kind: 'step', index: null })} accessibilityRole="button">
            <AppText weight="bold">+ Add step</AppText>
          </TouchableOpacity>
        </View>

        <TextField label="Notes" value={form.notes} onChangeText={(notes) => set({ notes })} multiline />
      </KeyboardAwareScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing[3] }]}>
        {missing ? <AppText weight="semibold" color="terracotta" style={styles.missing}>{`${missing} to save this recipe.`}</AppText> : null}
        <ActionButton label={saving ? 'Saving…' : 'Save recipe'} onPress={onSave} disabled={saving || missing !== null} />
      </View>

      {editing && (
        <EditLineSheet
          title={`${editing.index === null ? 'Add' : 'Edit'} ${editing.kind}`}
          hint={edited?.check}
          textLabel={editing.kind === 'step' ? 'Step' : 'Ingredient'}
          text={editing.kind === 'step'
            ? (editing.index === null ? '' : form.method_steps[editing.index])
            : edited?.item ?? ''}
          amount={editing.kind === 'step' ? undefined : edited ? formatAmount(edited.amount) : ''}
          onSave={saveLine}
          onRemove={editing.index === null ? undefined : removeLine}
          onClose={() => setEditing(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing[4], paddingBottom: spacing[8], gap: spacing[5] },
  status: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  link: { minHeight: 44, justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  fields: { flexDirection: 'row', gap: spacing[2] },
  cards: { gap: spacing[3] },
  card: { padding: spacing[4], gap: spacing[3] },
  choices: { flexDirection: 'row', gap: spacing[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], minHeight: 44, paddingVertical: spacing[3] },
  check: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingBottom: spacing[3] },
  stepNumber: { width: 20, alignSelf: 'flex-start' },
  add: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  footer: {
    paddingHorizontal: spacing[4], paddingTop: spacing[3], gap: spacing[2],
    borderTopWidth: 1, borderTopColor: colors.divider, backgroundColor: colors.cream,
  },
  missing: { textAlign: 'center' },
});
