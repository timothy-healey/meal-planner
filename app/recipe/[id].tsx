import React, { useState, useEffect } from 'react';
import { View, TouchableOpacity, Alert, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import { useLocalSearchParams, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import * as ImagePicker from 'expo-image-picker';
import { GreenHeader } from '../../components/ui/GreenHeader';
import { HeaderAction } from '../../components/ui/HeaderAction';
import { AppText } from '../../components/ui/AppText';
import { Row } from '../../components/ui/Row';
import { CategoryHeader } from '../../components/ui/CategoryHeader';
import { StepList } from '../../components/ui/StepList';
import { IngredientRow } from '../../components/IngredientRow';
import { IngredientSheet } from '../../components/IngredientSheet';
import { AddIngredientRow } from '../../components/AddIngredientRow';
import { RecipeNotesSheet } from '../../components/RecipeNotesSheet';
import { ServesSheet } from '../../components/ServesSheet';
import { RecipeThumb } from '../../components/RecipeThumb';
import { useRecipes } from '../../hooks/useRecipes';
import { usePlan } from '../../hooks/usePlan';
import { useAddToPlan } from '../../hooks/useAddToPlan';
import { useInPlanRecipes } from '../../hooks/useInPlanRecipes';
import { useProducts } from '../../hooks/useProducts';
import { useRecipeIngredients } from '../../hooks/useRecipeIngredients';
import { rollupMacros } from '../../lib/rollupMacros';
import { estimateNutrition } from '../../lib/nutrition/estimate';
import { estimateNote } from '../../lib/nutrition/note';
import { formatAmount } from '../../lib/amount';
import { formatCookTime } from '../../lib/format';
import { completenessLabel } from '../../lib/recipes/completeness';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, radius } from '../../constants/tokens';
import * as Haptics from 'expo-haptics';
import type { ProductRow } from '../../types/db';
import type { ProductInput } from '../../hooks/useProducts';
import type { Ingredient } from '../../meal_plan.types';

const PHOTO_HEIGHT = 260;
/** How small the photo gets, as it leaves the top of the screen. */
const PHOTO_MIN_SCALE = 0.35;

export default function RecipeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { recipes, updateNotes, updateServings, setImage, removeImage, deleteRecipe } = useRecipes();
  const { plan } = usePlan();
  const inPlanIds = useInPlanRecipes(plan);
  const addToPlan = useAddToPlan();
  const insets = useSafeAreaInsets();
  const recipe = recipes.find((r) => r.id === id) ?? null;
  const { upsert, getNutritionForIngredients } = useProducts();
  const { updateIngredient, addIngredient, deleteIngredient } = useRecipeIngredients();

  type SheetState =
    | { mode: 'edit'; index: number }
    | { mode: 'add' }
    | null;

  const [copied, setCopied] = useState(false);
  const [links, setLinks] = useState<Record<number, ProductRow>>({});
  const [sheet, setSheet] = useState<SheetState>(null);
  const [notesSheetVisible, setNotesSheetVisible] = useState(false);
  const [servesSheetVisible, setServesSheetVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const scrollY = useSharedValue(0);
  // Measured, as the photo may be the small placeholder and the title may wrap.
  const photoHeight = useSharedValue(PHOTO_HEIGHT);
  const titleEnd = useSharedValue(PHOTO_HEIGHT);
  const scrollHandler = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });
  // Shrinks towards the title below it, then fades before the last of it leaves.
  const photoStyle = useAnimatedStyle(() => {
    const h = photoHeight.value;
    return {
      opacity: interpolate(scrollY.value, [h * 0.5, h * 0.9], [1, 0], Extrapolation.CLAMP),
      transform: [{ scale: interpolate(scrollY.value, [0, h], [1, PHOTO_MIN_SCALE], Extrapolation.CLAMP) }],
    };
  });
  const barTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [titleEnd.value - 16, titleEnd.value], [0, 1], Extrapolation.CLAMP),
  }));

  useEffect(() => {
    if (!recipe) { setLinks({}); return; }
    getNutritionForIngredients(recipe.ingredients).then(setLinks);
  }, [recipe?.id, recipe?.ingredients, getNutritionForIngredients]);

  if (!recipe) {
    // Just deleted: stay blank while the screen closes.
    if (deleting) return <View style={styles.container} />;
    return (
      <View style={styles.notFound}>
        <AppText weight="semibold" color="textSecondary">Recipe not found.</AppText>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.textBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <AppText weight="bold" color="green" size="sm">Go back</AppText>
        </TouchableOpacity>
      </View>
    );
  }

  const timeLabel = formatCookTime(recipe.prep_minutes, recipe.cook_minutes);
  const hasTime = recipe.prep_minutes + recipe.cook_minutes > 0; // zero means the recipe didn't say
  const caveat = completenessLabel(recipe.completeness ?? null);
  const creator = recipe.creator?.trim();
  const sourceText = `${creator ? `${creator.startsWith('@') ? creator : `@${creator}`} · ` : ''}Open original`;
  const rollup = rollupMacros(recipe.ingredients, links, recipe.servings);
  // As in `macrosPerServe`: a part total can be far too low, so it never stands in for the recipe's own numbers.
  const counted = rollup && !rollup.isPartial ? rollup.perServe : null;
  const estimate = counted || recipe.calories_per_serve > 0 ? null : estimateNutrition(recipe.ingredients, recipe.servings);
  const estimated = estimate?.perServe
    && { ...estimate.perServe, protein_g: recipe.protein_per_serve_g || estimate.perServe.protein_g };
  const totals = counted ?? estimated ?? null;
  const about = estimated ? 'About ' : '';
  const note = estimate && estimateNote(estimate);

  const editingIngredient =
    sheet?.mode === 'edit' ? recipe.ingredients[sheet.index] ?? null : null;
  const existingEntry =
    sheet?.mode === 'edit' ? (links[sheet.index] ?? null) : null;

  async function handleSheetSave({
    ingredient,
    nutrition,
  }: {
    ingredient: Ingredient;
    nutrition: ProductInput | null;
  }) {
    if (!sheet) return;
    let nextIngredient: Ingredient = ingredient;
    if (nutrition) {
      const productId = await upsert(nutrition);
      nextIngredient = { ...ingredient, product_id: productId };
    }
    if (sheet.mode === 'edit') {
      await updateIngredient(recipe!.id, sheet.index, nextIngredient);
    } else {
      await addIngredient(recipe!.id, nextIngredient);
    }
    setSheet(null);
  }

  async function handleSheetDelete() {
    if (sheet?.mode !== 'edit') return;
    await deleteIngredient(recipe!.id, sheet.index);
    setSheet(null);
  }

  async function handleNotesSave(nextNotes: string | null) {
    if (!recipe) return;
    await updateNotes(recipe.id, nextNotes);
  }

  function openNotesSheet() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setNotesSheetVisible(true);
  }

  function openServesSheet() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setServesSheetVisible(true);
  }

  async function handleServesSave(nextServings: number) {
    if (!recipe) return;
    await updateServings(recipe.id, nextServings);
    setServesSheetVisible(false);
  }

  async function pickImage(source: 'library' | 'camera') {
    if (!recipe) return;
    const permission = source === 'library'
      ? await ImagePicker.requestMediaLibraryPermissionsAsync()
      : await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        source === 'library'
          ? 'Allow photo access in Settings to add a picture.'
          : 'Allow camera access in Settings to add a picture.',
      );
      return;
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: 'images', allowsEditing: true, aspect: [1, 1],
    };
    const result = source === 'library'
      ? await ImagePicker.launchImageLibraryAsync(options)
      : await ImagePicker.launchCameraAsync(options);
    if (result.canceled || !result.assets[0]) return;
    try {
      await setImage(recipe.id, result.assets[0].uri);
    } catch {
      Alert.alert("Couldn't save that picture.");
    }
  }

  async function dropImage(recipeId: string) {
    try {
      await removeImage(recipeId);
    } catch {
      Alert.alert("Couldn't remove that picture.");
    }
  }

  function openPhotoMenu() {
    if (!recipe) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Alert.alert('Recipe photo', undefined, [
      { text: 'Choose photo', onPress: () => { pickImage('library'); } },
      { text: 'Take photo', onPress: () => { pickImage('camera'); } },
      ...(recipe.image_file
        ? [{ text: 'Remove photo', style: 'destructive' as const, onPress: () => { dropImage(recipe.id); } }]
        : []),
      { text: 'Cancel', style: 'cancel' as const },
      // Android shows three buttons at most, so Cancel is dropped once there's a photo to remove.
    ], { cancelable: true });
  }

  function confirmDelete() {
    if (!recipe) return;
    const { id: recipeId, title } = recipe;
    let planNote = '';
    if (inPlanIds.has(recipeId)) {
      planNote = plan?.row.source === 'self_built'
        ? "It's in your current plan, so it will come out of the plan and the shopping list too. "
        : "It's in your current plan. The schedule and shopping list will stay as they are. ";
    }
    Alert.alert(`Delete ${title}?`, `${planNote}This can't be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { handleDelete(recipeId); } },
    ]);
  }

  async function handleDelete(recipeId: string) {
    setDeleting(true);
    try {
      await deleteRecipe(recipeId);
    } catch {
      setDeleting(false);
      Alert.alert("Couldn't delete that recipe.");
      return;
    }
    router.back();
  }

  const handleCopy = async () => {
    const macroStr = totals
      ? `Serves ${recipe.servings} | ${about}${Math.round(totals.cal)} kcal | P ${Math.round(totals.protein_g)}g | C ${Math.round(totals.carbs_g)}g | F ${Math.round(totals.fat_g)}g | ${recipe.cook_method} | ${timeLabel}`
      : [
          `Serves ${recipe.servings}`,
          recipe.calories_per_serve > 0 && `${recipe.calories_per_serve} kcal`,
          recipe.protein_per_serve_g > 0 && `P ${recipe.protein_per_serve_g}g`,
          recipe.cook_method,
          hasTime && timeLabel,
        ].filter(Boolean).join(' | ');

    const trimmedNotes = recipe.notes?.trim();
    const notesBlock = trimmedNotes ? `\n\nNotes:\n${trimmedNotes}` : '';

    const text = [
      recipe.title,
      macroStr,
      '',
      'Ingredients:',
      ...recipe.ingredients.map((i, idx) => {
        const line = `- ${formatAmount(i.amount)} ${i.item}`;
        // Contributions are whole-recipe totals for that ingredient, matching
        // the chips on IngredientRow. Unlinked ingredients have none.
        const c = rollup?.contributions[idx];
        if (!c) return line;
        return `${line} | ${Math.round(c.cal)} kcal | P ${Math.round(c.protein_g)}g | C ${Math.round(c.carbs_g)}g | F ${Math.round(c.fat_g)}g`;
      }),
      '',
      'Method:',
      ...recipe.method_steps.map((s, idx) => `${idx + 1}. ${s}`),
    ].join('\n') + notesBlock;

    await Clipboard.setStringAsync(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <View style={styles.container}>
      <GreenHeader style={styles.bar}>
        <Row justify="space-between" gap={3}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <AppText weight="bold" color="onGreenSubtle" size="md">‹ Back</AppText>
          </TouchableOpacity>
          {/* Takes over once the full title has scrolled away. Hidden from screen readers: it repeats that title. */}
          <Animated.View
            style={[styles.barTitle, barTitleStyle]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <AppText weight="bold" color="onGreen" size="lg" numberOfLines={1}>{recipe.title}</AppText>
          </Animated.View>
          <HeaderAction
            label={recipe.notes && recipe.notes.trim() ? '✎ Note' : '+ Note'}
            onPress={openNotesSheet}
            accessibilityLabel={recipe.notes && recipe.notes.trim() ? 'Edit notes' : 'Add notes'}
          />
        </Row>
      </GreenHeader>

      <Animated.ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
      >
        <View style={styles.hero}>
          {/* Keeps the gap green when the page is pulled down past its top. */}
          <View style={styles.heroOverscroll} />
          <Animated.View
            style={[styles.photoBox, photoStyle]}
            onLayout={(e) => { photoHeight.value = e.nativeEvent.layout.height; }}
          >
            <TouchableOpacity
              onPress={openPhotoMenu}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={recipe.image_file ? 'Change photo' : 'Add photo'}
            >
              <RecipeThumb imageFile={recipe.image_file} size={96} imageStyle={styles.photo} />
            </TouchableOpacity>
          </Animated.View>
          <View onLayout={(e) => { const { y, height } = e.nativeEvent.layout; titleEnd.value = y + height; }}>
            <AppText weight="extrabold" color="onGreen" size="2xl" numberOfLines={2}>
              {recipe.title}
            </AppText>
          </View>
          {recipe.source_url ? (
            <TouchableOpacity
              onPress={() => WebBrowser.openBrowserAsync(recipe.source_url as string)}
              style={styles.sourceLink}
              accessibilityRole="link"
              accessibilityLabel={sourceText}
            >
              <AppText weight="semibold" color="onGreenSubtle" size="sm">{sourceText}</AppText>
            </TouchableOpacity>
          ) : null}
          {caveat ? (
            <AppText weight="regular" color="onGreenSubtle" size="xs">{caveat}</AppText>
          ) : null}
          <View style={styles.pillRow}>
            {totals ? (
              <>
                <View style={styles.pill}>
                  <AppText weight="bold" size="2xs" color="onGreen">
                    {about}{Math.round(totals.cal)} kcal
                  </AppText>
                </View>
                <View style={styles.pill}>
                  <AppText weight="bold" size="2xs" color="onGreen">
                    P {Math.round(totals.protein_g)}g
                  </AppText>
                </View>
                <View style={styles.pill}>
                  <AppText weight="bold" size="2xs" color="onGreen">
                    C {Math.round(totals.carbs_g)}g
                  </AppText>
                </View>
                <View style={styles.pill}>
                  <AppText weight="bold" size="2xs" color="onGreen">
                    F {Math.round(totals.fat_g)}g
                  </AppText>
                </View>
              </>
            ) : (
              <>
                <View style={styles.pill}>
                  <AppText weight="bold" size="2xs" color="onGreen">
                    {recipe.calories_per_serve > 0 ? `${recipe.calories_per_serve} kcal` : 'No calories yet'}
                  </AppText>
                </View>
                {recipe.protein_per_serve_g > 0 && (
                  <View style={styles.pill}>
                    <AppText weight="bold" size="2xs" color="onGreen">
                      P {recipe.protein_per_serve_g}g
                    </AppText>
                  </View>
                )}
              </>
            )}
            <TouchableOpacity
              style={[styles.pill, styles.servesPill]}
              onPress={openServesSheet}
              activeOpacity={0.7}
              // The pill row is deliberately compact; extend the touch target
              // instead of the box so it stays aligned with its siblings.
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Edit serves, currently ${recipe.servings}`}
            >
              <AppText weight="bold" size="2xs" color="onGreen">Serves {recipe.servings}</AppText>
              <Ionicons name="chevron-down" size={10} color={colors.onGreen} />
            </TouchableOpacity>
            {hasTime && (
              <View style={styles.pill}>
                <AppText weight="bold" size="2xs" color="onGreen">{timeLabel}</AppText>
              </View>
            )}
          </View>
          {note ? <AppText weight="regular" color="onGreenSubtle" size="xs">{note}</AppText> : null}
        </View>

        <View style={styles.section}>
          <CategoryHeader label="Ingredients" isOneoff={false} />
          <View style={styles.card}>
            {recipe.ingredients.map((ing, idx) => (
              <IngredientRow
                key={idx}
                ingredient={ing}
                nutrition={rollup?.contributions[idx] ?? null}
                onPress={() => setSheet({ mode: 'edit', index: idx })}
              />
            ))}
            <AddIngredientRow onPress={() => setSheet({ mode: 'add' })} />
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.methodHeader}>
            <CategoryHeader label="Method" isOneoff={false} />
            <TouchableOpacity
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); handleCopy(); }}
              style={styles.copyBtn}
              accessibilityRole="button"
              accessibilityLabel="Copy recipe to clipboard"
            >
              <View style={styles.copyBtnContent}>
                {!copied && <Ionicons name="clipboard-outline" size={12} color={colors.onGreen} />}
                <AppText weight="bold" color="onGreen" size="2xs">
                  {copied ? 'Copied!' : ' Copy recipe'}
                </AppText>
              </View>
            </TouchableOpacity>
          </View>
          <View style={styles.card}>
            <View style={styles.stepListWrapper}>
              {recipe.method_steps.length > 0 ? (
                <StepList steps={recipe.method_steps} />
              ) : (
                <AppText color="textTertiary">No method for this recipe.</AppText>
              )}
            </View>
          </View>
        </View>

        {recipe.notes && recipe.notes.trim() && (
          <View style={styles.section}>
            <CategoryHeader label="Notes" isOneoff={false} />
            <TouchableOpacity
              style={styles.card}
              onPress={openNotesSheet}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Tap to edit notes"
            >
              <View style={styles.notesBody}>
                <AppText weight="regular" color="textPrimary" size="md">
                  {recipe.notes}
                </AppText>
              </View>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          onPress={confirmDelete}
          disabled={deleting}
          style={styles.textBtn}
          accessibilityRole="button"
          accessibilityLabel="Delete recipe"
        >
          <AppText weight="semibold" size="md" color="terracotta">Delete recipe</AppText>
        </TouchableOpacity>
      </Animated.ScrollView>

      {addToPlan.ready && (
        <View style={[styles.planBar, { paddingBottom: insets.bottom + spacing[3] }]}>
          {addToPlan.inPlan.has(recipe.id) ? (
            <>
              <View style={styles.inPlan}>
                <Ionicons name="checkmark-circle" size={22} color={colors.green} />
                <AppText weight="bold" size="md" color="green">In your plan</AppText>
              </View>
              <TouchableOpacity
                onPress={() => addToPlan.remove(recipe.id)}
                style={styles.removeFromPlan}
                accessibilityRole="button"
                accessibilityLabel="Remove from plan"
              >
                <AppText weight="semibold" size="md" color="textSecondary">Remove</AppText>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                addToPlan.add(recipe);
              }}
              style={styles.addToPlan}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Add to plan"
            >
              <AppText weight="bold" size="md" color="onGreen">Add to plan</AppText>
            </TouchableOpacity>
          )}
        </View>
      )}

      <IngredientSheet
        visible={sheet !== null}
        mode={sheet?.mode ?? 'add'}
        initialIngredient={editingIngredient}
        existingEntry={existingEntry}
        onSave={handleSheetSave}
        onDelete={sheet?.mode === 'edit' ? handleSheetDelete : undefined}
        onClose={() => setSheet(null)}
      />

      <ServesSheet
        visible={servesSheetVisible}
        servings={recipe.servings}
        caloriesPerServe={totals ? totals.cal : recipe.calories_per_serve || null}
        onSave={handleServesSave}
        onClose={() => setServesSheetVisible(false)}
      />

      <RecipeNotesSheet
        visible={notesSheetVisible}
        recipeTitle={recipe.title}
        initialNotes={recipe.notes}
        onSave={handleNotesSave}
        onClose={() => setNotesSheetVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.cream },
  notFound: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.cream },
  bar: { paddingBottom: 0 },
  // paddingTop matches HeaderAction, so all three sit on one line.
  barTitle: { flex: 1, alignItems: 'center', paddingTop: 2 },
  backBtn: { minHeight: 44, justifyContent: 'center', paddingTop: 2 },
  hero: {
    backgroundColor: colors.green, gap: spacing[2],
    paddingHorizontal: spacing[4], paddingTop: spacing[2], paddingBottom: spacing[4],
  },
  heroOverscroll: {
    position: 'absolute', left: 0, right: 0, bottom: '100%', height: 600, backgroundColor: colors.green,
  },
  photoBox: { transformOrigin: 'bottom left' },
  photo: { width: '100%', height: PHOTO_HEIGHT, borderRadius: radius.md },
  textBtn: { alignSelf: 'center', minHeight: 44, paddingHorizontal: spacing[4], justifyContent: 'center' },
  sourceLink: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  notesBody: {
    padding: spacing[4],
  },
  // The stats have no background, so no side padding: the first one lines up with the title.
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing[5], rowGap: spacing[2] },
  pill: { paddingVertical: spacing[1] },
  servesPill: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  body: { flex: 1 },
  bodyContent: { paddingBottom: spacing[10], gap: spacing[4] },
  section: { gap: spacing[2], paddingHorizontal: spacing[4] },
  card: { backgroundColor: colors.card, borderRadius: radius.md, overflow: 'hidden' },
  methodHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  copyBtn: {
    backgroundColor: colors.green,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.xl,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  copyBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
  },
  // One height for both states, so the page doesn't move when the recipe goes in.
  planBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[4], paddingTop: spacing[3],
    backgroundColor: colors.cream, borderTopWidth: 1, borderTopColor: colors.divider,
  },
  addToPlan: {
    flex: 1, height: 48, borderRadius: radius.full, backgroundColor: colors.orange,
    alignItems: 'center', justifyContent: 'center',
  },
  inPlan: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], height: 48 },
  removeFromPlan: { height: 48, paddingLeft: spacing[4], justifyContent: 'center' },
  stepListWrapper: { padding: spacing[4] },
});
