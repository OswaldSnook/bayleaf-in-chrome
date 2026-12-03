// Short, readable model names and the curated picker list. Order follows the
// Artificial Analysis open-weights ranking (December 2026) and BayLeaf's own
// screening of every tool-capable model on a browser step: Kimi K3.1 Pro, then
// Tencent Hy4 and DeepSeek V4.1 Flash. Every id is an open-weight model on the BayLeaf API.

export const DEFAULT_MODEL = 'openrouter:moonshotai/kimi-k3.1-pro';
// Earlier default, so saved settings that never chose a model move to the new one.
export const PREVIOUS_DEFAULTS = ['openrouter:deepseek/deepseek-v4.1-flash-1017'];

export const CURATED = [
  { id: DEFAULT_MODEL, name: 'Kimi K3.1 Pro', note: 'Most capable · default', mark: 'K', hue: 200 },
  { id: 'openrouter:tencent/hy4', name: 'Tencent Hy4', note: 'Top-ranked · sometimes slow', mark: 'T', hue: 160 },
  { id: 'openrouter:deepseek/deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash', note: 'Fast and capable', mark: 'D', hue: 222 },
  { id: 'openrouter:z-ai/glm-5.3-flash', name: 'GLM 5.3 Flash', note: 'Fastest replies', mark: 'G', hue: 262 },
  { id: 'openrouter:qwen/qwen3.8-27b', name: 'Qwen 3.8 27B', note: 'Small and quick', mark: 'Q', hue: 280 },
];

const BRANDS = {
  deepseek: 'DeepSeek', glm: 'GLM', qwen: 'Qwen', kimi: 'Kimi', llama: 'Llama', mistral: 'Mistral', gemma: 'Gemma',
  mimo: 'MiMo', ling: 'Ling', gpt: 'GPT', oss: 'OSS', hy4: 'Hy4', vl: 'VL', mopd: 'MoPD',
};

/** "openrouter:deepseek/deepseek-v4.1-flash-1017" -> "DeepSeek V4.1 Flash". */
export function prettyModel(id) {
  const known = CURATED.find((m) => m.id === id);
  if (known) return known.name;
  const slug = String(id).split(':').pop().split('/').pop();
  return slug
    .replace(/-(\d{4}|\d{6}|\d{8})$/, '') // trailing release dates such as -1017 or -2507
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (BRANDS[lower]) return BRANDS[lower];
      const brand = Object.keys(BRANDS).find((b) => lower.startsWith(b) && /^\d/.test(lower.slice(b.length)));
      if (brand) return `${BRANDS[brand]} ${lower.slice(brand.length)}`; // qwen3.8 -> Qwen 3.8
      if (/^v\d/.test(lower)) return `V${lower.slice(1)}`;
      if (/^[kr]\d/.test(lower)) return lower.toUpperCase();
      if (/^\d+(\.\d+)?[bm]$/.test(lower)) return lower.toUpperCase(); // 27b -> 27B
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export const seesImages = (m) => Boolean(m?.architecture?.input_modalities?.includes('image'));
