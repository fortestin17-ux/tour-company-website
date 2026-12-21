// CORS + JSON helpers shared by every function.
// '*' is safe here: requests authenticate with a bearer token, never cookies, and the site is
// served from several hosts (customer domain, admin host, Cloudflare branch previews, localhost).
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

/** An error whose `code` is safe to show the customer (the site maps it to a translated message). */
export class PublicError extends Error {
  code: string;
  status: number;
  constructor(code: string, status = 400) { super(code); this.code = code; this.status = status; }
}

export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    try {
      return await fn(req);
    } catch (err) {
      if (err instanceof PublicError) return json({ error: err.code }, err.status);
      console.error(err);
      return json({ error: 'server_error' }, 500);
    }
  };
}
