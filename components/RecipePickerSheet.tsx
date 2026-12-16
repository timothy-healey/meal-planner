import React, { useEffect, useMemo, useState } from 'react';
import { Modal, View, Pressable, ScrollView, TouchableOpacity, TextInput, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './ui/AppText';
import { RecipeThumb } from './RecipeThumb';
import { CategoryHeader } from './ui/CategoryHeader';
import { searchRecipes } from '../lib/recipes/search';
import { completenessLabel } from '../lib/recipes/completeness';
import type { RecipeCompleteness } from '../types/db';
import type { Ingredient } from '../meal_plan.types';
import type { SharedItems } from '../lib/plan/overlap';
import { colors, font, radius, spacing } from '../constants/tokens';

export interface PickableRecipe {
  id: string;
  title: string;
  meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  servings: number;
  ingredients: Ingredient[];
  completeness: RecipeCompleteness | null;
  image_file: string | null;
}

interface Props {
  visible: boolean;
  recipes: PickableRecipe[];
  alreadyInPlan: string[];
  /** Items each recipe shares with the plan, by recipe id. Empty when the plan is. */
  shared: Record<string, SharedItems>;
  onAdd: (picks: { recipeId: string; targetServes: number }[]) => void;
  onClose: () => void;
}

const MEAL_ORDER = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
const SHARED_SECTION_MAX = 5;
const SHARED_SECTION_MIN = 2;
const SHARED_NAMES_SHOWN = 3;

export function RecipePickerSheet({
  visible, recipes, alreadyInPlan, shared, onAdd, onClose,
}: Props) {
  const [query, setQuery] = useState('');
  // Recipe ids in tap order; held here so it survives searching and clearing.
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    if (visible) {
      setSelected([]);
      setQuery('');
    }
  }, [visible]);

  const searching = query.trim().length > 0;
  const results = useMemo(() => searchRecipes(recipes, query), [recipes, query]);
  const grouped = MEAL_ORDER
    .map((meal) => ({ meal, items: results.filter((r) => r.meal_type === meal) }))
    .filter((g) => g.items.length > 0);

  const sharesSection = useMemo(
    () => recipes
      .filter((r) => !alreadyInPlan.includes(r.id) && (shared[r.id]?.count ?? 0) >= SHARED_SECTION_MIN)
      .sort((a, b) => shared[b.id].count - shared[a.id].count || a.title.localeCompare(b.title))
      .slice(0, SHARED_SECTION_MAX),
    [recipes, alreadyInPlan, shared],
  );

  const toggle = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const count = selected.length;
  const footerLabel = count === 0 ? 'Add recipes' : `Add ${count} recipe${count === 1 ? '' : 's'}`;

  const submit = () => {
    if (count === 0) return;
    const byId = new Map(recipes.map((r) => [r.id, r]));
    onAdd(
      selected.flatMap((id) => {
        const r = byId.get(id);
        return r ? [{ recipeId: id, targetServes: r.servings }] : [];
      }),
    );
  };

  const renderRow = (r: PickableRecipe, keyPrefix = '') => {
    const inPlan = alreadyInPlan.includes(r.id);
    const isSelected = selected.includes(r.id);
    const caveat = completenessLabel(r.completeness);
    const sh = shared[r.id];
    let serves = caveat ? `Serves ${r.servings} · ${caveat}` : `Serves ${r.servings}`;
    if (sh && sh.count >= 1) {
      const names = sh.count >= SHARED_SECTION_MIN && sh.names.length > 0
        ? ` · ${sh.names.slice(0, SHARED_NAMES_SHOWN).join(', ')}` : '';
      serves += ` · Shares ${sh.count}${names}`;
    }
    return (
      <TouchableOpacity
        key={keyPrefix + r.id}
        style={[styles.row, inPlan && styles.rowInPlan]}
        disabled={inPlan}
        onPress={() => toggle(r.id)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityState={{ selected: isSelected, disabled: inPlan }}
        accessibilityLabel={
          inPlan ? `${r.title}, already in plan` : `${r.title}, ${serves.toLowerCase()}`
        }
      >
        <RecipeThumb imageFile={r.image_file} size={40} />
        <View style={styles.rowText}>
          <AppText weight="semibold" size="md" color="textPrimary">{r.title}</AppText>
          {inPlan ? (
            <AppText weight="regular" size="sm" color="textTertiary">In plan</AppText>
          ) : (
            <AppText weight="regular" size="sm" color="textTertiary">{serves}</AppText>
          )}
        </View>
        {inPlan ? (
          <Ionicons name="checkmark" size={18} color={colors.green} />
        ) : (
          <Ionicons
            name={isSelected ? 'checkbox' : 'square-outline'}
            size={22}
            color={isSelected ? colors.green : colors.checkboxBorder}
          />
        )}
      </TouchableOpacity>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        {/* Percentage height, never absolute — an absolute-height child of a
            keyboard-padded container spills off the top of the screen. */}
        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <AppText weight="extrabold" size="xl" color="textPrimary">Add a recipe</AppText>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {recipes.length === 0 ? (
            <AppText weight="regular" size="md" color="textTertiary">
              No recipes yet — import a plan first.
            </AppText>
          ) : (
            <>
              <View style={styles.searchWrap}>
                <Ionicons name="search" size={16} color={colors.textTertiary} style={{ marginRight: 6 }} />
                <TextInput
                  style={styles.searchInput}
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search recipes or ingredients"
                  placeholderTextColor={colors.textTertiary}
                  accessibilityLabel="Search recipes or ingredients"
                />
                {query.length > 0 && (
                  <TouchableOpacity onPress={() => setQuery('')} accessibilityLabel="Clear search">
                    <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
                  </TouchableOpacity>
                )}
              </View>

              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                {results.length === 0 ? (
                  <AppText weight="regular" size="md" color="textTertiary">
                    {`No recipes match "${query.trim()}"`}
                  </AppText>
                ) : searching ? (
                  results.map((r) => renderRow(r))
                ) : (
                  <>
                    {sharesSection.length > 0 && (
                      <View>
                        <CategoryHeader label="Shares items with your plan" isOneoff={false} />
                        {sharesSection.map((r) => renderRow(r, 'shared-'))}
                      </View>
                    )}
                    {grouped.map(({ meal, items }) => (
                      <View key={meal}>
                        <CategoryHeader label={meal} isOneoff={false} />
                        {items.map((r) => renderRow(r))}
                      </View>
                    ))}
                  </>
                )}
                <View style={{ height: spacing[4] }} />
              </ScrollView>

              <TouchableOpacity
                style={[styles.footerBtn, count === 0 && styles.footerBtnDisabled]}
                disabled={count === 0}
                onPress={submit}
                accessibilityRole="button"
                accessibilityLabel={footerLabel}
                accessibilityState={{ disabled: count === 0 }}
              >
                <AppText weight="bold" size="md" color="onGreen">{footerLabel}</AppText>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: {
    height: '80%',
    backgroundColor: colors.cream,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing[5],
    paddingBottom: spacing[6],
  },
  handle: {
    width: 36, height: 4, borderRadius: 2, backgroundColor: colors.divider,
    alignSelf: 'center', marginTop: spacing[2], marginBottom: spacing[1],
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: spacing[2],
  },
  closeBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  row: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    minHeight: 44, paddingVertical: spacing[2],
  },
  rowText: { flex: 1, paddingHorizontal: spacing[3] },
  rowInPlan: { opacity: 0.45 },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.card, borderRadius: radius.full,
    paddingHorizontal: spacing[3], minHeight: 40,
    marginBottom: spacing[3],
  },
  searchInput: {
    flex: 1, fontFamily: font.family.semibold, fontSize: font.size.md,
    color: colors.textPrimary, padding: 0,
  },
  footerBtn: {
    minHeight: 48, borderRadius: radius.full, backgroundColor: colors.green,
    alignItems: 'center', justifyContent: 'center', marginTop: spacing[2],
  },
  footerBtnDisabled: { opacity: 0.4 },
});
