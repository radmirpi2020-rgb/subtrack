// Telegram-бот «Учёт подписок»: напоминания о списаниях и управление подписками.
// Запуск: BOT_TOKEN=... node server/bot.js
// Команды: /start <код>, /subs, /add, /pause, /resume, /cancel, /stats, /budget, /family, /help
const fs = require("fs");
const path = require("path");
const { DATA_DIR, loadFamily, saveFamily } = require("./store");

const TOKEN = process.env.BOT_TOKEN || "";
const API = `https://api.telegram.org/bot${TOKEN}`;
const BOT_FILE = path.join(DATA_DIR, "bot.json");
const DIGEST_HOUR = Number(process.env.BOT_DIGEST_HOUR || 9);

const FACTOR = { week: 52 / 12, month: 1, quarter: 1 / 3, year: 1 / 12 };
const PERIOD_LABEL = { week: "нед", month: "мес", quarter: "кв", year: "год" };

const HELP = [
  "/start <код> — привязать чат к семье",
  "/subs — список подписок",
  "/add Имя | 299 | месяц | музыка — добавить",
  "/pause Имя — приостановить",
  "/resume Имя — возобновить",
  "/cancel Имя — удалить подписку",
  "/stats — расходы и бюджет",
  "/budget 5000 — месячный лимит",
  "/family — текущая семья",
  "/help — эта справка",
].join("\n");

// ---------- даты ----------
const toISO = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};
const parseISO = (s) => {
  const [y, m, d] = String(s).split("-").map(Number);
  return new Date(y || 0, (m || 1) - 1, d || 1);
};
const todayStart = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const nextDateAfter = (date, period) => {
  const d = new Date(date);
  if (period === "week") d.setDate(d.getDate() + 7);
  else if (period === "month") d.setMonth(d.getMonth() + 1);
  else if (period === "quarter") d.setMonth(d.getMonth() + 3);
  else d.setFullYear(d.getFullYear() + 1);
  return d;
};
function subNextDate(s) {
  const raw = s.nextDate || s.next_date || s.nextdate || "";
  if (!raw) return null;
  let base = parseISO(raw);
  const now = todayStart();
  let guard = 0;
  while (base < now && guard++ < 400) base = nextDateAfter(base, s.period);
  return base;
}
const daysUntil = (d) => Math.round((d - todayStart()) / 86400000);

// ---------- деньги ----------
function monthlySpend(subs) {
  const map = new Map();
  for (const s of subs || []) {
    if (s.status === "cancelled") continue;
    const v = Number(s.price || 0) * (FACTOR[s.period] || 1);
    if (v <= 0) continue;
    const cur = s.currency || "₽";
    map.set(cur, (map.get(cur) || 0) + v);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}
const fmt = (v, c) => `${Number(v).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ${c}`;
function budgetLine(settings, spendMap) {
  const budget = Number(settings.monthlyBudget || 0);
  if (!budget || !spendMap.length) return "";
  const cur = settings.defaultCurrency || spendMap[0][0];
  const spent = spendMap.find(([c]) => c === cur);
  if (!spent) return "";
  const pct = Math.round((spent[1] / budget) * 100);
  if (spent[1] > budget) return `⚠️ Превышение бюджета: потрачено ${fmt(spent[1], cur)} из ${fmt(budget, cur)} (+${pct - 100}%)`;
  return `Бюджет: ${fmt(spent[1], cur)} из ${fmt(budget, cur)} (${pct}%)`;
}

// ---------- поиск ----------
function findSub(subs, name) {
  const q = String(name).trim().toLowerCase();
  return (subs || []).find((s) => String(s.name || "").toLowerCase().includes(q));
}

// ---------- хранилище бота ----------
function loadBot() {
  try {
    return JSON.parse(fs.readFileSync(BOT_FILE, "utf8"));
  } catch {
    return { chats: {} };
  }
}
function saveBot(b) {
  const tmp = BOT_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(b, null, 2), "utf8");
  fs.renameSync(tmp, BOT_FILE);
}

// ---------- команды (чистая логика, тестируется без сети) ----------
function parseAdd(text) {
  const parts = String(text).split("|").map((p) => p.trim());
  if (!parts[0]) return null;
  const price = parseFloat((parts[1] || "").replace(",", "."));
  if (!Number.isFinite(price) || price <= 0) return null;
  const periodMap = { "нед": "week", "неделя": "week", "мес": "month", "месяц": "month", "кв": "quarter", "квартал": "quarter", "год": "year" };
  let period = "month";
  const pRaw = String(parts[2] || "").toLowerCase();
  for (const [k, v] of Object.entries(periodMap)) if (pRaw === k) period = v;
  let category = "other";
  const catRaw = String(parts[3] || "").toLowerCase();
  if (catRaw) category = catRaw;
  return { name: parts[0].slice(0, 60), price, period, category };
}

function buildSubsList(subs) {
  if (!subs || !subs.length) return "Подписок пока нет.";
  const rows = subs
    .map((s) => {
      const nd = subNextDate(s);
      const when = nd ? toISO(nd) : "—";
      const st = s.status === "paused" ? "⏸ " : s.status === "cancelled" ? "✖ " : "";
      return `${st}• ${s.name} — ${fmt(s.price, s.currency)}/${PERIOD_LABEL[s.period] || "мес"} · след. списание ${when}`;
    })
    .join("\n");
  const total = monthlySpend(subs);
  return `📋 Подписки:\n${rows}\n\n💰 В месяц: ${total.map(([c, v]) => fmt(v, c)).join(" · ")}`;
}

function buildStats(subs, settings) {
  const spend = monthlySpend(subs);
  const act = (subs || []).filter((s) => s.status === "active");
  const upcoming = act
    .map((s) => ({ s, d: subNextDate(s) }))
    .filter((x) => x.d)
    .sort((a, b) => a.d - b.d)
    .slice(0, 5);
  const bud = budgetLine(settings, spend);
  let out = `💰 В месяц: ${spend.map(([c, v]) => fmt(v, c)).join(" · ") || "0 ₽"}\n📅 Активных: ${act.length} · приостановлено: ${(subs || []).filter((s) => s.status === "paused").length}`;
  if (bud) out += `\n${bud}`;
  if (upcoming.length) {
    out += "\n\nБлижайшие списания:";
    for (const { s, d } of upcoming) {
      const diff = daysUntil(d);
      const when = diff === 0 ? "сегодня" : diff === 1 ? "завтра" : `через ${diff} дн.`;
      out += `\n• ${s.name} — ${fmt(s.price, s.currency)} · ${when} (${toISO(d)})`;
    }
  }
  return out;
}

function dailyDigest(family, settings) {
  const act = (family.subs || []).filter((s) => s.status === "active");
  const soon = act
    .map((s) => ({ s, d: subNextDate(s) }))
    .filter((x) => x.d && daysUntil(x.d) >= 0 && daysUntil(x.d) <= Number(settings.reminderDays || 3))
    .sort((a, b) => a.d - b.d);
  if (!soon.length) return "";
  const spend = monthlySpend(family.subs);
  const bud = budgetLine(settings, spend);
  let out = `🔔 Сегодня ${new Date().toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}\n\nСкорые списания:`;
  for (const { s, d } of soon) {
    const diff = daysUntil(d);
    const when = diff === 0 ? "сегодня" : diff === 1 ? "завтра" : `через ${diff} дн.`;
    out += `\n• ${s.name} — ${fmt(s.price, s.currency)} · ${when}`;
  }
  if (bud) out += `\n\n${bud}`;
  out += `\n\nПолный список: /subs`;
  return out;
}

// ---------- обработка сообщений ----------
async function processUpdate(update, deps = {}) {
  const {
    loadBot: lb = loadBot,
    saveBot: sb = saveBot,
    send = sendMessage,
    findFamilyByCode: ffbc = findFamilyByCode,
    loadFamily: lf = loadFamily,
    saveFamily: sf = saveFamily,
    linkChat: lc = linkChat,
  } = deps;
  const msg = update.message || update.edited_message;
  if (!msg || !msg.text) return;
  const chatId = String(msg.chat.id);
  const text = String(msg.text).trim();
  const b = lb();
  const [cmd, ...rest] = text.split(/\s+/);
  const arg = rest.join(" ").trim();
  const chat = b.chats[chatId];

  if (cmd === "/start") {
    if (!arg) return send(chatId, `Привет! Я напоминаю о списаниях по подпискам.\n\nПришли /start <код>\nКод семьи — в приложении: Настройки → Telegram-бот.\n\n${HELP}`);
    const famId = ffbc(arg);
    if (!famId) return send(chatId, "Код не найден. Проверь код в приложении: Настройки → Telegram-бот.");
    lc(b, chatId, famId);
    sb(b);
    const fam = lf(famId);
    return send(chatId, `✅ Чат привязан к семье «${famId}».\n\n${buildStats(fam.subs, fam.settings)}\n\nКоманды: /help`);
  }

  if (!chat) return send(chatId, `Чат не привязан к семье. Отправь /start <код>.\nКод — в приложении: Настройки → Telegram-бот.`);

  const family = lf(chat.familyId);
  const settings = family.settings || {};

  if (cmd === "/help") return send(chatId, HELP);
  if (cmd === "/family") return send(chatId, `Семья: ${chat.familyId}`);

  if (cmd === "/subs") return send(chatId, buildSubsList(family.subs));

  if (cmd === "/stats") return send(chatId, buildStats(family.subs, settings));

  if (cmd === "/budget") {
    const n = parseFloat(arg.replace(",", "."));
    if (!Number.isFinite(n) || n < 0) {
      const line = budgetLine(settings, monthlySpend(family.subs));
      return send(chatId, line ? `${line}\n\nЧтобы изменить: /budget <сумма>` : "Бюджет не задан. Задай: /budget <сумма>");
    }
    family.settings = { ...settings, monthlyBudget: n };
    sf(chat.familyId, family);
    return send(chatId, `Бюджет на месяц: ${fmt(n, settings.defaultCurrency || "₽")}`);
  }

  if (cmd === "/add") {
    const parsed = parseAdd(arg);
    if (!parsed) return send(chatId, "Формат: /add Имя | цена | период(мес/кв/год) | категория\nНапример: /add Музыка | 299 | мес | музыка");
    const now = toISO(new Date());
    const id = "bot-" + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    family.subs.push({
      id,
      name: parsed.name,
      price: parsed.price,
      currency: settings.defaultCurrency || "₽",
      period: parsed.period,
      category: parsed.category,
      status: "active",
      member: settings.members && settings.members[0] ? settings.members[0] : "Я",
      nextDate: now,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    sf(chat.familyId, family);
    return send(chatId, `✅ Добавлено: ${parsed.name} — ${fmt(parsed.price, settings.defaultCurrency || "₽")}/${PERIOD_LABEL[parsed.period]}. Ближайшее списание: сегодня.`);
  }

  if (cmd === "/pause" || cmd === "/resume" || cmd === "/cancel") {
    if (!arg) return send(chatId, `Формат: ${cmd} <название>`);
    const s = findSub(family.subs, arg);
    if (!s) return send(chatId, `Подписка «${arg}» не найдена. Список: /subs`);
    if (cmd === "/cancel") {
      family.subs = family.subs.filter((x) => x.id !== s.id);
    } else {
      s.status = cmd === "/pause" ? "paused" : "active";
      s.updatedAt = Date.now();
    }
    sf(chat.familyId, family);
    return send(chatId, cmd === "/cancel" ? `🗑 Удалена: ${s.name}` : `✅ ${s.name}: ${cmd === "/pause" ? "приостановлена" : "возобновлена"}`);
  }

  return send(chatId, "Не понял команду. Справка: /help");
}

// ---------- напоминания ----------
async function runDigests(send) {
  const b = loadBot();
  const now = new Date();
  const todayStr = toISO(now);
  if (now.getHours() !== DIGEST_HOUR) return;
  let changed = false;
  for (const [chatId, chat] of Object.entries(b.chats)) {
    if (chat.digest === todayStr) continue;
    const family = loadFamily(chat.familyId);
    const text = dailyDigest(family, family.settings || {});
    if (!text) continue;
    try {
      await send(chatId, text);
      chat.digest = todayStr;
      changed = true;
    } catch {
      /* сеть недоступна — попробуем в следующий тик */
    }
  }
  if (changed) saveBot(b);
}

// ---------- сеть ----------
async function apiCall(method, payload) {
  const r = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(`${method} HTTP ${r.status}`);
  return r.json();
}

async function sendMessage(chatId, text) {
  if (!TOKEN) throw new Error("BOT_TOKEN not set");
  const res = await apiCall("sendMessage", { chat_id: chatId, text, parse_mode: "HTML" });
  if (!res.ok) throw new Error("telegram error: " + (res.description || ""));
}

// ---------- привязка ----------
function findFamilyByCode(code) {
  const q = String(code || "").trim().toUpperCase();
  if (!q) return null;
  for (const f of fs.readdirSync(DATA_DIR)) {
    if (!f.endsWith(".json") || f === "bot.json") continue;
    const fam = loadFamily(f.slice(0, -5));
    if (fam.settings && String(fam.settings.botCode || "").toUpperCase() === q) return f.slice(0, -5);
  }
  return null;
}

function linkChat(b, chatId, familyId) {
  b.chats[String(chatId)] = { familyId, digest: "" };
}

// ---------- main ----------
async function main() {
  if (!TOKEN) {
    console.log("[bot] BOT_TOKEN не задан — бот выключен. Запуск: BOT_TOKEN=... node server/bot.js");
    return;
  }
  console.log("[bot] Запуск long polling…");
  let offset = 0;
  const deps = { loadBot, saveBot, send: sendMessage, findFamilyByCode, linkChat, applyOps: null };

  const poll = async () => {
    try {
      const data = await apiCall("getUpdates", { offset, timeout: 30, allowed_updates: ["message", "edited_message"] });
      if (data.ok) {
        for (const u of data.result || []) {
          offset = u.update_id + 1;
          try {
            await processUpdate(u, deps);
          } catch (e) {
            console.error("[bot] update error:", e && e.message);
          }
        }
      }
    } catch (e) {
      console.error("[bot] poll error:", e && e.message);
    }
    setTimeout(poll, 1000);
  };

  setInterval(() => {
    runDigests(sendMessage).catch((e) => console.error("[bot] digest error:", e && e.message));
  }, 60 * 1000);
  poll();
}

module.exports = {
  parseAdd,
  monthlySpend,
  fmt,
  budgetLine,
  buildSubsList,
  buildStats,
  dailyDigest,
  processUpdate,
  findFamilyByCode,
  linkChat,
  subNextDate,
  daysUntil,
  addDays,
  todayStart,
  loadBot,
  saveBot,
  HELP,
};

if (require.main === module) {
  main().catch((e) => {
    console.error("[bot] fatal:", e);
    process.exit(1);
  });
}
