import { fetch } from 'expo/fetch';
import type { RecipeDraft } from './types';
import { parseRecipePage } from './recipePage';
import { parseRecipeText } from './recipeText';

/** A problem worth showing as it is: the message says what to do next. */
export class ReadError extends Error {}

const LINK = /(?:https?:\/\/|www\.)[^\s<>"]+/i;
const TIMEOUT_MS = 15000;
const AUSTRALIAN_TABLESPOON_ML = 20;

async function readPage(url: string): Promise<RecipeDraft> {
  const host = url.match(/^https?:\/\/([^/:?#]+)/i)?.[1].toLowerCase() ?? '';
  if (/(^|\.)instagram\.com$/.test(host)) {
    throw new ReadError('Instagram links hide the caption. Copy the caption and paste it here.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let html: string | null;
  try {
    const response = await fetch(url, { signal: controller.signal });
    html = response.ok ? await response.text() : null;
  } catch {
    throw new ReadError("Couldn't open that page. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }

  const draft = html === null ? null
    : parseRecipePage(html, host.endsWith('.au') ? AUSTRALIAN_TABLESPOON_ML : undefined);
  if (!draft) {
    throw new ReadError("Couldn't read a recipe from that page. Copy the recipe text and paste it here.");
  }
  return { ...draft, source_url: url };
}

/** Reads a recipe from a link or from the recipe's own text. Throws ReadError when there isn't one. */
export async function readSource(text: string): Promise<RecipeDraft> {
  const link = text.match(LINK)?.[0];
  const url = link && (/^http/i.test(link) ? link : `https://${link}`);
  const draft = parseRecipeText(link ? text.replace(link, '') : text);
  // Someone who copies a whole recipe may catch its link too: the text they chose wins.
  if (draft.ingredients.length > 0 || draft.method_steps.length > 0) {
    return url ? { ...draft, source_url: url } : draft;
  }
  if (url) return readPage(url);
  throw new ReadError("Couldn't find a recipe in that. Check it includes the ingredients.");
}
