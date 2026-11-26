// Copilot endpoint (Vercel serverless function). Stub until the copilot step:
// the real version calls Gemini with function calling; the key stays server-side (GEMINI_API_KEY), never in the browser.
import type { VercelRequest, VercelResponse } from '@vercel/node';

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'method not allowed' });
  }
  return res.status(501).json({
    error: 'copilot not configured',
    detail: 'The AI copilot is not implemented yet in this build. Everything else in the app works without it.',
  });
}
