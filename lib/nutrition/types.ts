export interface Food {
  /** What it's called; the first is its name. A "light" or "cooked" name is used when the ingredient says so. */
  names: string[];
  /** Calories, protein, carbohydrate and fat in 100 g. */
  per100g: [cal: number, protein: number, carbs: number, fat: number];
  /** For cups and spoons. Left out when it isn't measured that way. */
  gramsPerMl?: number;
  /** Grams in one of each: `whole`, `clove`, `can` (drained). */
  each?: Record<string, number>;
  /** Used by the pinch, so an amount that can't be weighed doesn't matter. */
  trace?: true;
  /** Food key in the Australian Food Composition Database, when the values are from there. */
  afcd?: string;
}

export type FoundFood = Food & { name: string };
