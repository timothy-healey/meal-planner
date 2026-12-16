import React, { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { View, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GreenHeader } from './ui/GreenHeader';
import { AppText } from './ui/AppText';
import { Row } from './ui/Row';
import { PlanRecipeList, type PlanRecipeEntryView } from './PlanRecipeList';
import { RecipePickerSheet, type PickableRecipe } from './RecipePickerSheet';
import { usePlanRecipes } from '../hooks/usePlanRecipes';
import { useBuildPlan } from '../hooks/useBuildPlan';
import { useRecipes } from '../hooks/useRecipes';
import { useProducts } from '../hooks/useProducts';
import { planItemKeys, sharedItems, type SharedItems } from '../lib/plan/overlap';
import type { ProductItemName } from '../lib/catalog/itemKey';
import { useShoppingItems } from '../hooks/useShoppingItems';
import { usePlanVersion } from '../providers/DatabaseProvider';
import { colors, radius, spacing } from '../constants/tokens';

interface Props {
  planId: string;
}

export function SelfBuiltPlanView({ planId }: Props) {
  const insets = useSafeAreaInsets();
  const { rows, addRecipes, setServes, removeRecipe } = usePlanRecipes(planId);
  const { recipes } = useRecipes();
  const { items } = useShoppingItems(planId);
  const [pickerVisible, setPickerVisible] = useState(false);
  const { buildPlan } = useBuildPlan();
  const { getAll } = useProducts();

  // Products reload when the plan version bumps (tagging or renaming a product). If that
  // fails the hint just degrades: every ingredient falls back to its own name.
  const { planVersion } = usePlanVersion();
  const [productNames, setProductNames] = useState<Map<string, string>>(() => new Map());
  useEffect(() => {
    let cancelled = false;
    getAll()
      .then((all) => {
        if (!cancelled) setProductNames(new Map(all.map((p) => [p.id, p.item_name])));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [getAll, planVersion]);
  const productItemName = useMemo<ProductItemName>(
    () => (id) => productNames.get(id) ?? null,
    [productNames],
  );

  const entries = useMemo<PlanRecipeEntryView[]>(() => {
    const byId = new Map(recipes.map((r) => [r.id, r]));
    return rows.map((pr) => {
      const recipe = byId.get(pr.recipe_id);
      return {
        recipeId: pr.recipe_id,
        // FKs are not enforced, so the recipe may be gone.
        title: recipe?.title ?? 'Deleted recipe',
        recipeServings: recipe?.servings ?? null,
        targetServes: pr.target_serves,
        imageFile: recipe?.image_file ?? null,
      };
    });
  }, [rows, recipes]);

  const totalServes = entries.reduce((sum, e) => sum + e.targetServes, 0);

  const pickable = useMemo<PickableRecipe[]>(
    () => recipes.map((r) => ({
      id: r.id, title: r.title, meal_type: r.meal_type, servings: r.servings,
      ingredients: r.ingredients, completeness: r.completeness, image_file: r.image_file,
    })),
    [recipes],
  );

  const shared = useMemo<Record<string, SharedItems>>(() => {
    const byId = new Map(recipes.map((r) => [r.id, r]));
    const inPlan = rows.flatMap((pr) => {
      const r = byId.get(pr.recipe_id);
      return r ? [r] : [];
    });
    if (inPlan.length === 0) return {};
    const planKeys = planItemKeys(inPlan, productItemName);
    const out: Record<string, SharedItems> = {};
    for (const r of recipes) out[r.id] = sharedItems(r, planKeys, productItemName);
    return out;
  }, [rows, recipes, productItemName]);

  return (
    <View style={styles.container}>
      <GreenHeader>
        <Row justify="space-between" align="center">
          <View style={{ gap: spacing[1] }}>
            <AppText weight="bold" size="xs" color="onGreenSubtle">MY PLAN</AppText>
            <AppText weight="extrabold" size="2xl" color="onGreen">This week</AppText>
          </View>
          <TouchableOpacity
            onPress={buildPlan}
            style={styles.newPlanBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Start a new plan"
          >
            <Ionicons name="add" size={14} color={colors.onGreen} />
            <AppText weight="bold" size="2xs" color="onGreen">New plan</AppText>
          </TouchableOpacity>
        </Row>
      </GreenHeader>

      <ScrollView
        style={styles.body}
        contentContainerStyle={[styles.bodyContent, { paddingBottom: insets.bottom + spacing[10] }]}
      >
        <PlanRecipeList
          entries={entries}
          onSetServes={setServes}
          onRemove={removeRecipe}
          onAdd={() => setPickerVisible(true)}
          onOpen={(recipeId) => router.push(`/recipe/${recipeId}`)}
        />

        <Row gap={2} justify="center">
          <AppText weight="semibold" size="sm" color="textTertiary">
            {`${totalServes} serve${totalServes === 1 ? '' : 's'} · ${items.length} shopping line${items.length === 1 ? '' : 's'}`}
          </AppText>
        </Row>
      </ScrollView>

      <RecipePickerSheet
        visible={pickerVisible}
        recipes={pickable}
        alreadyInPlan={rows.map((r) => r.recipe_id)}
        shared={shared}
        onAdd={async (picks) => {
          await addRecipes(picks);
          setPickerVisible(false);
        }}
        onClose={() => setPickerVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.cream },
  newPlanBtn: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[1],
    backgroundColor: colors.headerPill,
    paddingHorizontal: spacing[3], paddingVertical: spacing[2],
    borderRadius: radius.full, minHeight: 44, justifyContent: 'center',
  },
  body: { flex: 1 },
  bodyContent: { paddingTop: spacing[3], gap: spacing[4] },
});
