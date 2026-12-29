import { useState, useCallback, useEffect, useMemo } from 'react';
import { View, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { GreenHeader } from '../../components/ui/GreenHeader';
import { AppText } from '../../components/ui/AppText';
import { Pill } from '../../components/ui/Pill';
import { ShopSkeleton } from '../../components/ui/ShopSkeleton';
import { CategorySection } from '../../components/CategorySection';
import { BasketSection } from '../../components/BasketSection';
import { AddItemSheet, type ItemFormData } from '../../components/AddItemSheet';
import { ReviewItemSheet } from '../../components/ReviewItemSheet';
import { StorePickerSheet } from '../../components/StorePickerSheet';
import { usePlan } from '../../hooks/usePlan';
import { thisSunday } from '../../hooks/useBuildPlan';
import { CATEGORIES } from '../../lib/plan/categories';
import { useShoppingItems } from '../../hooks/useShoppingItems';
import { usePurchaseHistory } from '../../hooks/usePurchaseHistory';
import { useShoppingMode } from '../../hooks/useShoppingMode';
import { takePendingScanResult } from '../../lib/barcodeScanResult';
import type { ShoppingItemRow, PurchaseHistoryRowWithProduct } from '../../types/db';
import type { ScanResult } from '../../lib/barcodeScanResult';
import type { AddPurchaseData } from '../../hooks/usePurchaseHistory';
import { useCategoryOrder } from '../../hooks/useCategoryOrder';
import { formatWeekOf, formatPrice } from '../../lib/format';
import { colors, spacing, radius, shadow } from '../../constants/tokens';

const TITLE_COLLAPSE_START = 10;
const TITLE_COLLAPSE_END = 55;
// Reads take milliseconds, so this long means one was lost.
const LOAD_TIMEOUT_MS = 3000;

export default function ShopScreen() {
  const { plan, loading: planLoading, refresh: refreshPlan, createSelfBuiltPlan } = usePlan();
  const planId = plan?.row.id ?? null;
  const isImported = plan !== null && plan.row.source !== 'self_built';
  const { items, loading: itemsLoading, reload: reloadItems, toggleItem, addItem, updateItem, deleteItem, deleteChecked } = useShoppingItems(planId);
  const { applySavedOrder, reload: reloadCategoryOrder } = useCategoryOrder();
  const { pendingRecords, addRecord, deletePending, getLatestForItem, reload: reloadPending } = usePurchaseHistory(planId);
  const { mode, activeStore, savedStores, setMode, reload: reloadMode } = useShoppingMode(planId);

  const [sheetVisible, setSheetVisible] = useState(false);
  const [editingItem, setEditingItem] = useState<ShoppingItemRow | null>(null);
  const [reviewItem, setReviewItem] = useState<ShoppingItemRow | null>(null);
  const [reviewLatest, setReviewLatest] = useState<PurchaseHistoryRowWithProduct | null>(null);
  const [storePickerVisible, setStorePickerVisible] = useState(false);
  const [pendingScan, setPendingScan] = useState<ScanResult | null>(null);

  const loading = planLoading || itemsLoading;
  const [retries, setRetries] = useState(0);
  const retryLoad = () => {
    refreshPlan().catch((e) => console.warn('Loading the plan failed', e));
    reloadItems().catch((e) => console.warn('Loading the shopping list failed', e));
  };
  useEffect(() => {
    if (!loading) { setRetries(0); return; }
    if (retries >= 2) return;
    const timer = setTimeout(() => {
      if (retries === 0) retryLoad();
      setRetries(retries + 1);
    }, LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [loading, retries]);

  const scrollY = useSharedValue(0);
  const scrollHandler = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });

  const titleRowStyle = useAnimatedStyle(() => {
    const opacity = interpolate(scrollY.value, [TITLE_COLLAPSE_START, TITLE_COLLAPSE_END], [1, 0], Extrapolation.CLAMP);
    const maxHeight = interpolate(scrollY.value, [TITLE_COLLAPSE_START, TITLE_COLLAPSE_END], [62, 0], Extrapolation.CLAMP);
    return { opacity, maxHeight, overflow: 'hidden' };
  });

  // Refresh items, category order, pending purchases, and mode on focus so the
  // "Done shopping" CTA and segmented control reflect the latest state after Confirm.
  useFocusEffect(useCallback(() => {
    reloadItems();
    reloadCategoryOrder();
    reloadPending();
    reloadMode();
    const result = takePendingScanResult();
    if (result) setPendingScan(result);
  }, [reloadItems, reloadCategoryOrder, reloadPending, reloadMode]));

  const {
    uncheckedItems,
    checkedItems,
    allCategories,
    orderedCategories,
    oneoffCategorySet,
  } = useMemo(() => {
    const unchecked = items.filter((i) => i.is_checked === 0);
    const checked = items.filter((i) => i.is_checked === 1);
    // An imported plan names its own categories; otherwise offer the standard ones, so an
    // empty list still has somewhere to put an item.
    const used = items.map((i) => i.category);
    const allCats = [...new Set(
      isImported && used.length > 0 ? used : [...CATEGORIES, ...used],
    )];
    const uncheckedCatNames = [...new Set(unchecked.map((i) => i.category))];
    const oneoffCats = new Set(
      unchecked.filter((i) => i.is_oneoff === 1).map((i) => i.category),
    );
    const sorted = applySavedOrder(uncheckedCatNames);
    const regular = sorted.filter((c) => !oneoffCats.has(c));
    const oneoff = sorted.filter((c) => oneoffCats.has(c));
    return {
      uncheckedItems: unchecked,
      checkedItems: checked,
      allCategories: allCats,
      orderedCategories: [...regular, ...oneoff],
      oneoffCategorySet: oneoffCats,
    };
  }, [items, applySavedOrder, isImported]);

  const pendingCount = pendingRecords.length;
  const totalItems = items.length;
  const pendingTotal = useMemo(
    () => pendingRecords.reduce((sum, r) => sum + (r.price ?? 0), 0),
    [pendingRecords],
  );
  const showReviewCta = mode === 'review' && pendingCount > 0;
  const showClearCta = mode === 'quick' && checkedItems.length > 0;

  // Items belong to a plan, so the first one added without a plan starts one.
  async function handleAdd(data: ItemFormData) {
    await addItem(data, planId ?? await createSelfBuiltPlan(thisSunday()));
  }

  async function handleToggle(itemId: string) {
    const item = items.find((i) => i.id === itemId);
    if (!item) return;
    if (mode === 'review' && item.is_checked === 0) {
      const latest = await getLatestForItem(item.name);
      setReviewLatest(latest);
      setReviewItem(item);
      return;
    }
    // Uncheck in Review mode also deletes the corresponding pending purchase row
    // so it doesn't persist as an orphan.
    if (mode === 'review' && item.is_checked === 1 && planId) {
      await deletePending(planId, item.name);
    }
    toggleItem(itemId);
  }

  async function handleReviewSave(data: AddPurchaseData) {
    if (!reviewItem) return;
    toggleItem(reviewItem.id);
    await addRecord(data, 'pending');
    setReviewItem(null);
    setReviewLatest(null);
  }

  function handleModeToggle(newMode: 'quick' | 'review') {
    if (newMode === mode) return;
    if (newMode === 'review') {
      setStorePickerVisible(true);
    } else {
      setMode('quick');
    }
  }

  function handleStoreConfirm(store: { chain: string; branch: string }) {
    setStorePickerVisible(false);
    setMode('review', store);
  }

  function handleClearBasketPress() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const n = checkedItems.length;
    Alert.alert(
      'Clear basket?',
      `Remove ${n} ${n === 1 ? 'item' : 'items'} from this week's list?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            await deleteChecked();
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ],
    );
  }

  if (loading) {
    if (retries < 2) return <ShopSkeleton />;
    // Not the empty message: the list may well have things on it.
    return (
      <View style={[styles.container, styles.failed]}>
        <AppText weight="bold" size="lg" color="textPrimary">Your list didn't load</AppText>
        <Pill label="Try again" icon="refresh" onPress={retryLoad} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <GreenHeader>
        <View style={styles.headerContent}>
          <Animated.View style={[styles.titleRow, titleRowStyle, { paddingBottom: spacing[2] }]}>
            <AppText weight="extrabold" color="onGreen" size="2xl">Shopping List</AppText>
            <View style={styles.titleRowRight}>
              <View style={styles.modeSeg}>
                <TouchableOpacity
                  style={[styles.segOpt, mode === 'quick' && styles.segOptActive]}
                  onPress={() => handleModeToggle('quick')}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Quick mode"
                  accessibilityState={{ selected: mode === 'quick' }}
                >
                  <AppText weight="bold" size="2xs" color={mode === 'quick' ? 'green' : 'onGreenSubtle'}>
                    Quick
                  </AppText>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.segOpt, mode === 'review' && styles.segOptActive]}
                  onPress={() => handleModeToggle('review')}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Review mode"
                  accessibilityState={{ selected: mode === 'review' }}
                >
                  <AppText weight="bold" size="2xs" color={mode === 'review' ? 'green' : 'onGreenSubtle'}>
                    Review
                  </AppText>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                onPress={() => router.push('/category-order')}
                style={styles.reorderBtn}
                accessibilityLabel="Reorder categories"
                accessibilityRole="button"
              >
                <Ionicons name="swap-vertical-outline" size={22} color={colors.onGreen} />
              </TouchableOpacity>
            </View>
          </Animated.View>

          <View style={styles.weekStoreRow}>
            {plan && (
              <AppText weight="semibold" color="onGreenSubtle" size="xs">
                Week of {formatWeekOf(plan.row.week_starting)}
              </AppText>
            )}
            {mode === 'review' && activeStore && (
              <View style={styles.storeBadge}>
                <Ionicons name="location-outline" size={12} color={colors.onGreenSubtle} />
                <AppText weight="semibold" color="onGreenSubtle" size="xs">
                  {activeStore.chain}
                </AppText>
              </View>
            )}
          </View>

          {showReviewCta && (
            <TouchableOpacity
              style={styles.completeCta}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                router.push('/shop-receipt');
              }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Done shopping — review receipt"
            >
              <AppText weight="extrabold" size="sm" color="onGreen">
                {`Done shopping · ${pendingCount} of ${totalItems}`}
              </AppText>
              <AppText weight="extrabold" size="sm" color="onGreen">
                {`${formatPrice(pendingTotal)} ›`}
              </AppText>
            </TouchableOpacity>
          )}

          {showClearCta && (
            <TouchableOpacity
              style={[styles.completeCta, styles.clearCta]}
              onPress={handleClearBasketPress}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Clear basket — ${checkedItems.length} ${checkedItems.length === 1 ? 'item' : 'items'}`}
            >
              <AppText weight="extrabold" size="sm" color="onGreen">
                {`Clear basket · ${checkedItems.length} ${checkedItems.length === 1 ? 'item' : 'items'}`}
              </AppText>
            </TouchableOpacity>
          )}
        </View>
      </GreenHeader>

      <Animated.ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        keyboardShouldPersistTaps="handled"
        onScroll={scrollHandler}
        scrollEventThrottle={16}
      >
        {items.length === 0 && (
          <View style={styles.empty}>
            <AppText weight="bold" size="lg" color="textPrimary">Your list is empty</AppText>
            <AppText color="textSecondary" style={styles.emptyText}>
              Add recipes to your plan and their ingredients show up here, or add items yourself.
            </AppText>
            <Pill label="Add an item" icon="add" onPress={() => setSheetVisible(true)} />
            {!plan && (
              <Pill label="Import meal plan" icon="folder-open-outline" onPress={() => router.push('/settings')} />
            )}
          </View>
        )}

        {orderedCategories.map((cat) => {
          const catItems = uncheckedItems.filter((i) => i.category === cat);
          return (
            <CategorySection
              key={cat}
              category={cat}
              items={catItems}
              isOneoff={oneoffCategorySet.has(cat)}
              onToggle={handleToggle}
              onDelete={deleteItem}
              onEdit={setEditingItem}
            />
          );
        })}

        {checkedItems.length > 0 && (
          <BasketSection
            items={checkedItems}
            onToggle={handleToggle}
            onDelete={deleteItem}
            onEdit={setEditingItem}
          />
        )}
      </Animated.ScrollView>

      {items.length > 0 && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => setSheetVisible(true)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Add item to shopping list"
        >
          <Ionicons name="add" size={32} color={colors.onGreen} />
        </TouchableOpacity>
      )}

      <AddItemSheet
        visible={sheetVisible || editingItem !== null}
        categories={allCategories}
        onAdd={handleAdd}
        onSave={(id, data) => {
          updateItem(id, data);
          setEditingItem(null);
        }}
        onClose={() => {
          setSheetVisible(false);
          setEditingItem(null);
        }}
        initialItem={editingItem ?? undefined}
      />

      <ReviewItemSheet
        visible={reviewItem !== null}
        item={reviewItem}
        store={activeStore?.chain ?? ''}
        branch={activeStore?.branch ?? ''}
        latestRecord={reviewLatest}
        pendingRow={null}
        pendingScan={pendingScan}
        onSave={handleReviewSave}
        onClose={() => { setReviewItem(null); setReviewLatest(null); }}
        onPendingScanConsumed={() => setPendingScan(null)}
      />

      <StorePickerSheet
        visible={storePickerVisible}
        stores={savedStores}
        onConfirm={handleStoreConfirm}
        onClose={() => setStorePickerVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.cream },
  empty: { alignItems: 'center', gap: spacing[4], paddingHorizontal: spacing[8], paddingTop: spacing[10] },
  failed: { alignItems: 'center', justifyContent: 'center', gap: spacing[4] },
  emptyText: { textAlign: 'center' },
  headerContent: { paddingBottom: spacing[1], gap: spacing[1] },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  // The title sits low in its line box; the nudge centres the controls on it.
  titleRowRight: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], transform: [{ translateY: 3 }] },
  modeSeg: {
    flexDirection: 'row', backgroundColor: colors.headerPill,
    borderRadius: radius.full, padding: 0, gap: 2,
  },
  segOpt: {
    borderRadius: radius.full,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    minHeight: 44,
    minWidth: 60,
    justifyContent: 'center',
    alignItems: 'center',
  },
  segOptActive: { backgroundColor: colors.onGreen },
  reorderBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  weekStoreRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], flexWrap: 'wrap' },
  storeBadge: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  completeCta: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: colors.orange,
    paddingHorizontal: spacing[4],
    paddingVertical: 11,
    borderRadius: radius.full,
    marginTop: spacing[1],
  },
  clearCta: { justifyContent: 'center' },
  body: { flex: 1 },
  bodyContent: { paddingBottom: 100 },
  fab: {
    position: 'absolute', bottom: spacing[6], right: spacing[5],
    width: 60, height: 60, borderRadius: radius.full,
    backgroundColor: colors.orange, justifyContent: 'center', alignItems: 'center',
    ...shadow.pill,
  },
});
