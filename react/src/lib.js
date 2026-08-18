export const STORAGE_KEY = "subtrack.react.v1";
export const MONTH_FACTOR = { week: 52 / 12, month: 1, quarter: 1 / 3, year: 1 / 12 };
export const YEAR_FACTOR = { week: 52, month: 12, quarter: 4, year: 1 };
export const PERIOD_LABEL = { week: "в неделю", month: "в месяц", quarter: "в квартал", year: "в год" };
export const STATUS_LABEL = { active: "Активна", paused: "Приостановлена", cancelled: "Отменена" };

export const CATEGORIES = [
  { id: "music", name: "Музыка", icon: "🎵", color: "#7c3aed" },
  { id: "video", name: "Кино и видео", icon: "🎬", color: "#e11d48" },
  { id: "storage", name: "Облако", icon: "☁️", color: "#2563eb" },
  { id: "games", name: "Игры", icon: "🎮", color: "#8b5cf6" },
  { id: "fitness", name: "Фитнес", icon: "🏋️", color: "#059669" },
  { id: "news", name: "Новости и книги", icon: "📰", color: "#d97706" },
  { id: "other", name: "Другое", icon: "🧩", color: "#64748b" },
];

export const COLORS = ["#7c3aed", "#e11d48", "#2563eb", "#059669", "#d97706", "#0891b2", "#db2777", "#65a30d", "#64748b", "#ea580c"];

export function categoryById(id) {
  return CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
}

export function uid() {
  return "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

const today = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

export function toISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseISO(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function nextDateAfter(date, period) {
  const d = new Date(date);
  if (period === "week") d.setDate(d.getDate() + 7);
  else if (period === "month") d.setMonth(d.getMonth() + 1);
  else if (period === "quarter") d.setMonth(d.getMonth() + 3);
  else d.setFullYear(d.getFullYear() + 1);
  return d;
}

export function nextDate(sub) {
  let base = parseISO(sub.nextDate);
  while (base < today()) base = nextDateAfter(base, sub.period);
  return base;
}

export function daysUntil(d) {
  return Math.round((d - today()) / 86400000);
}

export function monthlyCost(s) {
  if (s.status === "cancelled") return 0;
  return s.price * MONTH_FACTOR[s.period];
}

export function yearlyCost(s) {
  if (s.status === "cancelled") return 0;
  return s.price * YEAR_FACTOR[s.period];
}

export function totalsByCurrency(subs, fn) {
  const map = new Map();
  for (const s of subs) {
    if (s.status === "cancelled") continue;
    const v = fn(s);
    if (v <= 0) continue;
    map.set(s.currency, (map.get(s.currency) || 0) + v);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

export function fmtTotals(entries) {
  return entries.map(([cur, v]) => fmtMoney(v, cur)).join(" · ");
}

export function fmtMoney(n, cur) {
  const rounded = Math.round(n * 100) / 100;
  return `${rounded.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ${cur}`;
}

export function fmtDate(d) {
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}

export function loadData() {
  const def = { defaultCurrency: "₽", reminderDays: 3, members: ["Я", "Партнёр", "Ребёнок"], monthlyBudget: 0, updatedAt: 0, sync: { enabled: false, url: "http://localhost:3001", familyId: "family1", lastSync: null, error: "" } };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { subs: [], settings: def };
    const data = JSON.parse(raw);
    const settings = { ...def, ...(data.settings || {}) };
    if (!Array.isArray(settings.members) || !settings.members.length) settings.members = ["Я"];
    settings.sync = { ...def.sync, ...(settings.sync || {}) };
    return { subs: data.subs || [], settings };
  } catch {
    return { subs: [], settings: def };
  }
}

export function saveData(subs, settings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ subs, settings }));
}

export function downloadBlob(content, filename, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function demoData() {
  const t = today();
  return [
    { id: uid(), name: "Музыка", price: 299, currency: "₽", period: "month", category: "music", nextDate: toISO(addDays(t, 2)), status: "active", member: "Я", history: [{ date: toISO(addDays(t, -45)), from: 199, to: 299 }], color: "#7c3aed", updatedAt: Date.now() },
    { id: uid(), name: "Киносервис", price: 799, currency: "₽", period: "month", category: "video", nextDate: toISO(addDays(t, 7)), status: "active", member: "Партнёр", history: [], color: "#e11d48", updatedAt: Date.now() },
    { id: uid(), name: "Облако 200 ГБ", price: 139, currency: "₽", period: "month", category: "storage", nextDate: toISO(addDays(t, 12)), status: "active", member: "Я", history: [], color: "#2563eb", updatedAt: Date.now() },
    { id: uid(), name: "Игровой пакет", price: 499, currency: "₽", period: "quarter", category: "games", nextDate: toISO(addDays(t, 20)), status: "active", member: "Ребёнок", history: [], color: "#8b5cf6", updatedAt: Date.now() },
    { id: uid(), name: "Спортзал онлайн", price: 990, currency: "₽", period: "year", category: "fitness", nextDate: toISO(addDays(t, 35)), status: "active", member: "Я", history: [], color: "#059669", updatedAt: Date.now() },
    { id: uid(), name: "Журналы", price: 249, currency: "₽", period: "month", category: "news", nextDate: toISO(addDays(t, 4)), status: "paused", member: "Я", history: [], color: "#d97706", updatedAt: Date.now() },
    { id: uid(), name: "Международный кино", price: 9.99, currency: "$", period: "month", category: "video", nextDate: toISO(addDays(t, 25)), status: "active", member: "Партнёр", history: [], color: "#db2777", updatedAt: Date.now() },
  ];
}

export const SAMPLE_STATEMENT = `Дата;Описание;Сумма
01.01.2026;Музыка подписка;-299
05.01.2026;Кофе у дома;-240
08.01.2026;Киносервис;-799
10.01.2026;Стриминг музыки;-299
15.01.2026;Облачное хранилище 200 ГБ;-139
18.01.2026;Журнал Технологии;-249
20.01.2026;Игровой пакет сезон;-499
01.02.2026;Музыка подписка;-299
08.02.2026;Киносервис;-799
10.02.2026;Стриминг музыки;-299
15.02.2026;Облачное хранилище 200 ГБ;-139
18.02.2026;Журнал Технологии;-249
20.02.2026;Игровой пакет сезон;-499
25.02.2026;Аптека;-850
01.03.2026;Музыка подписка;-299
08.03.2026;Киносервис;-799
10.03.2026;Стриминг музыки;-299
15.03.2026;Облачное хранилище 200 ГБ;-139
18.03.2026;Журнал Технологии;-249
20.03.2026;Игровой пакет сезон;-499
10.03.2026;Последнее кафе;-640`;

export function memberName(s, members) {
  const m = s.member || members[0];
  return members.includes(m) ? m : members[0];
}

export function priceRise(s) {
  const h = s.history || [];
  if (!h.length) return "";
  const last = h[h.length - 1];
  if (!last || last.to <= last.from) return "";
  return `Цена выросла: ${fmtMoney(last.from, s.currency)} → ${fmtMoney(last.to, s.currency)} (${fmtDate(parseISO(last.date))})`;
}

export function prevDate(d, period) {
  const x = new Date(d);
  if (period === "week") x.setDate(x.getDate() - 7);
  else if (period === "month") x.setMonth(x.getMonth() - 1);
  else if (period === "quarter") x.setMonth(x.getMonth() - 3);
  else x.setFullYear(x.getFullYear() - 1);
  return x;
}

export function chargesInMonth(sub, y, m) {
  if (sub.status === "cancelled") return 0;
  let d = nextDate(sub);
  const start = new Date(y, m, 1);
  const end = new Date(y, m + 1, 0);
  let guard = 0;
  while (d > end && guard++ < 300) d = prevDate(d, sub.period);
  let total = 0;
  while (d >= start && guard++ < 600) {
    total += sub.price;
    d = prevDate(d, sub.period);
  }
  return total;
}

function parseAmountCell(s) {
  const str = String(s).replace(/^"|"$/g, "").replace(/[−–]/g, "-").replace(/[\s\u00A0\u202F]/g, "").replace(",", ".");
  const v = parseFloat(str);
  return Number.isFinite(v) ? v : null;
}

function parseStatementDate(s) {
  const t = String(s).trim();
  const m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  const m2 = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m2) return new Date(+m2[1], +m2[2] - 1, +m2[3]);
  const m3 = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m3) return new Date(+m3[3], +m3[2] - 1, +m3[1]);
  return null;
}

export function parseStatement(text) {
  text = String(text).replace(/^\uFEFF/, "").replace(/\r/g, "");
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const first = lines[0];
  const delims = [";", ",", "\t"];
  const delim = delims.slice().sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const cells = (l) => l.split(delim).map((c) => c.replace(/^"|"$/g, "").replace(/""/g, '"').trim());
  const head = cells(lines[0]).map((c) => c.toLowerCase());
  const dateKw = /дата|date|dt\s|данные/;
  const descKw = /описан|назнач|категор|merchant|description|desc|наимен|name/;
  const expenseKw = /расход|списа|дебет|debit|сумм|amount|payment/;
  const incomeKw = /приход|доход|кредит|credit|income|поступ/;
  let di = -1, si = -1, ei = -1, ii = -1;
  head.forEach((h, i) => {
    if (di < 0 && dateKw.test(h)) di = i;
    if (si < 0 && descKw.test(h)) si = i;
    if (ei < 0 && expenseKw.test(h)) ei = i;
    if (ii < 0 && incomeKw.test(h)) ii = i;
  });
  const out = [];
  for (const l of lines.slice(1)) {
    const r = cells(l);
    const date = di >= 0 ? parseStatementDate(r[di]) : null;
    const desc = si >= 0 ? r[si] : (r.length ? r[0] : "");
    if (!date || !desc) continue;
    let amount = null;
    if (ei >= 0) amount = parseAmountCell(r[ei]);
    if (amount === null && ii >= 0) amount = parseAmountCell(r[ii]);
    if (amount === null) continue;
    if (ei >= 0 && amount >= 0) continue;
    out.push({ date: toISO(date), dateObj: date, desc, amount: Math.abs(amount) });
  }
  return out;
}

export function detectRecurring(trans) {
  const groups = new Map();
  for (const t of trans) {
    const k = t.desc.toLowerCase().trim().replace(/\s+/g, " ");
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const buckets = [
    { period: "week", min: 6, max: 8 },
    { period: "month", min: 27, max: 33 },
    { period: "quarter", min: 85, max: 95 },
    { period: "year", min: 358, max: 372 },
  ];
  const res = [];
  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    const sorted = list.slice().sort((a, b) => a.date.localeCompare(b.date));
    const diffs = [];
    for (let i = 1; i < sorted.length; i++) diffs.push(Math.round((sorted[i].dateObj - sorted[i - 1].dateObj) / 86400000));
    const midDiffs = diffs.slice().sort((a, b) => a - b);
    const mid = midDiffs[Math.floor(midDiffs.length / 2)];
    const bucket = buckets.find((b) => mid >= b.min && mid <= b.max);
    if (!bucket) continue;
    if (diffs.some((d) => Math.abs(d - mid) > Math.max(3, mid * 0.15))) continue;
    const amount = Math.round((list.reduce((a, t) => a + t.amount, 0) / list.length) * 100) / 100;
    res.push({
      key,
      desc: sorted[0].desc,
      amount,
      period: bucket.period,
      count: sorted.length,
      nextDate: toISO(addDays(sorted[sorted.length - 1].dateObj, mid)),
    });
  }
  res.sort((a, b) => b.count - a.count || b.amount - a.amount);
  return res;
}

export function guessCategory(desc) {
  const d = desc.toLowerCase();
  if (d.includes("музык")) return "music";
  if (d.includes("кино") || d.includes("видео") || d.includes("фильм") || d.includes("сериал") || d.includes("тв")) return "video";
  if (d.includes("обла") || d.includes("хранилищ") || d.includes("диск")) return "storage";
  if (d.includes("игр") || d.includes("playstation") || d.includes("xbox") || d.includes("steam")) return "games";
  if (d.includes("фитнес") || d.includes("спорт") || d.includes("тренаж")) return "fitness";
  if (d.includes("журн") || d.includes("книг") || d.includes("газет")) return "news";
  return "other";
}