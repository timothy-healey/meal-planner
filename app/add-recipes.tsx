import React, { useMemo } from 'react';
import { TouchableOpacity, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { AppText } from '../components/ui/AppText';
import { EmptyState } from '../components/ui/EmptyState';
import { GreenHeader } from '../components/ui/GreenHeader';
import { HeaderAction } from '../components/ui/HeaderAction';
import { RecipesSkeleton } from '../components/ui/RecipesSkeleton';
import { Row } from '../components/ui/Row';
import { RecipeBrowseList, type BrowsableRecipe } from '../components/RecipeBrowseList';
import { useAddToPlan } from '../hooks/useAddToPlan';
import { useProductMap } from '../hooks/useProductMap';
import { useRecipes } from '../hooks/useRecipes';
import type { ProductItemName } from '../lib/catalog/itemKey';
import { planItemKeys, sharedItems, type SharedItems } from '../lib/plan/overlap';
import { macrosPerServe } from '../lib/recipes/macrosPerServe';
import { colors, spacing } from '../constants/tokens';

/** Fill the plan: look through the library, read what looks good, add it, repeat. */
export default function AddRecipesScreen() {
  const insets = useSafeAreaInsets();
  const { recipes, loading } = useRecipes();
  const products = useProductMap();
  const { ready, inPlan, totalServes, add, remove } = useAddToPlan();

  const browsable = useMemo<BrowsableRecipe[]>(
    () => (products ? recipes.map((r) => ({ ...r, macros: macrosPerServe(r, products) })) : []),
    [recipes, products],
  );

  const shared = useMemo<Record<string, SharedItems>>(() => {
    const planned = recipes.filter((r) => inPlan.has(r.id));
    if (planned.length === 0) return {};
    const nameOf: ProductItemName = (id) => products?.get(id)?.item_name ?? null;
    const planKeys = planItemKeys(planned, nameOf);
    return Object.fromEntries(recipes.map((r) => [r.id, sharedItems(r, planKeys, nameOf)]));
  }, [recipes, inPlan, products]);

  if (loading || !ready || !products) {
    return <View style={styles.container}><RecipesSkeleton /></View>;
  }

  const count = inPlan.size;
  const summary = `${count} recipe${count === 1 ? '' : 's'} · ${totalServes} serve${totalServes === 1 ? '' : 's'}`;

  return (
    <View style={styles.container}>
      <GreenHeader>
        <Row justify="space-between" align="center">
          <AppText weight="extrabold" size="2xl" color="onGreen">Add recipes</AppText>
          <HeaderAction label="Close" icon="close" onPress={() => router.back()} />
        </Row>
      </GreenHeader>

      {recipes.length === 0 ? (
        <EmptyState onImport={() => router.push('/settings')} />
      ) : (
        <RecipeBrowseList
          recipes={browsable}
          inPlan={inPlan}
          shared={shared}
          onOpen={(id) => router.push(`/recipe/${id}`)}
          onAdd={(r) => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); add(r); }}
          onRemove={(id) => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); remove(id); }}
        />
      )}

      {count > 0 && (
        <TouchableOpacity
          style={[styles.bar, { paddingBottom: insets.bottom + spacing[3] }]}
          onPress={() => router.back()}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={`${summary}. View plan`}
        >
          <AppText weight="semibold" size="md" color="onGreen">{summary}</AppText>
          <AppText weight="bold" size="md" color="onGreen">View plan ›</AppText>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.cream },
  bar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.green, paddingHorizontal: spacing[4], paddingTop: spacing[4],
  },
});
