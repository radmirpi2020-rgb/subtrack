const STORAGE_KEY = "subtrack.data.v1";
const MONTH_FACTOR = { week: 52 / 12, month: 1, quarter: 1 / 3, year: 1 / 12 };
const YEAR_FACTOR = { week: 52, month: 12, quarter: 4, year: 1 };
const PERIOD_LABEL = { week: "в неделю", month: "в месяц", quarter: "в квартал", year: "в год" };
const STATUS_LABEL = { active: "Активна", paused: "Приостановлена", cancelled: "Отменена" };

const CATEGORIES = [
  { id: "music", name: "Музыка", icon: "🎵", color: "#7c3aed" },
  { id: "video", name: "Кино и видео", icon: "🎬", color: "#e11d48" },
  { id: "storage", name: "Облако", icon: "☁️", color: "#2563eb" },
  { id: "games", name: "Игры", icon: "🎮", color: "#8b5cf6" },
  { id: "fitness", name: "Фитнес", icon: "🏋️", color: "#059669" },
  { id: "news", name: "Новости и книги", icon: "📰", color: "#d97706" },
  { id: "other", name: "Другое", icon: "🧩", color: "#64748b" },
];

const COLORS = ["#7c3aed", "#e11d48", "#2563eb", "#059669", "#d97706", "#0891b2", "#db2777", "#65a30d", "#64748b", "#ea580c"];

let subs = [];
let settings = {
  defaultCurrency: "₽",
  reminderDays: 3,
  members: ["Я", "Партнёр", "Ребёнок"],
  monthlyBudget: 0,
  updatedAt: 0,
  sync: { enabled: false, url: "http://localhost:3001", familyId: "family1", lastSync: null, error: "" },
};
let calMonth = new Date();
let calSelectedDay = null;

const $ = (id) => document.getElementById(id);
const today = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
const toISO = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};
const parseISO = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const fmtMoney = (n, cur) => {
  const rounded = Math.round(n * 100) / 100;
  return `${rounded.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ${cur}`;
};
const monthsBetween = (d1, d2) => (d2.getFullYear() - d1.getFullYear()) * 12 + (d2.getMonth() - d1.getMonth());
const nextDateAfter = (date, period) => {
  const d = new Date(date);
  if (period === "week") d.setDate(d.getDate() + 7);
  else if (period === "month") d.setMonth(d.getMonth() + 1);
  else if (period === "quarter") d.setMonth(d.getMonth() + 3);
  else d.setFullYear(d.getFullYear() + 1);
  return d;
};
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

const fmtDateR = (d) => d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

function memberName(s) {
  const m = s.member || settings.members[0];
  return settings.members.includes(m) ? m : settings.members[0];
}

function priceRise(s) {
  const h = s.history || [];
  if (!h.length) return "";
  const last = h[h.length - 1];
  if (!last || last.to <= last.from) return "";
  return `Цена выросла: ${fmtMoney(last.from, s.currency)} → ${fmtMoney(last.to, s.currency)} (${fmtDateR(parseISO(last.date))})`;
}

function prevDate(d, period) {
  const x = new Date(d);
  if (period === "week") x.setDate(x.getDate() - 7);
  else if (period === "month") x.setMonth(x.getMonth() - 1);
  else if (period === "quarter") x.setMonth(x.getMonth() - 3);
  else x.setFullYear(x.getFullYear() - 1);
  return x;
}

function chargesInMonth(sub, y, m) {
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

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    subs = data.subs || [];
    settings = Object.assign(settings, data.settings || {});
    if (!Array.isArray(settings.members) || !settings.members.length) settings.members = ["Я"];
    settings.sync = Object.assign({ enabled: false, url: "http://localhost:3001", familyId: "family1", lastSync: null, error: "" }, settings.sync || {});
  } catch (e) { subs = []; }
}

function save() {
  settings.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ subs, settings }));
  scheduleSync();
}

function categoryById(id) {
  return CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
}

function activeSubs() {
  return subs.filter((s) => s.status === "active");
}

function monthlyCost(s) {
  if (s.status === "cancelled") return 0;
  return s.price * MONTH_FACTOR[s.period];
}

function yearlyCost(s) {
  if (s.status === "cancelled") return 0;
  return s.price * YEAR_FACTOR[s.period];
}

function totalsByCurrency(fn) {
  const map = new Map();
  for (const s of subs) {
    if (s.status === "cancelled") continue;
    const v = fn(s);
    if (v <= 0) continue;
    map.set(s.currency, (map.get(s.currency) || 0) + v);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

function fmtTotals(entries) {
  return entries.map(([cur, v]) => fmtMoney(v, cur)).join(" · ");
}

function nextDate(s) {
  let base = parseISO(s.nextDate);
  while (base < today()) base = nextDateAfter(base, s.period);
  return base;
}

function daysUntil(d) {
  return Math.round((d - today()) / 86400000);
}

function renderBudgetBar() {
  const budget = Number(settings.monthlyBudget) || 0;
  const bar = $("budgetBar");
  if (!budget) { bar.classList.add("hidden"); return; }
  const spent = totalsByCurrency(monthlyCost).find(([c]) => c === settings.defaultCurrency);
  const value = spent ? spent[1] : 0;
  const pct = Math.min(100, Math.round((value / budget) * 100));
  const over = value > budget;
  bar.classList.remove("hidden");
  $("budgetLabel").innerHTML = over
    ? `⚠️ Превышение бюджета: потрачено <b>${fmtMoney(value, settings.defaultCurrency)}</b> из ${fmtMoney(budget, settings.defaultCurrency)}`
    : `Бюджет на месяц: потрачено <b>${fmtMoney(value, settings.defaultCurrency)}</b> из ${fmtMoney(budget, settings.defaultCurrency)} (${pct}%)`;
  const fill = $("budgetFill");
  fill.style.width = pct + "%";
  fill.className = "budget-fill" + (over ? " over" : pct >= 80 ? " warn" : "");
}

function renderSummary() {
  const now = new Date();
  const monthName = now.toLocaleString("ru-RU", { month: "long" }).replace(/^[а-я]/, (c) => c.toUpperCase());
  $("sumMonthName").textContent = monthName;
  $("sumMonth").textContent = fmtTotals(totalsByCurrency(monthlyCost)) || "0 ₽";
  $("sumYear").textContent = fmtTotals(totalsByCurrency(yearlyCost)) || "0 ₽";

  const act = subs.filter((s) => s.status === "active");
  const paused = subs.filter((s) => s.status === "paused").length;
  $("sumCount").textContent = act.length;
  $("sumCountPaused").textContent = paused ? `+ ${paused} приостановлено` : "";

  let nearest = null;
  for (const s of act) {
    const d = nextDate(s);
    if (!nearest || d < nearest.d) nearest = { s, d };
  }
  if (nearest) {
    const d = nearest.d;
    const diff = daysUntil(d);
    const dateStr = d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
    const cat = categoryById(nearest.s.category);
    $("sumNext").innerHTML = `${dateStr} · ${cat.icon} ${escapeHtml(nearest.s.name)} · ${fmtMoney(nearest.s.price, nearest.s.currency)}`;
    $("sumNextIn").textContent = diff === 0 ? "сегодня" : diff === 1 ? "завтра" : `через ${diff} дн.`;
  } else {
    $("sumNext").textContent = "—";
    $("sumNextIn").textContent = "";
  }
  renderBudgetBar();
}

function renderReminderBanner() {
  const act = activeSubs();
  const soon = act.filter((s) => daysUntil(nextDate(s)) <= settings.reminderDays && daysUntil(nextDate(s)) >= 0);
  const banner = $("reminderBanner");
  if (!soon.length) { banner.classList.add("hidden"); return; }
  const list = soon.map((s) => {
    const d = nextDate(s);
    const diff = daysUntil(d);
    const when = diff === 0 ? "сегодня" : diff === 1 ? "завтра" : `через ${diff} дн.`;
    return `${categoryById(s.category).icon} <b>${escapeHtml(s.name)}</b> — списание ${when} (${fmtMoney(s.price, s.currency)})`;
  }).join(" · ");
  banner.innerHTML = `🔔 Напоминания: ${list}`;
  banner.classList.remove("hidden");
}

function renderUpcoming(id, limit = 5) {
  const items = [];
  for (const s of activeSubs()) {
    const d = nextDate(s);
    items.push({ s, d });
  }
  items.sort((a, b) => a.d - b.d);
  const listEl = $(id);
  const take = items.slice(0, limit);
  if (!take.length) {
    listEl.innerHTML = '<li class="upcoming-item" style="color:var(--muted)">Платежей нет</li>';
    return;
  }
  listEl.innerHTML = take.map(({ s, d }) => {
    const cat = categoryById(s.category);
    const diff = daysUntil(d);
    const when = diff <= 0 ? "сегодня" : diff === 1 ? "завтра" : d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
    return `<li class="upcoming-item">
      <span class="icon" style="background:${cat.color}1a">${cat.icon}</span>
      <div>
        <div style="font-weight:600">${escapeHtml(s.name)}</div>
        <div class="u-date">${d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}</div>
      </div>
      <div class="u-right">
        <div class="u-price">${fmtMoney(s.price, s.currency)}</div>
        <div class="u-tag">${when}</div>
      </div>
    </li>`;
  }).join("");
}

function subCard(s) {
  const cat = categoryById(s.category);
  const d = nextDate(s);
  const diff = daysUntil(d);
  const soon = s.status === "active" && diff >= 0 && diff <= settings.reminderDays;
  const rise = priceRise(s);
  let nextText = `Следующее списание: ${d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}`;
  if (s.status === "active") {
    if (diff === 0) nextText += " · сегодня";
    else if (diff === 1) nextText += " · завтра";
    else nextText += ` · через ${diff} дн.`;
  }
  if (s.status === "paused") nextText = "Приостановлена";
  if (s.status === "cancelled") nextText = "Отменена";

  return `<div class="sub-card" style="--cat:${cat.color}">
    <span class="icon" style="background:${cat.color}1a">${cat.icon}</span>
    <div class="sub-main">
      <div class="sub-name">${escapeHtml(s.name)}
        <span class="badge ${s.status}">${STATUS_LABEL[s.status].toLowerCase()}</span>
        <span class="badge member">${escapeHtml(memberName(s))}</span>
        ${soon ? '<span class="badge soon">скоро списание</span>' : ""}
      </div>
      <div class="sub-meta">${cat.name}${rise ? `<span class="rise-info">⚠ ${rise}</span>` : ""}</div>
    </div>
    <div class="sub-right">
      <div class="sub-price">${fmtMoney(s.price, s.currency)} ${PERIOD_LABEL[s.period]}</div>
      <div class="sub-next">${nextText}</div>
    </div>
    <div class="sub-actions">
      <button class="icon-btn" data-edit="${s.id}" title="Редактировать">✏️</button>
      <button class="icon-btn danger" data-del="${s.id}" title="Удалить">🗑️</button>
    </div>
  </div>`;
}

function renderSubsList() {
  const status = $("filterStatus").value;
  const cat = $("filterCategory").value;
  let list = [...subs];
  if (status !== "all") list = list.filter((s) => s.status === status);
  if (cat !== "all") list = list.filter((s) => s.category === cat);
  list.sort((a, b) => {
    if (a.status !== b.status) return a.status === "active" ? -1 : 1;
    return nextDate(a) - nextDate(b);
  });
  const el = $("subsList");
  el.innerHTML = list.map(subCard).join("");
  $("emptyState").classList.toggle("hidden", subs.length > 0);
}

function renderCalendar() {
  const year = calMonth.getFullYear();
  const month = calMonth.getMonth();
  $("calTitle").textContent = calMonth.toLocaleDateString("ru-RU", { month: "long", year: "numeric" }).toLowerCase();
  const monthName = calMonth.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
  $("calTitle").textContent = monthName.replace(/^[а-я]/, (c) => c.toUpperCase());

  const firstDow = new Date(year, month, 1).getDay();
  const offset = (firstDow + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevDays = new Date(year, month, 0).getDate();

  const byDay = new Map();
  for (const s of activeSubs()) {
    let d = nextDate(s);
    for (let i = 0; i < 60; i++) {
      if (d.getFullYear() === year && d.getMonth() === month) {
        if (!byDay.has(d.getDate())) byDay.set(d.getDate(), []);
        byDay.get(d.getDate()).push(s);
      }
      if (d > new Date(year, month, daysInMonth)) break;
      if (d.getFullYear() > year || (d.getFullYear() === year && d.getMonth() > month)) break;
      d = nextDateAfter(d, s.period);
    }
  }

  let html = '<div class="cal-dow">Пн</div><div class="cal-dow">Вт</div><div class="cal-dow">Ср</div><div class="cal-dow">Чт</div><div class="cal-dow">Пт</div><div class="cal-dow">Сб</div><div class="cal-dow">Вс</div>';
  const t = today();
  for (let i = 0; i < offset; i++) {
    html += `<div class="cal-day out">${prevDays - offset + 1 + i}</div>`;
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month, day);
    const isToday = toISO(date) === toISO(t);
    const isSelected = calSelectedDay && calSelectedDay.getFullYear() === year && calSelectedDay.getMonth() === month && calSelectedDay.getDate() === day;
    const items = byDay.get(day) || [];
    const dots = items.map((s) => {
      const cat = categoryById(s.category);
      return `<span class="cal-dot" style="background:${cat.color}" title="${escapeHtml(s.name)}"></span>`;
    }).join("");
    const extra = dots ? `<div class="cal-dots">${dots}</div>` : "";
    html += `<div class="cal-day ${isToday ? "today" : ""} ${isSelected ? "selected" : ""}" data-day="${day}">${day}${extra}</div>`;
  }
  const trailing = (offset + daysInMonth) % 7;
  for (let i = 1; trailing > 0 && i <= 7 - trailing; i++) {
    html += `<div class="cal-day out">${i}</div>`;
  }
  $("calGrid").innerHTML = html;

  const usedCats = new Map();
  for (const s of activeSubs()) {
    const cat = categoryById(s.category);
    if (!usedCats.has(cat.id)) {
      usedCats.set(cat.id, `${cat.icon} ${cat.name}`);
    }
  }
  $("calLegend").innerHTML = [...usedCats.entries()].map(([id, name]) =>
    `<span><i style="background:${categoryById(id).color}"></i>${name}</span>`).join("");

  const sel = $("calSelected");
  if (!calSelectedDay || calSelectedDay.getMonth() !== month || calSelectedDay.getFullYear() !== year) {
    sel.classList.add("hidden");
  } else {
    const items = byDay.get(calSelectedDay.getDate()) || [];
    sel.classList.remove("hidden");
    $("calSelectedTitle").textContent = calSelectedDay.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
    $("calSelectedList").innerHTML = items.length
      ? items.map((s) => `<li>${categoryById(s.category).icon} <b>${escapeHtml(s.name)}</b> — ${fmtMoney(s.price, s.currency)}</li>`).join("")
      : "<li style='color:var(--muted)'>Списаний нет</li>";
  }
}

function renderStats() {
  const catCosts = new Map();
  CATEGORIES.forEach((c) => catCosts.set(c.id, { cat: c, cost: 0, count: 0 }));
  let statusCount = { active: 0, paused: 0, cancelled: 0 };
  let periodCount = { week: 0, month: 0, quarter: 0, year: 0 };

  for (const s of subs) {
    if (s.status === "cancelled") continue;
    const c = catCosts.get(s.category);
    c.cost += monthlyCost(s);
    c.count++;
    statusCount[s.status]++;
    periodCount[s.period]++;
  }

  const top = [...catCosts.values()].filter((x) => x.cost > 0 || x.count > 0).sort((a, b) => b.cost - a.cost);
  const maxCost = Math.max(1, ...top.map((x) => x.cost));
  const el = $("statsCategories");
  el.innerHTML = top.length
    ? top.map(({ cat, cost, count }) => `<div class="bar-row">
        <div class="bar-label">${cat.icon} ${cat.name}</div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.max(2, (cost / maxCost) * 100)}%;background:${cat.color}"></div></div>
        <div class="bar-value">${fmtMoney(cost, "₽")}${" "}· ${count}</div>
      </div>`).join("")
    : '<div class="stat-card" style="color:var(--muted)">Нет данных</div>';

  const totalSubs = subs.length || 1;
  $("statsStatuses").innerHTML = `<div class="stat-card">
    ${Object.entries(statusCount).map(([k, v]) => `<div class="stat-line"><span>${STATUS_LABEL[k]}</span><b>${v} · ${Math.round((v / totalSubs) * 100)}%</b></div>`).join("")}
  </div>`;

  $("statsPeriods").innerHTML = `<div class="stat-card">
    ${Object.entries(periodCount).map(([k, v]) => `<div class="stat-line"><span>${PERIOD_LABEL[k]}</span><b>${v}</b></div>`).join("")}
  </div>`;
}

function renderAll() {
  renderSummary();
  renderReminderBanner();
  renderUpcoming("upcomingList");
  renderUpcoming("upcomingListCal", 10);
  renderSubsList();
  renderCalendar();
  renderStats();
  renderReports();
  renderMembersList();
  updateSyncUI();
}

function renderReports() {
  const now = new Date();
  const months = [];
  let maxTotal = 0;
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const byCat = new Map();
    let total = 0;
    for (const s of subs) {
      if (s.status === "cancelled") continue;
      const v = chargesInMonth(s, d.getFullYear(), d.getMonth());
      if (v <= 0) continue;
      total += v;
      const cat = categoryById(s.category);
      byCat.set(cat.id, (byCat.get(cat.id) || 0) + v);
    }
    maxTotal = Math.max(maxTotal, total);
    months.push({ d, total, byCat });
  }

  const rises = subs
    .map((s) => ({ s, rise: priceRise(s) }))
    .filter((x) => x.rise);
  $("reportsWarnings").innerHTML = rises.length
    ? `<div class="stat-card">${rises.map(({ s, rise }) =>
        `<div class="stat-line"><span>${categoryById(s.category).icon} ${escapeHtml(s.name)}</span><b style="color:#b45309">⚠ ${rise}</b></div>`).join("")}</div>`
    : '<div class="stat-card" style="color:var(--muted)">Повышений не обнаружено</div>';

  $("reportsMonths").innerHTML = months.length
    ? months.map(({ d, total, byCat }) => {
        const parts = [...byCat.entries()].map(([id, v]) => {
          const cat = categoryById(id);
          return `<span style="display:inline-flex;align-items:center;gap:5px;margin-right:10px"><i style="width:8px;height:8px;border-radius:50%;background:${cat.color};display:inline-block"></i>${cat.name} ${fmtMoney(v, "₽")}</span>`;
        }).join("");
        const label = d.toLocaleDateString("ru-RU", { month: "long", year: "numeric" }).replace(/^[а-я]/, (c) => c.toUpperCase());
        return `<div class="bar-row">
          <div class="bar-label">${label}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.max(2, (total / maxTotal) * 100)}%;background:var(--primary)"></div></div>
          <div class="bar-value">${fmtMoney(total, "₽")}</div>
        </div><div class="report-detail">${parts || '<span style="color:var(--muted)">нет списаний</span>'}</div>`;
      }).join("")
    : '<div class="stat-card" style="color:var(--muted)">Нет данных</div>';

  const yearTotal = months.reduce((a, m) => a + m.total, 0);
  const yearByCat = new Map();
  for (const m of months) for (const [id, v] of m.byCat) yearByCat.set(id, (yearByCat.get(id) || 0) + v);
  const yparts = [...yearByCat.entries()].map(([id, v]) => {
    const cat = categoryById(id);
    return `<div class="stat-line"><span>${cat.icon} ${cat.name}</span><b>${fmtMoney(v, "₽")}</b></div>`;
  }).join("");
  $("reportsYear").innerHTML = `<div class="stat-card">
    <div class="stat-line"><span>Итого за 12 месяцев</span><b style="font-size:1.05rem">${fmtMoney(yearTotal, "₽")}</b></div>
    ${yparts}
  </div>`;

  const byMember = new Map();
  for (const m of months) {
    const d = m.d;
    for (const s of subs) {
      if (s.status === "cancelled") continue;
      const v = chargesInMonth(s, d.getFullYear(), d.getMonth());
      if (v <= 0) continue;
      byMember.set(memberName(s), (byMember.get(memberName(s)) || 0) + v);
    }
  }
  const mMax = Math.max(1, ...[...byMember.values()]);
  $("reportsMembers").innerHTML = byMember.size
    ? [...byMember.entries()].sort((a, b) => b[1] - a[1]).map(([name, v]) =>
        `<div class="bar-row">
          <div class="bar-label">${escapeHtml(name)}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${(v / mMax) * 100}%;background:#0d9488"></div></div>
          <div class="bar-value">${fmtMoney(v, "₽")}</div>
        </div>`).join("")
    : '<div class="stat-card" style="color:var(--muted)">Нет данных</div>';
}

function renderMembersList() {
  $("membersList").innerHTML = settings.members
    .map((m, i) => `<span class="member-chip">${escapeHtml(m)}${i > 0 ? `<button class="icon-btn" data-mdel="${i}" title="Удалить">✕</button>` : ""}</span>`)
    .join(" ");
}

function openModal(sub) {
  $("modalTitle").textContent = sub ? "Редактировать подписку" : "Новая подписка";
  const catSel = $("fCategory");
  catSel.innerHTML = CATEGORIES.map((c) => `<option value="${c.id}">${c.icon} ${c.name}</option>`).join("");
  const curSel = $("fCurrency");
  curSel.innerHTML = ["₽", "$", "€"].map((c) => `<option value="${c}">${c}</option>`).join("");

  const colorRow = $("colorRow");
  colorRow.innerHTML = COLORS.map((c, i) =>
    `<span class="color-swatch" data-c="${c}" style="background:${c}"></span>`).join("");

  const memSel = $("fMember");
  const memOptions = [...settings.members];
  const curMember = sub ? (sub.member || settings.members[0]) : settings.members[0];
  if (!memOptions.includes(curMember)) memOptions.unshift(curMember);
  memSel.innerHTML = memOptions.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("");
  memSel.value = curMember;

  if (sub) {
    $("fId").value = sub.id;
    $("fName").value = sub.name;
    $("fPrice").value = sub.price;
    $("fCurrency").value = sub.currency;
    $("fPeriod").value = sub.period;
    $("fCategory").value = sub.category;
    $("fDate").value = sub.nextDate;
    $("fStatus").value = sub.status;
    const swatches = [...colorRow.querySelectorAll(".color-swatch")];
    const chosen = swatches.find((s) => s.dataset.c === sub.color);
    if (chosen) chosen.classList.add("selected");
    else swatches[0].classList.add("selected");
  } else {
    $("fId").value = "";
    $("fName").value = "";
    $("fPrice").value = "";
    $("fCurrency").value = settings.defaultCurrency;
    $("fPeriod").value = "month";
    $("fCategory").value = "other";
    const d = addDays(today(), 30);
    $("fDate").value = toISO(d);
    $("fStatus").value = "active";
    colorRow.querySelector(".color-swatch").classList.add("selected");
  }
  $("modalOverlay").classList.remove("hidden");
}

function closeModal() {
  $("modalOverlay").classList.add("hidden");
}

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(t._tm);
  t._tm = setTimeout(() => t.classList.add("hidden"), 2500);
}

function escapeHtml(s) {
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}

function exportCsv() {
  if (!subs.length) { toast("Нет данных для экспорта"); return; }
  const header = ["Название", "Категория", "Цена", "Валюта", "Период", "Следующее списание", "Статус", "Участник", "Цвет"];
  const rows = subs.map((s) => [
    s.name, categoryById(s.category).name, s.price, s.currency, PERIOD_LABEL[s.period], s.nextDate, STATUS_LABEL[s.status], memberName(s), s.color,
  ]);
  const csv = [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `subscriptions_${toISO(today())}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast("CSV выгружен");
}

function exportJson() {
  const blob = new Blob([JSON.stringify({ subs, settings }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `subscriptions_backup_${toISO(today())}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast("Резервная копия сохранена");
}

function importJson(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!Array.isArray(data.subs)) throw new Error("bad format");
      subs = data.subs;
      settings = Object.assign(settings, data.settings || {});
      $("reminderDays").value = settings.reminderDays;
      document.querySelector(`input[name="defCur"][value="${settings.defaultCurrency}"]`).checked = true;
      save();
      renderAll();
      toast("Данные импортированы");
    } catch (e) {
      toast("Ошибка: неверный файл");
    }
  };
  reader.readAsText(file);
}

const SAMPLE_STATEMENT = `Дата;Описание;Сумма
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

let importCandidates = [];

function parseAmountCell(s) {
  const str = String(s).replace(/^"|"$/g, "").replace(/[−–]/g, "-").replace(/[\s\u00A0\u202F]/g, "").replace(/\.\s/g, ".").replace(",", ".");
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

function parseStatement(text) {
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

function detectRecurring(trans) {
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

function guessCategory(desc) {
  const d = desc.toLowerCase();
  if (d.includes("музык") || d.includes("музыкал")) return "music";
  if (d.includes("кино") || d.includes("видео") || d.includes("фильм") || d.includes("сериал") || d.includes("тв")) return "video";
  if (d.includes("обла") || d.includes("хранилищ") || d.includes("диск")) return "storage";
  if (d.includes("игр") || d.includes("playstation") || d.includes("xbox") || d.includes("steam")) return "games";
  if (d.includes("фитнес") || d.includes("спорт") || d.includes("тренаж") || d.includes("гym")) return "fitness";
  if (d.includes("журн") || d.includes("книг") || d.includes("газет") || d.includes("новост")) return "news";
  return "other";
}

function importStatement(file) {
  const reader = new FileReader();
  reader.onload = () => {
    const parsed = parseStatement(reader.result);
    if (!parsed.length) { toast("Не удалось разобрать выписку. Проверьте формат"); return; }
    const cands = detectRecurring(parsed);
    if (!cands.length) { toast("Повторяющиеся платежи не найдены (" + parsed.length + " операций)"); return; }
    importCandidates = cands;
    renderImportModal();
    $("importOverlay").classList.remove("hidden");
  };
  reader.readAsText(file);
}

function openImportModal(text) {
  const parsed = parseStatement(text);
  if (!parsed.length) { toast("Не удалось разобрать выписку"); return; }
  const cands = detectRecurring(parsed);
  if (!cands.length) { toast("Повторяющиеся платежи не найдены"); return; }
  importCandidates = cands;
  renderImportModal();
  $("importOverlay").classList.remove("hidden");
}

function renderImportModal() {
  $("importList").innerHTML = importCandidates.map((c, i) => {
    const cat = categoryById(guessCategory(c.desc));
    return `<label class="imp-item">
      <input type="checkbox" class="imp-chk" data-i="${i}" checked>
      <span class="icon" style="background:${cat.color}1a">${cat.icon}</span>
      <span style="flex:1;min-width:0">
        <b>${escapeHtml(c.desc)}</b> · ${fmtMoney(c.amount, settings.defaultCurrency)} ${PERIOD_LABEL[c.period]}
        <div class="u-tag">${c.count} списаний · следующее: ${fmtDateR(parseISO(c.nextDate))}</div>
      </span>
    </label>`;
  }).join("");
}

function addCheckedCandidates() {
  const checked = [...document.querySelectorAll(".imp-chk:checked")].map((c) => importCandidates[parseInt(c.dataset.i, 10)]);
  if (!checked.length) { toast("Ничего не выбрано"); return; }
  let added = 0;
  for (const c of checked) {
    if (subs.some((s) => s.name.toLowerCase() === c.desc.toLowerCase())) continue;
    subs.push({
      id: "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      name: c.desc,
      price: c.amount,
      currency: settings.defaultCurrency,
      period: c.period,
      category: guessCategory(c.desc),
      nextDate: c.nextDate,
      status: "active",
      member: settings.members[0],
      history: [],
      updatedAt: Date.now(),
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
    });
    added++;
  }
  $("importOverlay").classList.add("hidden");
  save();
  renderAll();
  toast(added ? `Добавлено подписок: ${added}` : "Все эти платежи уже есть в списке");
}

function updateSyncUI() {
  const s = settings.sync;
  $("syncEnabled").checked = !!s.enabled;
  $("syncUrl").value = s.url;
  $("syncFamily").value = s.familyId;
  $("syncStatus").textContent = s.error
    ? `⚠ Ошибка: ${s.error}`
    : (s.lastSync ? `Синхронизировано: ${new Date(s.lastSync).toLocaleString("ru-RU")} · семья «${s.familyId}»` : "Синхронизация выключена");
}

function syncNow() {
  const s = settings.sync;
  if (!s.enabled) { toast("Сначала включите синхронизацию"); return; }
  $("syncStatus").textContent = "Синхронизация…";
  return fetch(s.url.replace(/\/+$/, "") + "/api/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ familyId: s.familyId, subs, settings, updatedAt: settings.updatedAt || 0 }),
  })
    .then((r) => r.json())
    .then((data) => {
      if (!data.ok) throw new Error(data.error || "Ошибка синхронизации");
      const merged = data.state;
      subs = merged.subs;
      settings = Object.assign(settings, merged.settings || {});
      settings.sync = Object.assign({ enabled: true, url: s.url, familyId: s.familyId, lastSync: null, error: "" }, settings.sync || {});
      settings.sync.lastSync = data.serverTime;
      settings.sync.error = "";
      save();
      renderAll();
      toast("Синхронизировано");
    })
    .catch((e) => {
      const msg = e && e.message ? e.message : String(e);
      settings.sync.error = msg;
      save();
      updateSyncUI();
      toast("Ошибка синхронизации");
    });
}

let syncTimer = null;
function scheduleSync() {
  if (!settings.sync || !settings.sync.enabled) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, 900);
}

function loadDemo() {
  const demos = [
    { id: "d1", name: "Музыка", price: 299, currency: "₽", period: "month", category: "music", nextDate: toISO(addDays(today(), 2)), status: "active", member: "Я", history: [{ date: toISO(addDays(today(), -45)), from: 199, to: 299 }], color: "#7c3aed", updatedAt: Date.now() },
    { id: "d2", name: "Киносервис", price: 799, currency: "₽", period: "month", category: "video", nextDate: toISO(addDays(today(), 7)), status: "active", member: "Партнёр", history: [], color: "#e11d48", updatedAt: Date.now() },
    { id: "d3", name: "Облако 200 ГБ", price: 139, currency: "₽", period: "month", category: "storage", nextDate: toISO(addDays(today(), 12)), status: "active", member: "Я", history: [], color: "#2563eb", updatedAt: Date.now() },
    { id: "d4", name: "Игровой пакет", price: 499, currency: "₽", period: "quarter", category: "games", nextDate: toISO(addDays(today(), 20)), status: "active", member: "Ребёнок", history: [], color: "#8b5cf6", updatedAt: Date.now() },
    { id: "d5", name: "Спортзал онлайн", price: 990, currency: "₽", period: "year", category: "fitness", nextDate: toISO(addDays(today(), 35)), status: "active", member: "Я", history: [], color: "#059669", updatedAt: Date.now() },
    { id: "d6", name: "Журналы", price: 249, currency: "₽", period: "month", category: "news", nextDate: toISO(addDays(today(), 4)), status: "paused", member: "Я", history: [], color: "#d97706", updatedAt: Date.now() },
    { id: "d7", name: "Международный кино", price: 9.99, currency: "$", period: "month", category: "video", nextDate: toISO(addDays(today(), 25)), status: "active", member: "Партнёр", history: [], color: "#db2777", updatedAt: Date.now() },
  ];
  subs = demos;
  save();
  renderAll();
  toast("Примеры загружены");
}

function initEvents() {
  document.querySelectorAll(".tab").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((x) => x.classList.remove("active"));
      document.querySelectorAll(".view").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      $("view-" + b.dataset.tab).classList.add("active");
    });
  });

  $("btnAdd").addEventListener("click", () => openModal(null));
  $("btnCancelModal").addEventListener("click", closeModal);
  $("modalOverlay").addEventListener("click", (e) => { if (e.target === $("modalOverlay")) closeModal(); });

  $("colorRow").addEventListener("click", (e) => {
    const sw = e.target.closest(".color-swatch");
    if (!sw) return;
    document.querySelectorAll(".color-swatch").forEach((x) => x.classList.remove("selected"));
    sw.classList.add("selected");
  });

  $("subForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const colorSel = document.querySelector(".color-swatch.selected");
    const id = $("fId").value;
    const price = parseFloat($("fPrice").value) || 0;
    const prev = id ? subs.find((x) => x.id === id) : null;
    const history = (prev && prev.history ? prev.history.slice() : []).filter(Boolean);
    if (prev && price !== prev.price && price > 0) {
      history.push({ date: toISO(today()), from: prev.price, to: price });
    }
    const data = {
      id: id || "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      name: $("fName").value.trim(),
      price,
      currency: $("fCurrency").value,
      period: $("fPeriod").value,
      category: $("fCategory").value,
      nextDate: $("fDate").value,
      status: $("fStatus").value,
      member: $("fMember").value,
      history,
      updatedAt: Date.now(),
      color: colorSel ? colorSel.dataset.c : COLORS[0],
    };
    if (!data.name || data.price <= 0 || !data.nextDate) { toast("Заполните название, цену и дату"); return; }
    if (id) subs = subs.map((x) => (x.id === id ? data : x));
    else subs.push(data);
    save();
    renderAll();
    closeModal();
    toast("Сохранено");
  });

  $("subsList").addEventListener("click", (e) => {
    const editBtn = e.target.closest("[data-edit]");
    const delBtn = e.target.closest("[data-del]");
    if (editBtn) {
      const s = subs.find((x) => x.id === editBtn.dataset.edit);
      if (s) openModal(s);
    } else if (delBtn) {
      const s = subs.find((x) => x.id === delBtn.dataset.del);
      if (s && confirm(`Удалить подписку «${s.name}»?`)) {
        subs = subs.filter((x) => x.id !== s.id);
        save();
        renderAll();
        toast("Подписка удалена");
      }
    }
  });

  $("filterStatus").addEventListener("change", renderSubsList);
  $("filterCategory").addEventListener("change", renderSubsList);

  $("syncEnabled").addEventListener("change", (e) => {
    settings.sync.enabled = e.target.checked;
    save();
    if (settings.sync.enabled) syncNow();
    updateSyncUI();
  });
  $("syncUrl").addEventListener("change", (e) => { settings.sync.url = e.target.value.trim() || settings.sync.url; save(); updateSyncUI(); });
  $("syncFamily").addEventListener("change", (e) => { settings.sync.familyId = e.target.value.trim() || settings.sync.familyId; save(); updateSyncUI(); });
  $("btnSync").addEventListener("click", syncNow);

  $("btnAddMember").addEventListener("click", () => {
    const name = $("memberName").value.trim();
    if (!name) { toast("Введите имя участника"); return; }
    if (settings.members.includes(name)) { toast("Такой участник уже есть"); return; }
    settings.members.push(name);
    $("memberName").value = "";
    save();
    renderAll();
    toast("Участник добавлен");
  });
  $("membersList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-mdel]");
    if (!b) return;
    const i = parseInt(b.dataset.mdel, 10);
    const name = settings.members[i];
    if (!confirm(`Удалить участника «${name}»? Его подписки перейдут «${settings.members[0]}».`)) return;
    settings.members.splice(i, 1);
    for (const s of subs) if (s.member === name) s.member = settings.members[0];
    save();
    renderAll();
    toast("Участник удалён");
  });

  $("btnImportBank").addEventListener("click", () => $("bankFile").click());
  $("bankFile").addEventListener("change", (e) => {
    if (e.target.files[0]) importStatement(e.target.files[0]);
    e.target.value = "";
  });
  $("btnSampleBank").addEventListener("click", () => openImportModal(SAMPLE_STATEMENT));
  $("btnImportAll").addEventListener("click", () => {
    document.querySelectorAll(".imp-chk").forEach((c) => { c.checked = true; });
  });
  $("btnImportCancel").addEventListener("click", () => $("importOverlay").classList.add("hidden"));
  $("btnImportAdd").addEventListener("click", addCheckedCandidates);

  $("calPrev").addEventListener("click", () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); calSelectedDay = null; renderCalendar(); });
  $("calNext").addEventListener("click", () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); calSelectedDay = null; renderCalendar(); });
  $("calGrid").addEventListener("click", (e) => {
    const day = e.target.closest("[data-day]");
    if (!day) return;
    calSelectedDay = new Date(calMonth.getFullYear(), calMonth.getMonth(), parseInt(day.dataset.day, 10));
    renderCalendar();
  });

  $("btnExportCsv").addEventListener("click", exportCsv);
  $("btnExportJson").addEventListener("click", exportJson);
  $("btnImportJson").addEventListener("click", () => $("importFile").click());
  $("importFile").addEventListener("change", (e) => {
    if (e.target.files[0]) importJson(e.target.files[0]);
    e.target.value = "";
  });
  $("btnDemo").addEventListener("click", () => {
    if (subs.length && !confirm("Заменить текущие данные примерами?")) return;
    loadDemo();
  });
  $("btnClear").addEventListener("click", () => {
    if (!subs.length) { toast("Данных нет"); return; }
    if (!confirm("Удалить все подписки?")) return;
    subs = [];
    save();
    renderAll();
    toast("Данные очищены");
  });

  $("reminderDays").addEventListener("change", (e) => {
    settings.reminderDays = parseInt(e.target.value, 10);
    save();
    renderAll();
  });

  $("monthlyBudget").addEventListener("change", (e) => {
    settings.monthlyBudget = Math.max(0, Number(e.target.value) || 0);
    save();
    renderSummary();
    updateBudgetHint();
  });

  $("btnBotCode").addEventListener("click", async () => {
    const out = $("botCodeOut");
    const s = settings.sync;
    if (!s.url) { out.innerHTML = '<span style="color:var(--muted)">Сначала включи синхронизацию: Настройки → Облачная синхронизация.</span>'; return; }
    out.textContent = "Запрашиваю код…";
    try {
      const r = await fetch(s.url.replace(/\/+$/, "") + "/api/bot-code?familyId=" + encodeURIComponent(s.familyId));
      const d = await r.json();
      if (d.ok && d.code) {
        out.innerHTML = `Код семьи: <b style="font-size:1.25rem;letter-spacing:3px;color:var(--primary)">${d.code}</b><br>Отправь боту сообщение: <b>/start ${d.code}</b>`;
      } else {
        out.innerHTML = `<span style="color:var(--danger)">${escapeHtml(d.error || "Ошибка сервера")}</span>`;
      }
    } catch (err) {
      out.innerHTML = `<span style="color:var(--danger)">Сервер недоступен: ${escapeHtml(err.message)}</span>`;
    }
  });

  document.querySelectorAll('input[name="defCur"]').forEach((r) => {
    r.addEventListener("change", () => {
      settings.defaultCurrency = document.querySelector('input[name="defCur"]:checked').value;
      save();
      updateBudgetHint();
    });
  });
}

function initTheme() {
  const saved = localStorage.getItem("subtrack.theme");
  const theme = saved || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = theme;
  $("btnTheme").textContent = theme === "dark" ? "☀️" : "🌙";
  $("btnTheme").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    $("btnTheme").textContent = next === "dark" ? "☀️" : "🌙";
    localStorage.setItem("subtrack.theme", next);
  });
}

function updateBudgetHint() {
  const spent = totalsByCurrency(monthlyCost).find(([c]) => c === settings.defaultCurrency);
  $("budgetHint").textContent = `Текущие расходы в ${settings.defaultCurrency}: ${fmtMoney(spent ? spent[1] : 0, settings.defaultCurrency)}`;
}

function init() {
  load();
  $("reminderDays").value = settings.reminderDays;
  $("monthlyBudget").value = settings.monthlyBudget || "";
  document.querySelector(`input[name="defCur"][value="${settings.defaultCurrency}"]`).checked = true;
  const catFilter = $("filterCategory");
  catFilter.innerHTML = `<option value="all">Все категории</option>` + CATEGORIES.map((c) => `<option value="${c.id}">${c.icon} ${c.name}</option>`).join("");
  calMonth = new Date();
  initTheme();
  initEvents();
  renderAll();
  updateBudgetHint();
}

init();