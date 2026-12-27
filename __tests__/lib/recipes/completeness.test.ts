import { completenessLabel } from '../../../lib/recipes/completeness';

describe('completenessLabel', () => {
  it('is null when nothing needs saying', () => {
    expect(completenessLabel(null)).toBeNull();
    expect(completenessLabel('full')).toBeNull();
    expect(completenessLabel('creator_site')).toBeNull();
  });
  it('labels the rest', () => {
    expect(completenessLabel('method_filled')).toBe('Method written by Claude');
    expect(completenessLabel('amounts_missing')).toBe('Amounts missing');
    expect(completenessLabel('amounts_estimated')).toBe('Amounts estimated');
    expect(completenessLabel('incomplete')).toBe('Incomplete recipe');
  });
});
