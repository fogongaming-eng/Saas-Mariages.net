/** Appel LLM minimaliste (Ollama local en priorite). Retourne null si indisponible. */

export async function askLLM(prompt: string): Promise<string | null> {
  const host = process.env.OLLAMA_HOST || 'http://localhost:11434';
  const model = process.env.OLLAMA_MODEL || 'llama3.2';
  try {
    const res = await fetch(`${host}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt, stream: false }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { response?: string };
    return json.response ?? null;
  } catch {
    return null;
  }
}
