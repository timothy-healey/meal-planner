import { fetch } from 'expo/fetch';
import { readSource } from '../../../../lib/import/draft/readSource';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
const mockFetch = fetch as unknown as jest.Mock;

const page = (name = 'Toast') => `<script type="application/ld+json">${JSON.stringify({
  '@type': 'Recipe', name, recipeIngredient: ['1 tbsp jam'], recipeInstructions: 'Spread',
})}</script>`;
const reply = (body: string, ok = true) => mockFetch.mockResolvedValue({ ok, status: ok ? 200 : 403, text: async () => body });

beforeEach(() => mockFetch.mockReset());

describe('readSource', () => {
  it('reads pasted text without going online', async () => {
    expect((await readSource('Toast\nIngredients\n1 tbsp jam')).title).toBe('Toast');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('opens a link and remembers it', async () => {
    reply(page());
    expect(await readSource(' https://example.com/toast ')).toMatchObject({ title: 'Toast', source_url: 'https://example.com/toast' });
  });

  it('opens a link with a few words around it, and one without https', async () => {
    reply(page());
    await readSource('Try this! https://example.com/toast');
    expect(mockFetch.mock.calls[0][0]).toBe('https://example.com/toast');
    await readSource('www.example.com/toast');
    expect(mockFetch.mock.calls[1][0]).toBe('https://www.example.com/toast');
  });

  it('prefers the pasted recipe when it also holds a link', async () => {
    const d = await readSource('Toast\nhttps://example.com/toast\nIngredients\n1 tbsp jam');
    expect(mockFetch).not.toHaveBeenCalled();
    expect(d).toMatchObject({ source_url: 'https://example.com/toast', unsorted: [] });
  });

  it('uses a 20 mL tablespoon for Australian sites only', async () => {
    reply(page());
    expect((await readSource('https://www.example.com.au/toast')).ingredients[0].amount).toMatchObject({ value: 20 });
    expect((await readSource('https://www.example.com/toast')).ingredients[0].amount).toMatchObject({ value: 15 });
  });

  it.each([
    ['https://www.instagram.com/reel/abc/', "Instagram links hide the caption. Copy the caption and paste it here."],
    ['nothing here', "Couldn't find a recipe in that. Check it includes the ingredients."],
  ])('explains what to do instead: %s', async (text, message) => {
    await expect(readSource(text)).rejects.toThrow(message);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('asks for the text when a page has no recipe data or refuses', async () => {
    const message = "Couldn't read a recipe from that page. Copy the recipe text and paste it here.";
    reply('<html></html>');
    await expect(readSource('https://example.com/a')).rejects.toThrow(message);
    reply('', false);
    await expect(readSource('https://example.com/a')).rejects.toThrow(message);
  });

  it('says when the page could not be reached', async () => {
    mockFetch.mockRejectedValue(new Error('offline'));
    await expect(readSource('https://example.com/a')).rejects.toThrow("Couldn't open that page. Check your connection and try again.");
  });
});
