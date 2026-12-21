/* =========================================================================
   Cloudflare Pages middleware – one deployment, two addresses:

   • Admin address  → admin panel at "/"
       any host starting with "admin." / "admin-"  (e.g. admin.exampletours.com,
       or the branch alias admin.example.com), or a host listed
       in the Pages env var ADMIN_HOSTS (comma separated).
     Set the Pages env var SITE_URL to the customer address the admin previews
     (e.g. https://example.com, or a branch preview URL).
   • Every other host → customer homepage; admin files answer 404, so
     customers can neither see nor open the admin panel.
   Internal files (database scripts, server code, docs) are never served.
   ========================================================================= */
const ADMIN_ONLY = [/^\/admin(\.html)?\/?$/, /^\/js\/admin(-extra)?\.js$/, /^\/js\/vendor-skills\//, /^\/js\/email-defaults\.js$/, /^\/assets\/img\/logo-admin\.png$/];
const NEVER = [/^\/supabase\//, /^\/scripts\//, /^\/functions\//, /^\/\.git/, /^\/README\.md$/i, /\.docx$/i, /^\/emails\//];

const notFound = () => new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } });

export async function onRequest({ request, next, env }) {
  const url = new URL(request.url);
  const path = decodeURIComponent(url.pathname);
  if (NEVER.some((re) => re.test(path))) return notFound();

  const extra = String(env.ADMIN_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  const host = url.hostname.toLowerCase();
  const isAdminHost = /^admin[.-]/.test(host) || extra.includes(host);

  if (!isAdminHost) return ADMIN_ONLY.some((re) => re.test(path)) ? notFound() : next();

  // admin host: which customer homepage to preview (Pages env var SITE_URL, per environment)
  if (path === '/__site.json') return Response.json({ siteUrl: env.SITE_URL || '' }, { headers: { 'Cache-Control': 'no-store' } });
  // admin host: "/" (and /admin) show the admin panel
  const res = (path === '/' || path === '/index.html' || /^\/admin(\.html)?\/?$/.test(path))
    ? await env.ASSETS.fetch(new Request(new URL('/admin', url), request))
    : await next();
  const out = new Response(res.body, res);
  out.headers.set('X-Robots-Tag', 'noindex, nofollow');
  out.headers.set('X-Frame-Options', 'DENY');
  return out;
}
