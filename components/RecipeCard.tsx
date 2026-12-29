import React, { useMemo } from 'react';
import { TouchableOpacity, View, StyleSheet } from 'react-native';
import { AppText } from './ui/AppText';
import { RecipeThumb } from './RecipeThumb';
import { colors, spacing, radius, shadow, font } from '../constants/tokens';
import { formatCookTime } from '../lib/format';
import { completenessLabel } from '../lib/recipes/completeness';
import { macrosPerServe } from '../lib/recipes/macrosPerServe';
import type { ProductRow } from '../types/db';
import type { Recipe } from '../hooks/useRecipes';

interface Props {
  recipe: Recipe;
  onPress: () => void;
  /** Part of the active plan — marked, not reordered. */
  inPlan?: boolean;
  /** Linked products, so the numbers match the plan's. */
  products?: Map<string, ProductRow>;
}

const NO_PRODUCTS = new Map<string, ProductRow>();

export function RecipeCard({ recipe, onPress, inPlan = false, products = NO_PRODUCTS }: Props) {
  const timeLabel = formatCookTime(recipe.prep_minutes, recipe.cook_minutes);

  const macros = useMemo(() => macrosPerServe(recipe, products), [recipe, products]);
  const caveat = completenessLabel(recipe.completeness ?? null);

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={inPlan ? `${recipe.title}, in this week's plan` : recipe.title}
    >
      <RecipeThumb imageFile={recipe.image_file} size={56} />
      <View style={styles.text}>
        {/* Terracotta, not orange: DESIGN.md reserves orange for actions and
            headline numbers, and this is taxonomy — a label, not a verb. */}
        {inPlan && (
          <View style={styles.thisWeek}>
            <AppText weight="bold" size="2xs" color="terracotta" style={styles.thisWeekText}>
              THIS WEEK
            </AppText>
          </View>
        )}
        <AppText weight="bold" color="textPrimary" size="lg">{recipe.title}</AppText>
        <View style={styles.stats}>
          {/* Zero means the recipe didn't say and it couldn't be estimated. */}
          {macros.cal > 0 ? (
            <AppText weight="semibold" color="orange" size="sm">
              {macros.estimated ? 'About ' : ''}{macros.cal} cal
            </AppText>
          ) : (
            <AppText weight="regular" color="textTertiary" size="sm">No calories yet</AppText>
          )}
          {macros.protein_g > 0 && (
            <>
              <AppText weight="regular" color="textTertiary" size="sm"> · </AppText>
              <AppText weight="semibold" color="textSecondary" size="sm">
                {macros.protein_g}g protein
              </AppText>
            </>
          )}
          {recipe.prep_minutes + recipe.cook_minutes > 0 && (
            <>
              <AppText weight="regular" color="textTertiary" size="sm"> · </AppText>
              <AppText weight="regular" color="textTertiary" size="sm">{timeLabel}</AppText>
            </>
          )}
        </View>
        {caveat ? (
          <AppText weight="regular" color="textTertiary" size="xs">{caveat}</AppText>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: spacing[5],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    ...shadow.card,
  },
  text: { flex: 1, gap: spacing[2] },
  thisWeek: {
    alignSelf: 'flex-start',
    backgroundColor: colors.saleTint,
    borderRadius: radius.xs,
    paddingHorizontal: spacing[2],
    paddingVertical: 2,
  },
  thisWeekText: { letterSpacing: font.tracking.category },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
});
