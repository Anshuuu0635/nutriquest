// Claude-powered food recognition (photo) and estimation (free text).
// The user supplies their own Anthropic API key in Settings; it is stored only
// in this browser's localStorage and sent only to api.anthropic.com.
import { NUTRIENT_KEYS, AMINO_PROFILES } from './foods.js';

const MODEL = 'claude-opus-5-5';
let clientPromise = null;
let clientKey = null;

async function getClient(apiKey) {
  if (!apiKey) throw new Error('Add your Anthropic API key in Profile → AI settings to use photo / AI estimation.');
  if (!clientPromise || clientKey !== apiKey) {
    clientKey = apiKey;
    clientPromise = import('https://esm.sh/@anthropic-ai/sdk').then(
      ({ default: Anthropic }) => new Anthropic({ apiKey, dangerouslyAllowBrowser: true }),
    );
  }
  return clientPromise;
}

const nutrientProps = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, { type: 'number' }]));

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          portion: { type: 'string' },
          grams: { type: 'number' },
          amino_profile: { type: 'string', enum: [...Object.keys(AMINO_PROFILES), 'none'] },
          nutrients: {
            type: 'object',
            properties: nutrientProps,
            required: NUTRIENT_KEYS,
            additionalProperties: false,
          },
        },
        required: ['name', 'portion', 'grams', 'amino_profile', 'nutrients'],
        additionalProperties: false,
      },
    },
    note: { type: 'string' },
  },
  required: ['items', 'note'],
  additionalProperties: false,
};

const SYSTEM = `You are a nutrition estimator for a food-tracking app used mostly by students, hostellers and families in India (but any cuisine can appear).
Identify each distinct food or drink and estimate its portion in grams (ml for drinks) from visual cues (plate size, katori/bowl, roti diameter, glass size) or from the user's words.
For each item give TOTAL nutrients for that portion (not per 100 g), using USDA FoodData Central and Indian Food Composition Tables (IFCT 2017) values, and including cooking oil/ghee typically used.
Units: kcal; protein, carbs, fat, fiber, sugar, satFat in g; chol, sodium, potassium, calcium, iron, magnesium, zinc, phosphorus, vitC, vitE, b1, b2, b3, b6 in mg; vitA (RAE), vitD, vitK, folate, b12 in mcg.
amino_profile is the dominant protein source family of the item: animal (meat/fish), egg, dairy, legume (dal/beans), soy, wheat, rice, oats, millet, nut, seed, veg, quinoa, or none (no meaningful protein).
"note" is one short sentence about your confidence or assumptions (for example "assumed 1 tsp ghee on each roti").
If the image or text contains no food, return an empty items list and explain in note.`;

async function callClaude(apiKey, content) {
  const client = await getClient(apiKey);
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    messages: [{ role: 'user', content }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  });
  if (response.stop_reason === 'refusal') throw new Error('The AI declined to analyse this. Try typing the food instead.');
  if (response.stop_reason === 'max_tokens') throw new Error('The AI response was cut off. Try fewer items at once.');
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const data = JSON.parse(text);
  return data;
}

// Downscale the photo before sending to keep it fast and cheap.
export async function fileToJpegBase64(file, maxSide = 1024) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('Could not read that image.'));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function analyzePhoto(apiKey, dataUrl, hint) {
  const data = dataUrl.split(',')[1];
  return callClaude(apiKey, [
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
    { type: 'text', text: `Estimate every food in this photo.${hint ? ` Extra context from the user: ${hint}` : ''}` },
  ]);
}

export async function analyzeText(apiKey, text) {
  return callClaude(apiKey, [{ type: 'text', text: `Estimate these foods: ${text}` }]);
}
