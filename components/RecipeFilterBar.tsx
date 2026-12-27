import React from 'react';
import { View, StyleSheet } from 'react-native';
import { AppText } from './ui/AppText';
import { FilterChip } from './ui/FilterChip';
import { FilterDropdown } from './ui/FilterDropdown';
import { Pill } from './ui/Pill';
import { SearchField } from './ui/SearchField';
import type { RecipeFilters } from '../hooks/useRecipeFilters';
import { spacing } from '../constants/tokens';

const MEAL_OPTIONS = [
  { value: 'dinner', label: 'Dinner' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'snack', label: 'Snack' },
];

/** The search box and filter row. */
export function RecipeFilterBar({ filters }: { filters: RecipeFilters }) {
  const { thisWeek } = filters;
  return (
    <View style={styles.bar}>
      <SearchField
        value={filters.query}
        onChangeText={filters.setQuery}
        placeholder="Search recipes or ingredients"
      />
      <View style={styles.chips}>
        {filters.hasThisWeek && (
          <FilterChip label="This week" active={thisWeek} onPress={() => filters.setThisWeek(!thisWeek)} />
        )}
        <FilterDropdown
          label="Meal" allLabel="All meals" options={MEAL_OPTIONS}
          value={filters.meal} onChange={filters.setMeal}
        />
        <FilterDropdown
          label="Protein" allLabel="Any protein" options={filters.proteinOptions}
          value={filters.protein} onChange={filters.setProtein}
        />
      </View>
    </View>
  );
}

/** Shown in place of the list when nothing matches. */
export function NoRecipeMatches({ filters }: { filters: RecipeFilters }) {
  return (
    <View style={styles.none}>
      <AppText color="textSecondary" style={styles.noneText}>{filters.noMatchText}</AppText>
      <Pill label="Clear filters" icon="close-outline" onPress={filters.clear} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: spacing[2], paddingBottom: spacing[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  none: { alignItems: 'center', gap: spacing[4], paddingHorizontal: spacing[8], paddingTop: spacing[10] },
  noneText: { textAlign: 'center' },
});
