const http = require("http");
const { familyFile, loadFamily, saveFamily, mergeState } = require("./store");

const PORT = process.env.PORT || 3001;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 10 * 1024 * 1024) reject(new Error("too large"));
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function newCode() {
  let out = "";
  for (let i = 0; i < 6; i++) out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return out;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const send = (code, obj) => {
    res.writeHead(code, {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end(JSON.stringify(obj));
  };

  if (req.method === "OPTIONS") return send(200, { ok: true });

  if (req.method === "GET" && url.pathname === "/api/health") {
    return send(200, { ok: true, service: "subtrack-sync", time: Date.now() });
  }

  if (req.method === "GET" && url.pathname === "/api/family") {
    const id = url.searchParams.get("id") || url.searchParams.get("familyId") || "default";
    return send(200, { ok: true, familyId: id, ...loadFamily(id) });
  }

  if (req.method === "GET" && url.pathname === "/api/bot-code") {
    const id = url.searchParams.get("id") || url.searchParams.get("familyId") || "default";
    const fam = loadFamily(id);
    let code = fam.settings && fam.settings.botCode;
    if (!code) {
      code = newCode();
      fam.settings = { ...(fam.settings || {}), botCode: code };
      saveFamily(id, fam);
    }
    return send(200, { ok: true, familyId: id, code });
  }

  if (req.method === "POST" && url.pathname === "/api/sync") {
    try {
      const body = JSON.parse((await readBody(req)) || "{}");
      const id = body.familyId || "default";
      const remote = loadFamily(id);
      const local = {
        subs: Array.isArray(body.subs) ? body.subs : [],
        settings: body.settings || {},
        updatedAt: body.updatedAt || 0,
      };
      const merged = mergeState(local, remote);
      saveFamily(id, merged);
      return send(200, { ok: true, ...merged, serverTime: Date.now() });
    } catch (e) {
      return send(400, { ok: false, error: String((e && e.message) || e) });
    }
  }

  if (req.method === "DELETE" && url.pathname === "/api/family") {
    const id = url.searchParams.get("id") || url.searchParams.get("familyId") || "default";
    try {
      fsUnlinkSafe(id);
    } catch {}
    return send(200, { ok: true });
  }

  send(404, { ok: false, error: "not found" });
});

function fsUnlinkSafe(id) {
  try {
    require("fs").unlinkSync(familyFile(id));
  } catch {
    /* файла нет — это ок */
  }
}

server.listen(PORT, () => {
  console.log(`Sync server on http://localhost:${PORT}`);
});
