import { View, StyleSheet } from 'react-native';
import { AppText } from './AppText';
import { Pill } from './Pill';
import { spacing } from '../../constants/tokens';

interface EmptyStateProps {
  onImport: () => void;
  /** Omitted where building in-app isn't offered. */
  onBuild?: () => void;
  /** Offered on the Recipes tab, where a recipes-only file can be imported. */
  onImportRecipes?: () => void;
}

export function EmptyState({ onImport, onBuild, onImportRecipes }: EmptyStateProps) {
  return (
    <View style={styles.container}>
      <AppText color="textSecondary">
        The pantry's empty. Drop in a meal plan, or build one from recipes you
        already have.
      </AppText>
      <Pill label="Import meal plan" icon="folder-open-outline" onPress={onImport} />
      {onBuild && (
        <Pill label="Build a plan" icon="restaurant-outline" onPress={onBuild} />
      )}
      {onImportRecipes && (
        <Pill label="Import recipes" icon="book-outline" onPress={onImportRecipes} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[4],
  },
});
