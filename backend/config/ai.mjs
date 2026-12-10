import dotenv from 'dotenv';

dotenv.config();

const PROVIDER = (process.env.AI_PROVIDER || 'auto').toLowerCase();
const GROQ_KEY = (process.env.GROQ_API_KEY || '').trim();
const GROQ_MODEL = (process.env.GROQ_MODEL || 'openai/gpt-oss-120b').trim();
const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const OLLAMA_MODEL = (process.env.OLLAMA_MODEL || 'llama3.2:3b').trim();
const AI_TIMEOUT_MS = Math.min(
  Math.max(Number(process.env.AI_TIMEOUT_MS) || 22000, 4000),
  60000
);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function providerOrder() {
  if (PROVIDER === 'off') return [];
  if (PROVIDER === 'groq') return GROQ_KEY ? ['groq'] : [];
  if (PROVIDER === 'ollama') return ['ollama'];
  return GROQ_KEY ? ['groq', 'ollama'] : ['ollama'];
}

export function aiStatus() {
  const order = providerOrder();
  return {
    configured: order.length > 0,
    preferred: order[0] || null,
    groq: Boolean(GROQ_KEY),
    ollama: order.includes('ollama'),
    models: {
      groq: GROQ_KEY ? GROQ_MODEL : null,
      ollama: order.includes('ollama') ? OLLAMA_MODEL : null
    }
  };
}

async function callGroq(messages, { maxTokens = 700, temperature = 0.2, timeoutMs = AI_TIMEOUT_MS } = {}) {
  if (!GROQ_KEY) return null;

  const reasoningModel = /gpt-oss/i.test(GROQ_MODEL);

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const body = {
        model: GROQ_MODEL,
        messages,
        temperature,
        max_tokens: reasoningModel ? maxTokens + 300 : maxTokens,
        stream: false
      };
      if (reasoningModel) body.reasoning_effort = 'low';

      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${GROQ_KEY}`
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs)
      });

      if (response.ok) {
        const data = await response.json().catch(() => null);
        const text = data?.choices?.[0]?.message?.content?.trim();
        if (text) return { text, provider: 'groq', model: GROQ_MODEL };
        console.warn(
          `Groq returned no text (finish_reason=${data?.choices?.[0]?.finish_reason || 'unknown'}, tokens=${data?.usage?.completion_tokens || 'unknown'}).`
        );
        return null;
      }

      const retryable = response.status === 429 || response.status >= 500;
      const errorBody = await response.text().catch(() => '');
      console.warn(
        `Groq request failed (${response.status})${retryable && attempt === 1 ? ', retrying once' : ''}: ${errorBody.slice(0, 160)}`
      );
      if (!retryable || attempt === 2) return null;
      await delay(1200);
    } catch (error) {
      console.warn(`Groq request error: ${error.message}`);
      return null;
    }
  }
  return null;
}

async function callOllama(messages, { maxTokens = 700, temperature = 0.2, timeoutMs = AI_TIMEOUT_MS } = {}) {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages,
        stream: false,
        options: { temperature, num_predict: maxTokens }
      }),
      signal: AbortSignal.timeout(timeoutMs)
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      console.warn(`Ollama request failed (${response.status}): ${body.slice(0, 160)}`);
      return null;
    }

    const data = await response.json();
    const text = data?.message?.content?.trim();
    return text ? { text, provider: 'ollama', model: OLLAMA_MODEL } : null;
  } catch (error) {
    console.warn(`Ollama unavailable: ${error.message}`);
    return null;
  }
}

export async function aiComplete(messages, options = {}) {
  for (const provider of providerOrder()) {
    const result =
      provider === 'groq'
        ? await callGroq(messages, options)
        : await callOllama(messages, options);
    if (result) return result;
  }
  return null;
}
