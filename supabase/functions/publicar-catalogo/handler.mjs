const REPOSITORY = "cbazan-dev/javysuplementos";
const WORKFLOW = "regenerar-catalogo.yml";
const API = `https://api.github.com/repos/${REPOSITORY}`;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

// Las dependencias inyectadas permiten probar todo el recorrido con respuestas
// ficticias. Las únicas peticiones a Supabase son GET de usuario y perfil.
export function createCatalogHandler({ env, fetch: request = globalThis.fetch }) {
  return async function handle(req) {
    const origin = req.headers.get("origin") || "";
    const allowed = /^https:\/\/(www\.)?javysuplementos\.com$/.test(origin)
      || /^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin)
      || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    const headers = {
      "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin",
      "Access-Control-Allow-Origin": allowed ? origin : "",
      "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    };
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
    const authorization = req.headers.get("authorization") || "";
    if (!/^Bearer \S+$/.test(authorization)) return json({ error: "Falta una sesión válida." }, 401);
    const supabase = env("SUPABASE_URL");
    const publicKey = env("SUPABASE_ANON_KEY");
    const githubToken = env("CATALOG_GITHUB_TOKEN");
    if (!supabase || !publicKey || !githubToken) {
      return json({ error: "La publicación automática todavía no está configurada." }, 503);
    }
    try {
      const readHeaders = { Authorization: authorization, apikey: publicKey };
      const userResponse = await request(`${supabase}/auth/v1/user`, {
        headers: readHeaders, signal: AbortSignal.timeout(15000),
      });
      if (!userResponse.ok) return json({ error: "La sesión caducó. Vuelve a iniciar sesión." }, 401);
      const user = await userResponse.json();
      if (!UUID.test(user.id || "")) return json({ error: "Sesión inválida." }, 401);
      const profileResponse = await request(`${supabase}/rest/v1/admin_profiles?select=role,is_active&user_id=eq.${user.id}`, {
        headers: readHeaders, signal: AbortSignal.timeout(15000),
      });
      if (!profileResponse.ok) return json({ error: "No se pudo consultar el permiso de publicación." }, 502);
      const profiles = await profileResponse.json();
      const profile = Array.isArray(profiles) && profiles.length === 1 ? profiles[0] : null;
      if (!profile?.is_active || !["admin", "editor"].includes(profile.role)) {
        return json({ error: "Tu usuario no tiene permiso para publicar el catálogo." }, 403);
      }

      const body = await req.json().catch(() => null);
      if (!body || !["start", "status"].includes(body.action) || !UUID.test(body.request_id || "")) {
        return json({ error: "Solicitud de publicación inválida." }, 400);
      }
      async function github(path, options = {}) {
        const response = await request(API + path, {
          ...options,
          headers: { Authorization: `Bearer ${githubToken}`, Accept: "application/vnd.github+json",
            "X-GitHub-Api-Version": "2026-03-10", "Content-Type": "application/json" },
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) throw new Error(`GitHub rechazó la solicitud (HTTP ${response.status}).`);
        return response.status === 204 ? null : response.json();
      }
      const workflow = await github(`/actions/workflows/${WORKFLOW}`);
      if (workflow.state !== "active") return json({ error: "La publicación está pausada en GitHub." }, 503);
      let runId = body.run_id;
      if (runId != null && !/^[1-9]\d{0,19}$/.test(String(runId))) {
        return json({ error: "Referencia de publicación inválida." }, 400);
      }
      // Una respuesta perdida se reconcilia con la referencia estable del panel.
      if (!runId) {
        const list = await github(`/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&branch=main&per_page=100`);
        const existing = list.workflow_runs?.find(run => run.display_title === `Catálogo · ${body.request_id}`);
        runId = existing?.id;
      }
      if (body.action === "start" && !runId) {
        if (body.product_id && !UUID.test(body.product_id)) return json({ error: "Referencia de producto inválida." }, 400);
        const started = await github(`/actions/workflows/${WORKFLOW}/dispatches`, {
          method: "POST", body: JSON.stringify({ ref: "main", inputs: {
            request_id: body.request_id, product_id: body.product_id || "",
          } }),
        });
        runId = started?.workflow_run_id;
      }
      if (!runId) return json({ request_id: body.request_id, status: "queued", run_id: null });
      const run = await github(`/actions/runs/${runId}`);
      if (run.workflow_id !== workflow.id || run.head_branch !== "main"
        || run.display_title !== `Catálogo · ${body.request_id}`) {
        return json({ error: "La ejecución no corresponde a esta solicitud." }, 400);
      }
      let unchanged = false;
      if (run.status === "completed" && run.conclusion === "success") {
        const jobs = await github(`/actions/runs/${runId}/jobs?per_page=100`);
        const deploy = jobs.jobs?.find(job => job.name === "deploy");
        if (!deploy || !["success", "skipped"].includes(deploy.conclusion)) {
          return json({ error: "No se pudo confirmar el resultado del despliegue." }, 502);
        }
        unchanged = deploy.conclusion === "skipped";
      }
      return json({ request_id: body.request_id, run_id: String(runId), status: run.status,
        conclusion: run.conclusion, unchanged,
        url: `https://github.com/${REPOSITORY}/actions/runs/${runId}` });
    } catch (error) {
      const message = error instanceof Error && error.message.startsWith("GitHub rechazó")
        ? error.message : "No se pudo confirmar la publicación. Puedes reintentar sin guardar otra vez el producto.";
      return json({ error: message }, 502);
    }
  };
}
