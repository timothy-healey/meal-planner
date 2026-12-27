import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GreenHeader } from './ui/GreenHeader';
import { AppText } from './ui/AppText';
import { PlanSkeleton } from './ui/PlanSkeleton';
import { HeaderAction } from './ui/HeaderAction';
import { Row } from './ui/Row';
import { PlanRecipeList, type PlanRecipeEntryView } from './PlanRecipeList';
import { RecipePickerSheet, type PickableRecipe } from './RecipePickerSheet';
import { usePlanRecipes } from '../hooks/usePlanRecipes';
import { useBuildPlan } from '../hooks/useBuildPlan';
import { useRecipes } from '../hooks/useRecipes';
import { useProducts } from '../hooks/useProducts';
import { planItemKeys, sharedItems, type SharedItems } from '../lib/plan/overlap';
import { macrosPerServe } from '../lib/recipes/macrosPerServe';
import type { ProductRow } from '../types/db';
import type { ProductItemName } from '../lib/catalog/itemKey';
import { useShoppingItems } from '../hooks/useShoppingItems';
import { usePlanVersion } from '../providers/DatabaseProvider';
import { colors, spacing } from '../constants/tokens';

interface Props {
  planId: string;
}

export function SelfBuiltPlanView({ planId }: Props) {
  const insets = useSafeAreaInsets();
  const { rows, loading: rowsLoading, addRecipes, setServes, removeRecipe } = usePlanRecipes(planId);
  const { recipes, loading: recipesLoading } = useRecipes();
  const { items, reload: reloadItems } = useShoppingItems(planId);
  // Items added or cleared on the Shop tab change the line count without changing the plan.
  useFocusEffect(useCallback(() => { reloadItems(); }, [reloadItems]));
  const [pickerVisible, setPickerVisible] = useState(false);
  const { buildPlan } = useBuildPlan();
  const { getAll } = useProducts();

  // Products reload when the plan version bumps (tagging or renaming a product). If that
  // fails the hint just degrades: every ingredient falls back to its own name.
  const { planVersion } = usePlanVersion();
  // null until the first read, so the macros don't change a moment after appearing.
  const [products, setProducts] = useState<Map<string, ProductRow> | null>(null);
  useEffect(() => {
    let cancelled = false;
    getAll()
      .then((all) => {
        if (!cancelled) setProducts(new Map(all.map((p) => [p.id, p])));
      })
      .catch(() => { if (!cancelled) setProducts((prev) => prev ?? new Map()); });
    return () => { cancelled = true; };
  }, [getAll, planVersion]);
  const productItemName = useMemo<ProductItemName>(
    () => (id) => products?.get(id)?.item_name ?? null,
    [products],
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
        macros: recipe ? macrosPerServe(recipe, products ?? new Map()) : null,
      };
    });
  }, [rows, recipes, products]);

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

  // Until both are in, every row would read as a deleted recipe.
  if (rowsLoading || recipesLoading || !products) return <PlanSkeleton />;

  return (
    <View style={styles.container}>
      <GreenHeader>
        <AppText weight="bold" size="xs" color="onGreenSubtle">MY PLAN</AppText>
        <Row justify="space-between" align="center">
          <AppText weight="extrabold" size="2xl" color="onGreen">This week</AppText>
          <HeaderAction
            label="New plan"
            icon="add"
            onPress={buildPlan}
            accessibilityLabel="Start a new plan"
          />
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
  body: { flex: 1 },
  bodyContent: { paddingTop: spacing[3], gap: spacing[4] },
});
