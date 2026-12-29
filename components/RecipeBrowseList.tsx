import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './ui/AppText';
import { NoRecipeMatches, RecipeFilterBar } from './RecipeFilterBar';
import { RecipeThumb } from './RecipeThumb';
import { CategoryHeader } from './ui/CategoryHeader';
import { useRecipeFilters } from '../hooks/useRecipeFilters';
import { completenessLabel } from '../lib/recipes/completeness';
import type { MacrosPerServe } from '../lib/recipes/macrosPerServe';
import type { RecipeCompleteness } from '../types/db';
import type { Ingredient } from '../meal_plan.types';
import type { SharedItems } from '../lib/plan/overlap';
import { colors, spacing } from '../constants/tokens';

export interface BrowsableRecipe {
  id: string;
  title: string;
  meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  servings: number;
  ingredients: Ingredient[];
  completeness: RecipeCompleteness | null;
  image_file: string | null;
  macros: MacrosPerServe;
}

interface Props {
  recipes: BrowsableRecipe[];
  inPlan: ReadonlySet<string>;
  /** Items each recipe shares with the plan, by recipe id. Empty when the plan is. */
  shared: Record<string, SharedItems>;
  onOpen: (recipeId: string) => void;
  onAdd: (recipe: BrowsableRecipe) => void;
  onRemove: (recipeId: string) => void;
}

const MEAL_ORDER = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
const SHARED_SECTION_MAX = 5;
const SHARED_SECTION_MIN = 2;
const SHARED_NAMES_SHOWN = 3;

/** The library, for filling a plan: open a recipe to read it, or add it from its row. */
export function RecipeBrowseList({ recipes, inPlan, shared, onOpen, onAdd, onRemove }: Props) {
  // No "This week" here: the tick on each row already says what's in the plan.
  const filters = useRecipeFilters(recipes);
  const { query, meal, protein, shown, searching } = filters;

  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  }, [query, meal, protein]);

  // Chosen once, when the page opens. Re-ranking after each add would move the list under your thumb.
  const [suggestedIds] = useState(() => recipes
    .filter((r) => !inPlan.has(r.id) && (shared[r.id]?.count ?? 0) >= SHARED_SECTION_MIN)
    .sort((a, b) => shared[b.id].count - shared[a.id].count || a.title.localeCompare(b.title))
    .map((r) => r.id));
  const suggested = useMemo(() => {
    const byId = new Map(shown.map((r) => [r.id, r]));
    return suggestedIds.flatMap((id) => byId.get(id) ?? []).slice(0, SHARED_SECTION_MAX);
  }, [suggestedIds, shown]);

  const grouped = MEAL_ORDER
    .map((type) => ({ type, items: shown.filter((r) => r.meal_type === type) }))
    .filter((g) => g.items.length > 0);

  const renderRow = (r: BrowsableRecipe, keyPrefix = '') => {
    const added = inPlan.has(r.id);
    const sh = shared[r.id];
    const details = [`Serves ${r.servings}`];
    const caveat = completenessLabel(r.completeness);
    if (caveat) details.push(caveat);
    if (!added && sh && sh.count >= 1) {
      details.push(`Shares ${sh.count}`);
      if (sh.count >= SHARED_SECTION_MIN && sh.names.length > 0) {
        details.push(sh.names.slice(0, SHARED_NAMES_SHOWN).join(', '));
      }
    }
    return (
      <View key={keyPrefix + r.id} style={styles.row}>
        <TouchableOpacity
          style={styles.open}
          onPress={() => onOpen(r.id)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`Open ${r.title}`}
        >
          <RecipeThumb imageFile={r.image_file} size={56} />
          <View style={styles.text}>
            <AppText weight="semibold" size="md" color="textPrimary">{r.title}</AppText>
            <AppText weight="semibold" size="xs" color="textSecondary">
              {r.macros.cal > 0
                ? <AppText weight="semibold" size="xs" color="orange">{`${r.macros.estimated ? 'About ' : ''}${r.macros.cal} cal`}</AppText>
                : 'No calories yet'}
              {r.macros.protein_g > 0 ? ` · ${r.macros.protein_g}g protein` : ''}
            </AppText>
            <AppText weight="regular" size="xs" color="textTertiary" numberOfLines={1}>
              {details.join(' · ')}
            </AppText>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.toggle}
          onPress={() => (added ? onRemove(r.id) : onAdd(r))}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityState={{ selected: added }}
          accessibilityLabel={added ? `Remove ${r.title} from plan` : `Add ${r.title} to plan`}
        >
          <Ionicons
            name={added ? 'checkmark-circle' : 'add-circle-outline'}
            size={28}
            color={colors.green}
          />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.filters}><RecipeFilterBar filters={filters} /></View>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {shown.length === 0 ? (
          <NoRecipeMatches filters={filters} />
        ) : searching ? (
          shown.map((r) => renderRow(r))
        ) : (
          <>
            {suggested.length > 0 && (
              <View>
                <CategoryHeader label="Shares items with your plan" isOneoff={false} />
                {suggested.map((r) => renderRow(r, 'shared-'))}
              </View>
            )}
            {grouped.map(({ type, items }) => (
              <View key={type}>
                <CategoryHeader label={type} isOneoff={false} />
                {items.map((r) => renderRow(r))}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  filters: { paddingTop: spacing[3], paddingHorizontal: spacing[4] },
  content: { paddingHorizontal: spacing[4], paddingBottom: spacing[6] },
  row: { flexDirection: 'row', alignItems: 'center' },
  open: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    minHeight: 44, paddingVertical: spacing[2],
  },
  text: { flex: 1, gap: 2 },
  toggle: { width: 48, height: 56, alignItems: 'flex-end', justifyContent: 'center' },
});
