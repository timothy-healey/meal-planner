import React, { useCallback, useMemo } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GreenHeader } from './ui/GreenHeader';
import { AppText } from './ui/AppText';
import { PlanSkeleton } from './ui/PlanSkeleton';
import { HeaderAction } from './ui/HeaderAction';
import { Row } from './ui/Row';
import { PlanRecipeList, type PlanRecipeEntryView } from './PlanRecipeList';
import { usePlanRecipes } from '../hooks/usePlanRecipes';
import { useBuildPlan } from '../hooks/useBuildPlan';
import { useRecipes } from '../hooks/useRecipes';
import { useProductMap } from '../hooks/useProductMap';
import { macrosPerServe } from '../lib/recipes/macrosPerServe';
import { useShoppingItems } from '../hooks/useShoppingItems';
import { colors, spacing } from '../constants/tokens';

interface Props {
  planId: string;
}

export function SelfBuiltPlanView({ planId }: Props) {
  const insets = useSafeAreaInsets();
  const { rows, loading: rowsLoading, setServes, removeRecipe } = usePlanRecipes(planId);
  const { recipes, loading: recipesLoading } = useRecipes();
  const { items, reload: reloadItems } = useShoppingItems(planId);
  // Items added or cleared on the Shop tab change the line count without changing the plan.
  useFocusEffect(useCallback(() => { reloadItems(); }, [reloadItems]));
  const { buildPlan } = useBuildPlan(() => router.push('/add-recipes'));
  const products = useProductMap();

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

  // Until both are in, every row would read as a deleted recipe.
  if (rowsLoading || recipesLoading || !products) return <PlanSkeleton />;

  return (
    <View style={styles.container}>
      <GreenHeader>
        <AppText weight="bold" size="xs" color="onGreenSubtle">MY PLAN</AppText>
        <Row justify="space-between" align="center">
          <AppText weight="extrabold" size="2xl" color="onGreen">This week</AppText>
          <Row gap={5} align="center">
            <HeaderAction
              label="New plan"
              icon="add"
              onPress={buildPlan}
              accessibilityLabel="Start a new plan"
            />
            <HeaderAction icon="settings-outline" onPress={() => router.push('/settings')} accessibilityLabel="Settings" />
          </Row>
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
          onAdd={() => router.push('/add-recipes')}
          onOpen={(recipeId) => router.push(`/recipe/${recipeId}`)}
        />

        <Row gap={2} justify="center">
          <AppText weight="semibold" size="sm" color="textTertiary">
            {`${totalServes} serve${totalServes === 1 ? '' : 's'} · ${items.length} shopping line${items.length === 1 ? '' : 's'}`}
          </AppText>
        </Row>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.cream },
  body: { flex: 1 },
  bodyContent: { paddingTop: spacing[3], gap: spacing[4] },
});
