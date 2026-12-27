import React from 'react';
import { Image, View, StyleSheet, type ImageStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { recipeImageUri } from '../lib/recipes/images';
import { colors, radius } from '../constants/tokens';

interface Props {
  /** Filename from `recipes.image_file`; null, or a file that's gone, shows the placeholder. */
  imageFile: string | null;
  size: number;
  /** Overrides the square box when a picture is shown; the placeholder stays square. */
  imageStyle?: ImageStyle;
}

export function RecipeThumb({ imageFile, size, imageStyle }: Props) {
  const uri = recipeImageUri(imageFile);
  const box = { width: size, height: size, borderRadius: radius.sm };

  if (uri) {
    return <Image source={{ uri }} style={[box, imageStyle]} accessibilityIgnoresInvertColors testID="recipe-thumb-image" />;
  }
  return (
    <View style={[styles.placeholder, box]} testID="recipe-thumb-placeholder">
      <Ionicons name="restaurant-outline" size={Math.round(size * 0.4)} color={colors.textTertiary} />
    </View>
  );
}

const styles = StyleSheet.create({
  // `divider` is the darkest cream surface token.
  placeholder: { backgroundColor: colors.divider, alignItems: 'center', justifyContent: 'center' },
});
