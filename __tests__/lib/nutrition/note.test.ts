import { estimateNote } from '../../../lib/nutrition/note';

const perServe = { cal: 520, protein_g: 41, carbs_g: 50, fat_g: 12 };

describe('estimateNote', () => {
  it('says where the number came from', () => {
    expect(estimateNote({ perServe, unknown: [], leftOut: [] })).toBe('Estimated from the ingredients.');
  });
  it("lists what isn't counted", () => {
    expect(estimateNote({ perServe, unknown: [], leftOut: ['Rice', 'Olive oil'] }))
      .toBe('Estimated from the ingredients. Not counted: Rice, Olive oil.');
  });
  it('says what stopped an estimate, a few at most', () => {
    expect(estimateNote({ perServe: null, unknown: ['A', 'B', 'C', 'D', 'E'], leftOut: [] }))
      .toBe("Can't estimate calories. Couldn't count: A, B, C and 2 more.");
  });
  it('says nothing when there is nothing to go on', () => {
    expect(estimateNote({ perServe: null, unknown: [], leftOut: [] })).toBeNull();
  });
});
