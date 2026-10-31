import { Context } from '@temporalio/activity';
import fs from 'node:fs';
import path from 'node:path';

function readEnvLocal(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), '.env.local'), 'utf-8');
    for (const line of raw.split('\n')) {
      const t = line.trim();
      const i = t.indexOf('=');
      if (i > 0) out[t.slice(0, i).trim()] = t.slice(i + 1).trim().split('"').join('').split("'").join('');
    }
  } catch {}
  return out;
}

async function sleepWithHeartbeat(ms: number) {
  const ctx = Context.current();
  let left = ms;
  while (left > 0) {
    ctx.heartbeat();
    const step = Math.min(left, 15000);
    await new Promise((r) => setTimeout(r, step));
    left -= step;
  }
}

export async function callLLM(sysPrompt: string, userPrompt: string, signal: AbortSignal): Promise<string> {
  const env = readEnvLocal();
  const key = env.GROQ_API_KEY || process.env.GROQ_API_KEY || '';
  const model = env.GROQ_MODEL || process.env.GROQ_MODEL || '';
  const provider = env.LLM_PROVIDER || process.env.LLM_PROVIDER || (key && model ? 'groq' : 'ollama');

  if (provider === 'groq') {
    if (!key || !model) throw new Error('GROQ_API_KEY ou GROQ_MODEL manquant dans .env.local');
    const body: any = {
      model,
      messages: [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.1,
      max_tokens: 12000
    };
    if (model.indexOf('gpt-oss') >= 0) body.reasoning_effort = 'low';

    for (let attempt = 1; attempt <= 4; attempt++) {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        signal,
        body: JSON.stringify(body)
      });
      if (res.status === 429) {
        const waitSec = Number(res.headers.get('retry-after') || '20');
        if (waitSec > 120) throw new Error('Quota Groq atteint (retry-after=' + waitSec + 's). Reessayer plus tard.');
        await sleepWithHeartbeat((waitSec + 2) * 1000);
        continue;
      }
      if (!res.ok) throw new Error('Groq HTTP ' + res.status + ' : ' + (await res.text()).slice(0, 400));
      const data: any = await res.json();
      const choice = data.choices && data.choices[0];
      if (choice && choice.finish_reason === 'length') {
        throw new Error('Sortie tronquee par Groq (finish_reason=length).');
      }
      console.log('[LLM] groq ->', data.model);
      return (choice && choice.message && choice.message.content) || '';
    }
    throw new Error('Groq : trop de reponses 429 consecutives.');
  }

  const res = await fetch('http://localhost:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      model: 'qwen2.5-coder:7b',
      messages: [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: userPrompt }
      ],
      stream: false,
      options: { num_ctx: 16384, num_predict: 8192, temperature: 0.1 }
    })
  });
  if (!res.ok) throw new Error('Ollama HTTP ' + res.status);
  const data: any = await res.json();
  if (data.done_reason === 'length') throw new Error('Sortie tronquee par Ollama (done_reason=length).');
  console.log('[LLM] ollama ->', data.model);
  return data.message?.content ?? '';
}
