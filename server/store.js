// Общее хранилище семей для сервера синхронизации и Telegram-бота
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function familyFile(id) {
  const safe = String(id).replace(/[^a-zA-Z0-9_-]/g, "_");
  return path.join(DATA_DIR, safe + ".json");
}

function loadFamily(id) {
  try {
    const raw = fs.readFileSync(familyFile(id), "utf8");
    const state = JSON.parse(raw);
    return {
      subs: Array.isArray(state.subs) ? state.subs : [],
      settings: state.settings && typeof state.settings === "object" ? state.settings : {},
    };
  } catch {
    return { subs: [], settings: {} };
  }
}

function saveFamily(id, state) {
  const file = familyFile(id);
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

function mergeSettings(local, remote) {
  const out = {};
  const keys = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);
  for (const k of keys) {
    const lv = local ? local[k] : undefined;
    const rv = remote ? remote[k] : undefined;
    if (lv !== undefined && rv !== undefined) {
      const lo = lv !== null && typeof lv === "object" && !Array.isArray(lv);
      const ro = rv !== null && typeof rv === "object" && !Array.isArray(rv);
      if (lo && ro) {
        out[k] = { ...lv, ...rv };
      } else {
        out[k] = (local.updatedAt || 0) >= (remote.updatedAt || 0) ? lv : rv;
      }
    } else {
      out[k] = lv !== undefined ? lv : rv;
    }
  }
  return out;
}

function mergeState(local, remote) {
  const byId = new Map();
  const collect = (arr, ts) => {
    for (const s of arr || []) {
      if (!s || typeof s !== "object" || !s.id) continue;
      const existing = byId.get(s.id);
      const incoming = { ...s, updatedAt: s.updatedAt || 0 };
      if (!existing) byId.set(s.id, incoming);
      else if ((incoming.updatedAt || 0) >= (existing.updatedAt || 0)) byId.set(s.id, incoming);
    }
  };
  collect(local.subs);
  collect(remote.subs);
  return {
    subs: [...byId.values()],
    settings: mergeSettings(local.settings, remote.settings),
    updatedAt: Math.max(local.updatedAt || 0, remote.updatedAt || 0),
  };
}

module.exports = { DATA_DIR, familyFile, loadFamily, saveFamily, mergeSettings, mergeState };
