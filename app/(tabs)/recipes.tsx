import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { BatchPlanBanner } from "../../components/BatchPlanBanner";
import { RecipeCard } from "../../components/RecipeCard";
import { AppText } from "../../components/ui/AppText";
import { GreenHeader } from "../../components/ui/GreenHeader";
import { HeaderAction } from "../../components/ui/HeaderAction";
import { Row } from "../../components/ui/Row";
import { CategoryHeader } from "../../components/ui/CategoryHeader";
import { EmptyState } from "../../components/ui/EmptyState";
import { FilterChip } from "../../components/ui/FilterChip";
import { FilterDropdown } from "../../components/ui/FilterDropdown";
import { Pill } from "../../components/ui/Pill";
import { SearchField } from "../../components/ui/SearchField";
import { RecipesSkeleton } from "../../components/ui/RecipesSkeleton";
import { colors, spacing } from "../../constants/tokens";
import { usePlan } from "../../hooks/usePlan";
import { useRecipes } from "../../hooks/useRecipes";
import { useInPlanRecipes } from "../../hooks/useInPlanRecipes";
import { useImportRecipes } from "../../hooks/useImportRecipes";
import { PROTEINS, recipeProteins, type Protein } from "../../lib/recipes/proteins";
import { searchRecipes } from "../../lib/recipes/search";

// Dinner first — the batch-plan-led week. Snacks last because they're optional.
const MEAL_TYPE_ORDER = ["dinner", "lunch", "breakfast", "snack"];
const KNOWN_MEAL_TYPES = new Set(MEAL_TYPE_ORDER);
const MEAL_OPTIONS = [
  { value: "dinner", label: "Dinner" },
  { value: "lunch", label: "Lunch" },
  { value: "breakfast", label: "Breakfast" },
  { value: "snack", label: "Snack" },
];

export default function RecipesScreen() {
  const { plan, loading: planLoading } = usePlan();
  const { recipes, loading: recipesLoading } = useRecipes();
  const inPlanIds = useInPlanRecipes(plan);
  const { importRecipes, status } = useImportRecipes();

  const [query, setQuery] = useState("");
  const [meal, setMeal] = useState<string | null>(null);
  const [protein, setProtein] = useState<Protein | null>(null);
  const [thisWeekOn, setThisWeekOn] = useState(false);
  // With nothing planned the chip is hidden, so it can't be left filtering everything out.
  const hasThisWeek = inPlanIds.size > 0;
  const thisWeek = thisWeekOn && hasThisWeek;
  const searching = query.trim().length > 0;
  const filtering = searching || meal !== null || protein !== null || thisWeek;

  const proteinsById = useMemo(
    () => new Map(recipes.map((r) => [r.id, recipeProteins(r.ingredients)])),
    [recipes],
  );
  const proteinOptions = useMemo(() => {
    const present = new Set([...proteinsById.values()].flat());
    return PROTEINS.filter((p) => present.has(p)).map((p) => ({ value: p, label: p }));
  }, [proteinsById]);

  const shown = useMemo(
    () => searchRecipes(recipes, query).filter(
      (r) => (meal === null || r.meal_type === meal)
        && (protein === null || proteinsById.get(r.id)?.includes(protein))
        && (!thisWeek || inPlanIds.has(r.id)),
    ),
    [recipes, query, meal, protein, proteinsById, thisWeek, inPlanIds],
  );

  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  }, [query, meal, protein, thisWeek]);

  const clearFilters = () => {
    setQuery("");
    setMeal(null);
    setProtein(null);
    setThisWeekOn(false);
  };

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
            label="Import recipes"
            icon="book-outline"
            onPress={importRecipes}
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
    </>
  );

  const renderCard = (recipe: (typeof recipes)[number]) => (
    <RecipeCard
      key={recipe.id}
      recipe={recipe}
      inPlan={inPlanIds.has(recipe.id)}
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
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder="Search recipes or ingredients"
          style={styles.search}
        />
        <View style={styles.chips}>
          {hasThisWeek && (
            <FilterChip label="This week" active={thisWeek} onPress={() => setThisWeekOn(!thisWeek)} />
          )}
          <FilterDropdown label="Meal" allLabel="All meals" options={MEAL_OPTIONS} value={meal} onChange={setMeal} />
          <FilterDropdown
            label="Protein"
            allLabel="Any protein"
            options={proteinOptions}
            value={protein}
            onChange={setProtein}
          />
        </View>
      </View>
      <ScrollView
        ref={scrollRef}
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {shown.length === 0 && (
          <View style={styles.noMatches}>
            <AppText color="textSecondary" style={styles.noMatchesText}>
              {!searching
                ? "No recipes match these filters."
                : `No recipes match "${query.trim()}"${meal || protein || thisWeek ? " with these filters" : ""}.`}
            </AppText>
            <Pill label="Clear filters" icon="close-outline" onPress={clearFilters} />
          </View>
        )}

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
  filters: { paddingTop: spacing[3], paddingBottom: spacing[2], gap: spacing[2] },
  search: { marginHorizontal: spacing[4] },
  chips: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: spacing[4], gap: spacing[2] },
  noMatches: { alignItems: "center", gap: spacing[4], paddingHorizontal: spacing[8], paddingTop: spacing[10] },
  noMatchesText: { textAlign: "center" },
  group: { marginTop: spacing[4], paddingHorizontal: spacing[4] },
  cards: { gap: spacing[3], paddingTop: spacing[2] },
});
