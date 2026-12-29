import { toReadingOrder } from '../../../../lib/import/draft/readingOrder';

const box = (x: number, y: number, width: number, text: string) => ({ x, y, width, height: 10, text });

describe('toReadingOrder', () => {
  it('reads side-by-side columns one at a time, under a full-width title', () => {
    expect(toReadingOrder([
      box(50, 0, 500, 'Title'),
      box(400, 100, 100, 'Directions'), box(50, 104, 100, 'Ingredients'),
      box(50, 130, 80, '3 eggs'), box(380, 131, 250, '1. Beat the'),
      box(50, 145, 80, '50 g butter'), box(400, 145, 60, 'eggs'),
      box(50, 200, 500, 'Tips'),
    ])).toBe('Title\nIngredients\n3 eggs\n50 g butter\nDirections\n1. Beat the\neggs\nTips');
  });

  it('keeps a single column in order from top to bottom', () => {
    expect(toReadingOrder([box(0, 20, 100, 'b'), box(4, 0, 100, 'a'), box(0, 40, 90, 'c')])).toBe('a\nb\nc');
  });

  it('returns nothing for no text', () => expect(toReadingOrder([])).toBe(''));
});
