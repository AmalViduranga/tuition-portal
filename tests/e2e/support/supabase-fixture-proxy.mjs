// Local test proxy in front of a disposable Supabase stack (never production).
//
// Every request is forwarded unchanged to SUPABASE_UPSTREAM, except the two read-only
// queries made by lib/server/public-content.ts while a homepage test has set a scenario:
//   GET /rest/v1/site_settings?...&key=in.(current_lesson_…)
//   GET /rest/v1/class_groups?select=id,name,description,is_active&is_active=eq.true…
// Because the app's server render and its /api/public/site-content refresh both go
// through this loader, the server HTML and the browser updates see the same data.
//
// Control endpoint (127.0.0.1 only):
//   PUT  /__e2e/public-content  {"mode":"ready","settings":[...],"classes":[...]}
//   PUT  /__e2e/public-content  {"mode":"error"}   -> both queries return HTTP 500
//   PUT  /__e2e/public-content  {"mode":"off"}     -> pure pass-through
//   GET  /__e2e/health
import http from "node:http";

const PORT = Number(process.env.FIXTURE_PROXY_PORT || 54400);
const UPSTREAM = new URL(process.env.SUPABASE_UPSTREAM || "http://127.0.0.1:54321");

let scenario = { mode: "off", settings: [], classes: [] };

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(data),
    "access-control-allow-origin": "*",
  });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function parseInList(value) {
  // key=in.(a,b,"c d")
  const m = /^in\.\((.*)\)$/.exec(value || "");
  if (!m) return null;
  return m[1].split(",").map((s) => s.trim().replace(/^"|"$/g, ""));
}

function fixtureResponse(req, url) {
  if (scenario.mode === "off" || req.method !== "GET") return null;

  if (url.pathname === "/rest/v1/site_settings") {
    const keys = parseInList(url.searchParams.get("key"));
    if (!keys || !keys.some((k) => k.startsWith("current_lesson"))) return null;
    if (scenario.mode === "error") return { status: 500, body: { message: "fixture error", code: "XX000" } };
    return { status: 200, body: scenario.settings.filter((row) => keys.includes(row.key)) };
  }

  if (url.pathname === "/rest/v1/class_groups") {
    const select = (url.searchParams.get("select") || "").replace(/\s/g, "");
    if (select !== "id,name,description,is_active" || url.searchParams.get("is_active") !== "eq.true") return null;
    if (scenario.mode === "error") return { status: 500, body: { message: "fixture error", code: "XX000" } };
    const rows = scenario.classes
      .filter((row) => row.is_active !== false)
      .sort((a, b) => a.name.localeCompare(b.name));
    return { status: 200, body: rows };
  }

  return null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === "/__e2e/health") return sendJson(res, 200, { ok: true, mode: scenario.mode });

  if (url.pathname === "/__e2e/public-content") {
    if (req.method !== "PUT") return sendJson(res, 405, { error: "PUT only" });
    try {
      const next = JSON.parse((await readBody(req)) || "{}");
      if (!["ready", "error", "off"].includes(next.mode)) return sendJson(res, 400, { error: "bad mode" });
      scenario = { mode: next.mode, settings: next.settings || [], classes: next.classes || [] };
      return sendJson(res, 200, { ok: true, mode: scenario.mode });
    } catch {
      return sendJson(res, 400, { error: "bad json" });
    }
  }

  const fixture = fixtureResponse(req, url);
  if (fixture) return sendJson(res, fixture.status, fixture.body);

  // Transparent pass-through to the local Supabase gateway.
  const upstreamReq = http.request(
    {
      protocol: UPSTREAM.protocol,
      hostname: UPSTREAM.hostname,
      port: UPSTREAM.port,
      method: req.method,
      path: req.url,
      headers: { ...req.headers, host: UPSTREAM.host },
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    },
  );
  upstreamReq.on("error", () => {
    if (!res.headersSent) sendJson(res, 502, { message: "upstream unavailable" });
    else res.end();
  });
  req.pipe(upstreamReq);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`fixture proxy listening on 127.0.0.1:${PORT} -> ${UPSTREAM.href}`);
});
