import dotenv from 'dotenv';

dotenv.config();

const PROVIDER = (process.env.AI_PROVIDER || 'off').toLowerCase();
const GROQ_KEY = (process.env.GROQ_API_KEY || '').trim();
const GROQ_MODEL = (process.env.GROQ_MODEL || 'openai/gpt-oss-20b').trim();
const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const OLLAMA_MODEL = (process.env.OLLAMA_MODEL || 'llama3.2:3b').trim();
const AI_TIMEOUT_MS = Math.min(Math.max(Number(process.env.AI_TIMEOUT_MS) || 1800, 200), 2500);
let active = 0;

function providerOrder() {
  if (PROVIDER === 'groq') return GROQ_KEY ? ['groq'] : [];
  if (PROVIDER === 'ollama') return ['ollama'];
  if (PROVIDER === 'auto') return GROQ_KEY ? ['groq', 'ollama'] : ['ollama'];
  return [];
}

export function aiStatus() {
  const order = providerOrder();
  return {
    configured: order.length > 0,
    preferred: order[0] || null,
    groq: Boolean(GROQ_KEY) && order.includes('groq'),
    ollama: order.includes('ollama'),
    models: {
      groq: order.includes('groq') ? GROQ_MODEL : null,
      ollama: order.includes('ollama') ? OLLAMA_MODEL : null
    }
  };
}

async function requestPriority(provider, messages, timeoutMs) {
  const groq = provider === 'groq';
  const reasoning = groq && /gpt-oss/i.test(GROQ_MODEL);
  const url = groq ? 'https://api.groq.com/openai/v1/chat/completions' : OLLAMA_URL + '/api/chat';
  const body = groq
    ? { model: GROQ_MODEL, messages, temperature: 0, max_completion_tokens: reasoning ? 256 : 16,
        ...(reasoning ? { reasoning_effort: 'low' } : {}) }
    : { model: OLLAMA_MODEL, messages, stream: false, options: { temperature: 0, num_predict: 16 } };
  try {
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', ...(groq ? { Authorization: `Bearer ${GROQ_KEY}` } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    const data = await response.json();
    const output = groq ? data?.choices?.[0]?.message?.content : data?.message?.content;
    const digit = typeof output === 'string' ? output.trim() : '';
    return digit === '2' || digit === '3' ? Number(digit) : null;
  } catch {
    return null;
  }
}

/** Called only with the published question and fixed vetted guidance. */
export async function rankGuide({ question, steps }) {
  const order = providerOrder();
  if (!order.length || active >= 2) return null;
  const messages = [
    { role: 'system', content: 'The first safety action is fixed. Choose the more useful secondary step. Respond with the single digit 2 or 3.' },
    { role: 'user', content: `${question}\n1. ${steps[0]}\n2. ${steps[1]}\n3. ${steps[2]}` }
  ];
  const deadline = performance.now() + AI_TIMEOUT_MS;
  active++;
  try {
    for (const provider of order) {
      const remaining = Math.floor(deadline - performance.now());
      if (remaining < 20) break;
      const timeout = provider === 'groq' && order.length > 1 ? Math.floor(remaining * .72) : remaining;
      const priority = await requestPriority(provider, messages, timeout);
      if (priority) return priority;
    }
    return null;
  } finally {
    active--;
  }
}
