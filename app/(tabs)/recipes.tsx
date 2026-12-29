import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { AddRecipeSheet } from "../../components/AddRecipeSheet";
import { BatchPlanBanner } from "../../components/BatchPlanBanner";
import { RecipeCard } from "../../components/RecipeCard";
import { AppText } from "../../components/ui/AppText";
import { GreenHeader } from "../../components/ui/GreenHeader";
import { HeaderAction } from "../../components/ui/HeaderAction";
import { Row } from "../../components/ui/Row";
import { CategoryHeader } from "../../components/ui/CategoryHeader";
import { EmptyState } from "../../components/ui/EmptyState";
import { RecipesSkeleton } from "../../components/ui/RecipesSkeleton";
import { colors, spacing } from "../../constants/tokens";
import { usePlan } from "../../hooks/usePlan";
import { useProductMap } from "../../hooks/useProductMap";
import { useRecipes } from "../../hooks/useRecipes";
import { useInPlanRecipes } from "../../hooks/useInPlanRecipes";
import { useImportRecipes } from "../../hooks/useImportRecipes";
import { useRecipeFilters } from "../../hooks/useRecipeFilters";
import { NoRecipeMatches, RecipeFilterBar } from "../../components/RecipeFilterBar";

// Dinner first — the batch-plan-led week. Snacks last because they're optional.
const MEAL_TYPE_ORDER = ["dinner", "lunch", "breakfast", "snack"];
const KNOWN_MEAL_TYPES = new Set(MEAL_TYPE_ORDER);

export default function RecipesScreen() {
  const { plan, loading: planLoading } = usePlan();
  const { recipes, loading: recipesLoading } = useRecipes();
  const products = useProductMap();
  const inPlanIds = useInPlanRecipes(plan);
  const { importRecipes, status } = useImportRecipes();
  const [adding, setAdding] = useState(false);

  const filters = useRecipeFilters(recipes, inPlanIds);
  const { query, meal, protein, thisWeek, shown, searching, filtering } = filters;

  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  }, [query, meal, protein, thisWeek]);

  const allGroups = useMemo(() => {
    const groups = MEAL_TYPE_ORDER.flatMap((mealType) => {
      const group = shown.filter((r) => r.meal_type === mealType);
      return group.length > 0 ? [{ mealType, recipes: group }] : [];
    });
    const extraGroups = Object.entries(
      shown
        .filter((r) => !KNOWN_MEAL_TYPES.has(r.meal_type))
        .reduce<Record<string, typeof recipes>>((acc, r) => {
          (acc[r.meal_type] = acc[r.meal_type] ?? []).push(r);
          return acc;
        }, {}),
    ).map(([mealType, recs]) => ({ mealType, recipes: recs }));

    return [...groups, ...extraGroups];
  }, [shown]);
  const batchSteps = plan?.batchSteps ?? [];

  if (planLoading || recipesLoading) {
    return (
      <View style={styles.loadingContainer}>
        <RecipesSkeleton />
      </View>
    );
  }

  const header = (
    <>
      <GreenHeader>
        <Row justify="space-between" align="center">
          <AppText weight="extrabold" size="2xl" color="onGreen">Recipes</AppText>
          <HeaderAction
            label="Add recipe"
            icon="add"
            onPress={() => setAdding(true)}
            disabled={status.type === "loading"}
          />
        </Row>
      </GreenHeader>
      {status.type === "success" || status.type === "error" ? (
        <AppText
          color={status.type === "error" ? "terracotta" : "green"}
          style={styles.status}
        >
          {status.message}
        </AppText>
      ) : status.type === "loading" && status.message ? (
        <AppText color="textSecondary" style={styles.status}>{status.message}</AppText>
      ) : null}
      <AddRecipeSheet
        visible={adding}
        onPaste={() => { setAdding(false); router.push("/new-recipe"); }}
        onType={() => { setAdding(false); router.push("/new-recipe?mode=type"); }}
        onImportFile={() => { setAdding(false); importRecipes(); }}
        onClose={() => setAdding(false)}
      />
    </>
  );

  const renderCard = (recipe: (typeof recipes)[number]) => (
    <RecipeCard
      key={recipe.id}
      recipe={recipe}
      inPlan={inPlanIds.has(recipe.id)}
      products={products ?? undefined}
      onPress={() => router.push(`/recipe/${recipe.id}`)}
    />
  );

  // The library is worth showing with no active plan — those recipes still
  // exist. Only a genuinely empty library gets the empty state.
  if (recipes.length === 0) {
    return (
      <View style={styles.outerContainer}>
        {header}
        <View style={styles.emptyContainer}>
          <EmptyState
            onImport={() => router.push("/settings")}
            onImportRecipes={importRecipes}
            importingRecipes={status.type === "loading"}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.outerContainer}>
      {header}
      <View style={styles.filters}>
        <RecipeFilterBar filters={filters} />
      </View>
      <ScrollView
        ref={scrollRef}
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {shown.length === 0 && <NoRecipeMatches filters={filters} />}

        {batchSteps.length > 0 && !filtering && (
          <BatchPlanBanner
            steps={batchSteps}
            onPress={() => router.push("/batch-plan")}
          />
        )}

        {/* Search results come best match first, so they aren't split by meal. */}
        {searching ? (
          <View style={[styles.group, styles.cards]}>
            {shown.map(renderCard)}
          </View>
        ) : allGroups.map(({ mealType, recipes: groupRecipes }, groupIdx) => (
          <Animated.View
            key={mealType}
            entering={FadeIn.duration(180).delay(groupIdx * 40)}
            style={styles.group}
          >
            <CategoryHeader label={mealType} isOneoff={false} />
            <View style={styles.cards}>
              {groupRecipes.map(renderCard)}
            </View>
          </Animated.View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  outerContainer: { flex: 1, backgroundColor: colors.cream },
  loadingContainer: { flex: 1, backgroundColor: colors.green },
  container: { flex: 1, backgroundColor: colors.cream },
  content: { paddingTop: spacing[2], paddingBottom: spacing[10] },
  emptyContainer: { flex: 1, backgroundColor: colors.cream },
  status: { paddingHorizontal: spacing[4], paddingTop: spacing[2] },
  filters: { paddingTop: spacing[3], paddingHorizontal: spacing[4] },
  group: { marginTop: spacing[4], paddingHorizontal: spacing[4] },
  cards: { gap: spacing[3], paddingTop: spacing[2] },
});
