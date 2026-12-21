import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2.45.4';
import { PublicError } from './http.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

/** Service-role client: bypasses row-level security. Server-side only. */
export const admin: SupabaseClient = createClient(URL_, SERVICE, { auth: { persistSession: false } });

/** The signed-in caller (from the browser's Authorization header), or a 401. */
export async function requireUser(req: Request): Promise<{ user: User; client: SupabaseClient }> {
  const authHeader = req.headers.get('Authorization') ?? '';
  const client = createClient(URL_, ANON, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new PublicError('login_required', 401);
  return { user: data.user, client };
}

/** Caller must be allowed to use one of these admin tabs (admin → Staff permissions). */
export async function requireTab(req: Request, ...tabs: string[]) {
  const ctx = await requireUser(req);
  for (const tab of tabs) {
    const { data } = await ctx.client.rpc('tour_can', { p_tab: tab });
    if (data === true) return ctx;
  }
  throw new PublicError('forbidden', 403);
}

export async function requireAdmin(req: Request) {
  const ctx = await requireUser(req);
  const { data, error } = await ctx.client.rpc('tour_is_admin');
  if (error || data !== true) throw new PublicError('forbidden', 403);
  return ctx;
}

// deno-lint-ignore no-explicit-any
export type SiteConfig = Record<string, any>;
export async function loadConfig(): Promise<SiteConfig> {
  const { data, error } = await admin.from('tour_site_config').select('data').eq('id', 1).maybeSingle();
  if (error) throw error;
  return (data?.data ?? {}) as SiteConfig;
}
