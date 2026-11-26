// A scripted stand-in for Gemini, for OFFLINE tests only. Each script step looks at the request (history incl. tool
// results) and returns the model's next content: function calls, or a final text built from the tool results it
// received — so the fake never invents numbers either.
import type { ChatRequest, ChatResponse, GContent, GPart, Transport } from '../loop';

export type Step = (req: ChatRequest) => GPart[] | { error: string; status: number };

export const call = (name: string, args: Record<string, unknown> = {}, id = `call-${name}`): GPart => ({ functionCall: { id, name, args }, thoughtSignature: `sig-${name}` });
export const say = (text: string): GPart => ({ text });

/** The tool results the model received in its latest round, keyed by tool name. */
export function lastResults(req: ChatRequest): Record<string, any> {
  const last = [...req.contents].reverse().find(c => c.role === 'user' && c.parts.some(p => p.functionResponse));
  const out: Record<string, any> = {};
  for (const p of last?.parts ?? []) if (p.functionResponse) out[p.functionResponse.name] = (p.functionResponse.response as { result: unknown }).result;
  return out;
}

export function scripted(steps: Step[]): Transport & { requests: ChatRequest[] } {
  const requests: ChatRequest[] = [];
  let i = 0;
  const t = (async (req: ChatRequest): Promise<ChatResponse> => {
    requests.push(JSON.parse(JSON.stringify(req)));
    const step = steps[Math.min(i, steps.length - 1)];
    i++;
    const out = step(req);
    if (!Array.isArray(out)) return { ok: false, status: out.status, error: out.error };
    const content: GContent = { role: 'model', parts: out };
    return { ok: true, content, model: 'scripted-fake' };
  }) as Transport & { requests: ChatRequest[] };
  t.requests = requests;
  return t;
}
