// POST { from: 'ko', to: ['en','ja',…], items: [{ key, text }] }  →  { translations: { <lang>: { <key>: text } } }
// Admin / staff with Content, Emails, Prices, Vehicles or Notice. Powers "edit in any language → every language updates" (admin → Content / Emails).
// Secret: ANTHROPIC_API_KEY.
import Anthropic from 'npm:@anthropic-ai/sdk@1.2.0';
import { betaZodOutputFormat } from 'npm:@anthropic-ai/sdk@1.2.0/helpers/beta/zod';
import { z } from 'npm:zod@3.25.76/v4';
import { handle, json, PublicError } from '../_shared/http.ts';
import { requireTab } from '../_shared/db.ts';
import { loadSecrets } from '../_shared/secrets.ts';
import catalog from '../_shared/catalog.json' with { type: 'json' };

let client: Anthropic | null = null;

const LANG_NAMES: Record<string, string> = {
  en: 'English', ko: 'Korean', vi: 'Vietnamese', ja: 'Japanese', zh: 'Simplified Chinese (Mainland)',
  yue: 'Cantonese written in Traditional Chinese (Hong Kong style)', th: 'Thai', id: 'Indonesian', ms: 'Malay',
  pt: 'Brazilian Portuguese', es: 'Spanish', fr: 'French', de: 'German', ar: 'Arabic',
};

const SYSTEM = `You translate website and email copy for Sample Tours, a Sydney-based travel company that arranges airport transfers, private driver tours and taxis across Asia, Oceania, Europe, North America and the Middle East. Customers are travellers booking on their phone.

Translate every item into the target language so it reads as if written natively for that market: natural, friendly, concise, matching the tone and length of the source.
Keep exactly as-is: placeholders such as {city}, {n}, {amt} and {{booking_no}}; URLs and email addresses; line breaks; brand and product names (Sample Tours, Sample Point, LUV the Way You Travel, WhatsApp, KakaoTalk, Zalo, LINE, WeChat, Klook, Skyscanner, Tripadvisor); airport codes, booking numbers, currency codes and prices.
Return one entry per input key, with the same keys.`;

const Output = z.object({
  translations: z.array(z.object({ key: z.string(), text: z.string() })),
});

async function translateTo(from: string, to: string, items: { key: string; text: string }[]) {
  const response = await client!.beta.messages.parse({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: betaZodOutputFormat(Output) },
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: `Source language: ${LANG_NAMES[from]}\nTarget language: ${LANG_NAMES[to]}\n\nItems (JSON):\n${JSON.stringify(items)}`,
    }],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) {
    console.warn(`translate ${from}→${to}: no output (${response.stop_reason})`);
    return {};
  }
  const wanted = new Set(items.map((i) => i.key));
  const out: Record<string, string> = {};
  for (const t of response.parsed_output.translations) if (wanted.has(t.key) && t.text.trim()) out[t.key] = t.text;
  return out;
}

Deno.serve(handle(async (req) => {
  await requireTab(req, 'content', 'emails', 'prices', 'vehicles', 'notice');
  const apiKey = (await loadSecrets()).anthropic_api_key;
  if (!apiKey) throw new PublicError('translate_unavailable', 503);
  client = new Anthropic({ apiKey });
  const body = await req.json().catch(() => null);
  const from = body?.from;
  const to: string[] = Array.isArray(body?.to) ? body.to : [];
  const items: { key: string; text: string }[] = Array.isArray(body?.items) ? body.items : [];
  const langs = catalog.langs as string[];
  if (!langs.includes(from) || !to.length || to.some((l) => !langs.includes(l) || l === from)) throw new PublicError('bad_request');
  if (!items.length || items.length > 60 || items.some((i) => typeof i?.key !== 'string' || typeof i?.text !== 'string' || i.text.length > 6000)) {
    throw new PublicError('bad_request');
  }

  // one request per target language, a few at a time
  const translations: Record<string, Record<string, string>> = {};
  const queue = [...new Set(to)];
  const worker = async () => {
    for (let lang = queue.shift(); lang; lang = queue.shift()) {
      try { translations[lang] = await translateTo(from, lang, items); }
      catch (err) { console.error(`translate ${from}→${lang}`, err); }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return json({ translations });
}));
