// Юнит-тесты ядра Telegram-бота: node server/test_bot.js
const assert = require("assert");
const bot = require("./bot");

let failures = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log("PASS:", name);
  } catch (e) {
    failures++;
    console.log("FAIL:", name, "-", e.message);
  }
}
const all = [];
const t = (name, fn) => all.push(check(name, fn));

// --- parseAdd ---
t("parseAdd полный формат", () => {
  const p = bot.parseAdd("Музыка | 299 | мес | музыка");
  assert.deepStrictEqual(p, { name: "Музыка", price: 299, period: "month", category: "музыка" });
});
t("parseAdd квартал с запятой в цене", () => {
  const p = bot.parseAdd("Игра | 499,50 | квартал | игры");
  assert.strictEqual(p.price, 499.5);
  assert.strictEqual(p.period, "quarter");
});
t("parseAdd без цены = null", () => {
  assert.strictEqual(bot.parseAdd("Без цены"), null);
});

// --- деньги ---
const subs = [
  { id: "a", name: "Музыка", price: 299, currency: "₽", period: "month", status: "active" },
  { id: "b", name: "Облако", price: 1200, currency: "₽", period: "year", status: "active" },
  { id: "c", name: "Игра", price: 499, currency: "₽", period: "quarter", status: "paused" },
  { id: "d", name: "Фильмы", price: 9.99, currency: "$", period: "month", status: "active" },
];
t("monthlySpend: месячные эквиваленты (как в web: paused считаются)", () => {
  const m = bot.monthlySpend(subs);
  const rub = m.find(([c]) => c === "₽");
  const expected = 299 + 1200 / 12 + 499 / 3;
  assert.ok(Math.abs(rub[1] - expected) < 0.01, `₽ = ${expected}, got ${rub[1]}`);
  assert.ok(Math.abs(m.find(([c]) => c === "$")[1] - 9.99) < 0.001);
});
t("monthlySpend: cancelled не считается", () => {
  const m = bot.monthlySpend([{ id: "x", price: 100, period: "month", status: "cancelled", currency: "₽" }]);
  assert.deepStrictEqual(m, []);
});

// --- бюджет ---
const digits = (s) => String(s).replace(/[\s\u00A0\u202F]/g, "");
t("budgetLine в пределах", () => {
  const line = bot.budgetLine({ monthlyBudget: 5000, defaultCurrency: "₽" }, [["₽", 1000]]);
  assert.ok(digits(line).includes("1000") && digits(line).includes("5000") && line.includes("20%"));
});
t("budgetLine превышение", () => {
  const line = bot.budgetLine({ monthlyBudget: 5000, defaultCurrency: "₽" }, [["₽", 6200]]);
  assert.ok(digits(line).includes("6200") && line.includes("Превышение") && line.includes("+24%"), line);
});
t("budgetLine без лимита = ''", () => {
  assert.strictEqual(bot.budgetLine({}, [["₽", 100]]), "");
});

// --- дайджест ---
const isoDay = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const digSubs = [
  { id: "n1", name: "Музыка", price: 299, currency: "₽", period: "month", status: "active", nextDate: isoDay(bot.todayStart()) },
  { id: "n2", name: "Далеко", price: 100, currency: "₽", period: "month", status: "active", nextDate: isoDay(bot.addDays(bot.todayStart(), 20)) },
];
t("dailyDigest: только ближайшие", () => {
  const txt = bot.dailyDigest({ subs: digSubs }, { reminderDays: 3 });
  assert.ok(txt.includes("Музыка"));
  assert.ok(!txt.includes("Далеко"));
});
t("dailyDigest: ничего ближайшего = ''", () => {
  assert.strictEqual(bot.dailyDigest({ subs: [digSubs[1]] }, { reminderDays: 3 }), "");
});

// --- процесс сообщений (фейковые хранилища) ---
function makeCtx() {
  const families = {};
  const botStore = { chats: {} };
  const sent = [];
  const deps = {
    loadBot: () => botStore,
    saveBot: (b) => Object.assign(botStore, b),
    loadFamily: (id) => families[id] || { subs: [], settings: {} },
    saveFamily: (id, fam) => { families[id] = JSON.parse(JSON.stringify(fam)); },
    send: (chatId, text) => sent.push({ chatId, text }),
    findFamilyByCode: (code) => (String(code).toUpperCase() === "ABC123" ? "fam1" : null),
    linkChat: bot.linkChat,
    applyOps: null,
  };
  return { families, botStore, sent, deps };
}
const upd = (chatId, text) => ({ message: { chat: { id: chatId }, text } });
const link = async (ctx, chatId = 7) => {
  await bot.processUpdate(upd(chatId, "/start abc123"), ctx.deps);
  ctx.sent.length = 0;
};

t("processUpdate: /start без кода", async () => {
  const { deps, sent } = makeCtx();
  await bot.processUpdate(upd(1, "/start"), deps);
  assert.ok(sent[0].text.includes("/start <код>"));
});
t("processUpdate: /start с неверным кодом", async () => {
  const { deps, sent } = makeCtx();
  await bot.processUpdate(upd(1, "/start XX999"), deps);
  assert.ok(sent[0].text.includes("Код не найден"));
});
t("processUpdate: /start привязка + статистика", async () => {
  const ctx = makeCtx();
  ctx.families["fam1"] = { subs: digSubs.slice(0, 1), settings: { defaultCurrency: "₽", reminderDays: 3 } };
  await bot.processUpdate(upd(7, "/start abc123"), ctx.deps);
  assert.ok(ctx.botStore.chats["7"].familyId === "fam1", "чат привязан");
  assert.ok(ctx.sent[0].text.includes("fam1") && ctx.sent[0].text.includes("Музыка"));
});
t("processUpdate: команда без привязки", async () => {
  const { deps, sent } = makeCtx();
  await bot.processUpdate(upd(2, "/subs"), deps);
  assert.ok(sent[0].text.includes("не привязан"));
});
t("processUpdate: /add добавляет", async () => {
  const ctx = makeCtx();
  ctx.families["fam1"] = { subs: [], settings: { defaultCurrency: "₽", members: ["Я"] } };
  await link(ctx);
  await bot.processUpdate(upd(7, "/add Кино | 399 | мес | видео"), ctx.deps);
  const f = ctx.families["fam1"];
  assert.strictEqual(f.subs.length, 1);
  assert.strictEqual(f.subs[0].name, "Кино");
  assert.strictEqual(f.subs[0].price, 399);
  assert.ok(ctx.sent[0].text.includes("Добавлено: Кино"));
});
t("processUpdate: /pause и /resume", async () => {
  const ctx = makeCtx();
  ctx.families["fam1"] = { subs: JSON.parse(JSON.stringify(digSubs)), settings: {} };
  await link(ctx);
  await bot.processUpdate(upd(7, "/pause музыка"), ctx.deps);
  assert.strictEqual(ctx.families["fam1"].subs[0].status, "paused");
  await bot.processUpdate(upd(7, "/resume музыка"), ctx.deps);
  assert.strictEqual(ctx.families["fam1"].subs[0].status, "active");
});
t("processUpdate: /cancel удаляет", async () => {
  const ctx = makeCtx();
  ctx.families["fam1"] = { subs: JSON.parse(JSON.stringify(digSubs)), settings: {} };
  await link(ctx);
  await bot.processUpdate(upd(7, "/cancel музыка"), ctx.deps);
  assert.strictEqual(ctx.families["fam1"].subs.length, 1);
});
t("processUpdate: /budget задаёт лимит", async () => {
  const ctx = makeCtx();
  ctx.families["fam1"] = { subs: [], settings: { defaultCurrency: "₽" } };
  await link(ctx);
  await bot.processUpdate(upd(7, "/budget 5000"), ctx.deps);
  assert.strictEqual(ctx.families["fam1"].settings.monthlyBudget, 5000);
  assert.ok(digits(ctx.sent[0].text).includes("5000"));
});
t("processUpdate: /stats показывает превышение", async () => {
  const ctx = makeCtx();
  ctx.families["fam1"] = { subs: digSubs.slice(0, 1), settings: { monthlyBudget: 200, defaultCurrency: "₽" } };
  await link(ctx);
  await bot.processUpdate(upd(7, "/stats"), ctx.deps);
  assert.ok(ctx.sent[0].text.includes("Превышение"), ctx.sent[0].text);
});
t("processUpdate: неизвестная команда", async () => {
  const ctx = makeCtx();
  ctx.families["fam1"] = { subs: [], settings: {} };
  await link(ctx);
  await bot.processUpdate(upd(7, "/xyz"), ctx.deps);
  assert.ok(ctx.sent[0].text.includes("/help"));
});

(async () => {
  await Promise.all(all);
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASS");
  process.exit(failures ? 1 : 0);
})();