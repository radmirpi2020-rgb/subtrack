import { useEffect, useMemo, useRef, useState } from "react";
import {
  CATEGORIES, COLORS, PERIOD_LABEL, STATUS_LABEL, categoryById, uid, toISO, parseISO, addDays,
  nextDate, nextDateAfter, daysUntil, monthlyCost, yearlyCost, totalsByCurrency, fmtTotals, fmtMoney, fmtDate,
  memberName, priceRise, chargesInMonth, parseStatement, detectRecurring, guessCategory, SAMPLE_STATEMENT,
  loadData, saveData, downloadBlob, demoData,
} from "./lib.js";

const TABS = [
  { id: "subscriptions", label: "Подписки" },
  { id: "calendar", label: "Календарь" },
  { id: "stats", label: "Статистика" },
  { id: "reports", label: "Отчёты" },
  { id: "settings", label: "Настройки" },
];

function Summary({ subs, settings }) {
  const now = new Date();
  const monthName = now.toLocaleString("ru-RU", { month: "long" }).replace(/^[а-я]/, (c) => c.toUpperCase());
  const monthTotals = totalsByCurrency(subs, monthlyCost);
  const yearTotals = totalsByCurrency(subs, yearlyCost);
  const act = subs.filter((s) => s.status === "active");
  const paused = subs.filter((s) => s.status === "paused").length;
  const budget = Number(settings.monthlyBudget) || 0;
  const spent = budget ? (monthTotals.find(([c]) => c === settings.defaultCurrency) || [null, 0])[1] : 0;
  const pct = budget ? Math.min(100, Math.round((spent / budget) * 100)) : 0;
  const over = budget > 0 && spent > budget;

  let nearest = null;
  for (const s of act) {
    const d = nextDate(s);
    if (!nearest || d < nearest.d) nearest = { s, d };
  }

  return (
    <div>
      <div className="summary">
      <div className="summary-block">
        <div className="summary-label">В {monthName}</div>
        <div className="summary-value">{monthTotals.length ? fmtTotals(monthTotals) : "0 ₽"}</div>
      </div>
      <div className="summary-block">
        <div className="summary-label">В год</div>
        <div className="summary-value">{yearTotals.length ? fmtTotals(yearTotals) : "0 ₽"}</div>
      </div>
      <div className="summary-block">
        <div className="summary-label">Активных подписок</div>
        <div className="summary-value">{act.length}</div>
        {paused > 0 && <div className="summary-sub">+ {paused} приостановлено</div>}
      </div>
      <div className="summary-block">
        <div className="summary-label">Ближайшее списание</div>
        {nearest ? (
          <>
            <div className="summary-next-line">
              {fmtDate(nearest.d)} · {nearest.s.name} · {fmtMoney(nearest.s.price, nearest.s.currency)}
            </div>
            <div className="summary-sub">
              {daysUntil(nearest.d) === 0 ? "сегодня" : daysUntil(nearest.d) === 1 ? "завтра" : `через ${daysUntil(nearest.d)} дн.`}
            </div>
          </>
        ) : (
          <div className="summary-next-line">—</div>
        )}
      </div>
    </div>
    {budget > 0 && (
      <div className="budget-bar">
        <div className="budget-label">
          {over
            ? `⚠️ Превышение бюджета: потрачено ${fmtMoney(spent, settings.defaultCurrency)} из ${fmtMoney(budget, settings.defaultCurrency)}`
            : `Бюджет на месяц: потрачено ${fmtMoney(spent, settings.defaultCurrency)} из ${fmtMoney(budget, settings.defaultCurrency)} (${pct}%)`}
        </div>
        <div className="budget-track">
          <div className={`budget-fill${over ? " over" : pct >= 80 ? " warn" : ""}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
    )}
  </div>
);
}

function Upcoming({ subs, limit = 5, reminderDays }) {
  const items = subs
    .filter((s) => s.status === "active")
    .map((s) => ({ s, d: nextDate(s) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, limit);

  if (!items.length) {
    return <ul className="upcoming-list"><li className="upcoming-item" style={{ color: "var(--muted)" }}>Платежей нет</li></ul>;
  }
  return (
    <ul className="upcoming-list">
      {items.map(({ s, d }) => {
        const cat = categoryById(s.category);
        const diff = daysUntil(d);
        const when = diff <= 0 ? "сегодня" : diff === 1 ? "завтра" : fmtDate(d);
        return (
          <li className="upcoming-item" key={s.id}>
            <span className="icon" style={{ background: cat.color + "1a" }}>{cat.icon}</span>
            <div>
              <div style={{ fontWeight: 600 }}>{s.name}</div>
              <div className="u-date">{fmtDate(d)}</div>
            </div>
            <div className="u-right">
              <div className="u-price">{fmtMoney(s.price, s.currency)}</div>
              <div className="u-tag">{when}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function SubCard({ sub, members, reminderDays, onEdit, onDelete }) {
  const cat = categoryById(sub.category);
  const d = nextDate(sub);
  const diff = daysUntil(d);
  const soon = sub.status === "active" && diff >= 0 && diff <= reminderDays;
  const rise = priceRise(sub);
  let nextText = `Следующее списание: ${fmtDate(d)}`;
  if (sub.status === "active") {
    if (diff === 0) nextText += " · сегодня";
    else if (diff === 1) nextText += " · завтра";
    else nextText += ` · через ${diff} дн.`;
  } else if (sub.status === "paused") nextText = "Приостановлена";
  else nextText = "Отменена";

  return (
    <div className="sub-card" style={{ "--cat": cat.color }}>
      <span className="icon" style={{ background: cat.color + "1a" }}>{cat.icon}</span>
      <div className="sub-main">
        <div className="sub-name">
          {sub.name}
          <span className={`badge ${sub.status}`}>{STATUS_LABEL[sub.status].toLowerCase()}</span>
          <span className="badge member">{memberName(sub, members)}</span>
          {soon && <span className="badge soon">скоро списание</span>}
        </div>
        <div className="sub-meta">{cat.name}{rise && <span className="rise-info">⚠ {rise}</span>}</div>
      </div>
      <div className="sub-right">
        <div className="sub-price">{fmtMoney(sub.price, sub.currency)} {PERIOD_LABEL[sub.period]}</div>
        <div className="sub-next">{nextText}</div>
      </div>
      <div className="sub-actions">
        <button className="icon-btn" title="Редактировать" onClick={() => onEdit(sub)}>✏️</button>
        <button className="icon-btn danger" title="Удалить" onClick={() => onDelete(sub)}>🗑️</button>
      </div>
    </div>
  );
}

function SubscriptionsView({ subs, settings, filterStatus, setFilterStatus, filterCategory, setFilterCategory, onEdit, onDelete, onAdd }) {
  const list = useMemo(() => {
    let l = [...subs];
    if (filterStatus !== "all") l = l.filter((s) => s.status === filterStatus);
    if (filterCategory !== "all") l = l.filter((s) => s.category === filterCategory);
    l.sort((a, b) => {
      if (a.status !== b.status) return a.status === "active" ? -1 : 1;
      return nextDate(a) - nextDate(b);
    });
    return l;
  }, [subs, filterStatus, filterCategory]);

  const soonCount = subs.filter((s) => s.status === "active" && daysUntil(nextDate(s)) <= settings.reminderDays && daysUntil(nextDate(s)) >= 0).length;

  return (
    <>
      <Summary subs={subs} settings={settings} />
      {soonCount > 0 && (
        <div className="reminder-banner">🔔 Напоминания: списания в ближайшие {settings.reminderDays} дн. — {soonCount} шт. См. «Ближайшие платежи» ниже.</div>
      )}
      <div className="upcoming">
        <h2>Ближайшие платежи</h2>
        <Upcoming subs={subs} reminderDays={settings.reminderDays} />
      </div>
      <div className="subs-head">
        <h2>Подписки</h2>
        <div className="filter-row">
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="all">Все статусы</option>
            <option value="active">Активны</option>
            <option value="paused">Приостановлены</option>
            <option value="cancelled">Отменены</option>
          </select>
          <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
            <option value="all">Все категории</option>
            {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
          </select>
        </div>
      </div>
      <div className="subs-list">
        {list.map((s) => <SubCard key={s.id} sub={s} members={settings.members} reminderDays={settings.reminderDays} onEdit={onEdit} onDelete={onDelete} />)}
      </div>
      {!subs.length && <div className="empty">Подписок пока нет.<br />Нажмите «+ Добавить», чтобы создать первую.</div>}
    </>
  );
}

function DayCell({ day, out, isToday, isSelected, dots, onClick }) {
  return (
    <div
      className={`cal-day${out ? " out" : ""}${isToday ? " today" : ""}${isSelected ? " selected" : ""}`}
      onClick={onClick}
    >
      {day}
      {dots.length > 0 && <div className="cal-dots">{dots.map((s, i) => <span key={i} className="cal-dot" style={{ background: categoryById(s.category).color }} />)}</div>}
    </div>
  );
}

function CalendarView({ subs }) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState(null);

  const byDay = useMemo(() => {
    const year = month.getFullYear();
    const m = month.getMonth();
    const daysInMonth = new Date(year, m + 1, 0).getDate();
    const map = new Map();
    for (const s of subs.filter((x) => x.status === "active")) {
      let d = nextDate(s);
      for (let i = 0; i < 60; i++) {
        if (d.getFullYear() === year && d.getMonth() === m) {
          if (!map.has(d.getDate())) map.set(d.getDate(), []);
          map.get(d.getDate()).push(s);
        }
        if (d > new Date(year, m, daysInMonth)) break;
        d = nextDateAfter(d, s.period);
      }
    }
    return map;
  }, [subs, month]);

  const title = month.toLocaleDateString("ru-RU", { month: "long", year: "numeric" }).replace(/^[а-я]/, (c) => c.toUpperCase());
  const year = month.getFullYear();
  const m = month.getMonth();
  const firstDow = (new Date(year, m, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, m + 1, 0).getDate();
  const prevDays = new Date(year, m, 0).getDate();
  const t = new Date();

  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push({ day: prevDays - firstDow + 1 + i, out: true });
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, m, day);
    cells.push({
      day, out: false,
      isToday: toISO(date) === toISO(t),
      isSelected: selectedDay && toISO(selectedDay) === toISO(date),
      dots: byDay.get(day) || [],
      onClick: () => setSelectedDay(date),
    });
  }
  const trailing = (firstDow + daysInMonth) % 7;
  for (let i = 1; trailing > 0 && i <= 7 - trailing; i++) cells.push({ day: i, out: true });

  const usedCats = [...new Map(subs.filter((s) => s.status === "active").map((s) => [s.category, categoryById(s.category)])).values()];
  const selectedItems = selectedDay && selectedDay.getFullYear() === year && selectedDay.getMonth() === m ? byDay.get(selectedDay.getDate()) || [] : null;

  return (
    <div>
      <div className="cal-head">
        <button className="btn" onClick={() => { setMonth(new Date(year, m - 1, 1)); setSelectedDay(null); }}>←</button>
        <div className="cal-title">{title}</div>
        <button className="btn" onClick={() => { setMonth(new Date(year, m + 1, 1)); setSelectedDay(null); }}>→</button>
      </div>
      <div className="cal-grid">
        {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((d) => <div className="cal-dow" key={d}>{d}</div>)}
        {cells.map((c, i) => <DayCell key={i} {...c} />)}
      </div>
      <div className="cal-legend">
        {usedCats.map((c) => <span key={c.id}><i style={{ background: c.color }} />{c.icon} {c.name}</span>)}
      </div>
      {selectedItems && (
        <div className="cal-selected">
          <h3>{selectedDay.toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}</h3>
          <ul>
            {selectedItems.length ? selectedItems.map((s) => (
              <li key={s.id}>{categoryById(s.category).icon} <b>{s.name}</b> — {fmtMoney(s.price, s.currency)}</li>
            )) : <li style={{ color: "var(--muted)" }}>Списаний нет</li>}
          </ul>
        </div>
      )}
      <div className="upcoming">
        <h2>Ближайшие платежи</h2>
        <Upcoming subs={subs} limit={10} reminderDays={3} />
      </div>
    </div>
  );
}

function StatsView({ subs }) {
  const catCosts = CATEGORIES.map((cat) => ({ cat, cost: 0, count: 0 }));
  const statusCount = { active: 0, paused: 0, cancelled: 0 };
  const periodCount = { week: 0, month: 0, quarter: 0, year: 0 };

  for (const s of subs) {
    if (s.status === "cancelled") continue;
    const row = catCosts.find((x) => x.cat.id === s.category);
    row.cost += monthlyCost(s);
    row.count++;
    statusCount[s.status]++;
    periodCount[s.period]++;
  }

  const top = catCosts.filter((x) => x.cost > 0 || x.count > 0).sort((a, b) => b.cost - a.cost);
  const maxCost = Math.max(1, ...top.map((x) => x.cost));
  const totalSubs = subs.length || 1;

  return (
    <div>
      <h2>Расходы по категориям в месяц</h2>
      {top.length ? top.map(({ cat, cost, count }) => (
        <div className="bar-row" key={cat.id}>
          <div className="bar-label">{cat.icon} {cat.name}</div>
          <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(2, (cost / maxCost) * 100)}%`, background: cat.color }} /></div>
          <div className="bar-value">{fmtMoney(cost, "₽")} · {count}</div>
        </div>
      )) : <div className="stat-card" style={{ color: "var(--muted)" }}>Нет данных</div>}
      <h2>Статусы</h2>
      <div className="stat-card">
        {Object.entries(statusCount).map(([k, v]) => (
          <div className="stat-line" key={k}><span>{STATUS_LABEL[k]}</span><b>{v} · {Math.round((v / totalSubs) * 100)}%</b></div>
        ))}
      </div>
      <h2>Доля периодов оплаты</h2>
      <div className="stat-card">
        {Object.entries(periodCount).map(([k, v]) => (
          <div className="stat-line" key={k}><span>{PERIOD_LABEL[k]}</span><b>{v}</b></div>
        ))}
      </div>
    </div>
  );
}

function ReportsView({ subs, settings }) {
  const now = new Date();
  const months = useMemo(() => {
    const out = [];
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
        byCat.set(s.category, (byCat.get(s.category) || 0) + v);
      }
      maxTotal = Math.max(maxTotal, total);
      out.push({ d, total, byCat });
    }
    return { out, maxTotal };
  }, [subs]);

  const rises = subs.map((s) => ({ s, rise: priceRise(s) })).filter((x) => x.rise);
  const yearTotal = months.out.reduce((a, m) => a + m.total, 0);
  const yearByCat = new Map();
  for (const m of months.out) for (const [id, v] of m.byCat) yearByCat.set(id, (yearByCat.get(id) || 0) + v);

  const byMember = new Map();
  for (const m of months.out) {
    for (const s of subs) {
      if (s.status === "cancelled") continue;
      const v = chargesInMonth(s, m.d.getFullYear(), m.d.getMonth());
      if (v <= 0) continue;
      byMember.set(memberName(s, settings.members), (byMember.get(memberName(s, settings.members)) || 0) + v);
    }
  }
  const mMax = Math.max(1, ...[...byMember.values()]);

  return (
    <div>
      <h2>Предупреждения о росте стоимости</h2>
      {rises.length ? (
        <div className="stat-card">
          {rises.map(({ s, rise }) => (
            <div className="stat-line" key={s.id}><span>{categoryById(s.category).icon} {s.name}</span><b style={{ color: "#b45309" }}>⚠ {rise}</b></div>
          ))}
        </div>
      ) : <div className="stat-card" style={{ color: "var(--muted)" }}>Повышений не обнаружено</div>}

      <h2>По месяцам (12 месяцев)</h2>
      {months.out.map(({ d, total, byCat }) => {
        const parts = [...byCat.entries()].map(([id, v]) => {
          const cat = categoryById(id);
          return (
            <span key={id} style={{ display: "inline-flex", alignItems: "center", gap: 5, marginRight: 10 }}>
              <i style={{ width: 8, height: 8, borderRadius: "50%", background: cat.color, display: "inline-block" }} />
              {cat.name} {fmtMoney(v, "₽")}
            </span>
          );
        });
        const label = d.toLocaleDateString("ru-RU", { month: "long", year: "numeric" }).replace(/^[а-я]/, (c) => c.toUpperCase());
        return (
          <div key={d.toISOString()}>
            <div className="bar-row">
              <div className="bar-label">{label}</div>
              <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(2, (total / months.maxTotal) * 100)}%`, background: "var(--primary)" }} /></div>
              <div className="bar-value">{fmtMoney(total, "₽")}</div>
            </div>
            <div className="report-detail">{parts.length ? parts : <span style={{ color: "var(--muted)" }}>нет списаний</span>}</div>
          </div>
        );
      })}

      <h2>Итого за 12 месяцев</h2>
      <div className="stat-card">
        <div className="stat-line"><span>Итого за 12 месяцев</span><b style={{ fontSize: "1.05rem" }}>{fmtMoney(yearTotal, "₽")}</b></div>
        {[...yearByCat.entries()].map(([id, v]) => {
          const cat = categoryById(id);
          return <div className="stat-line" key={id}><span>{cat.icon} {cat.name}</span><b>{fmtMoney(v, "₽")}</b></div>;
        })}
      </div>

      <h2>Расходы по участникам</h2>
      {byMember.size ? [...byMember.entries()].sort((a, b) => b[1] - a[1]).map(([name, v]) => (
        <div className="bar-row" key={name}>
          <div className="bar-label">{name}</div>
          <div className="bar-track"><div className="bar-fill" style={{ width: `${(v / mMax) * 100}%`, background: "#0d9488" }} /></div>
          <div className="bar-value">{fmtMoney(v, "₽")}</div>
        </div>
      )) : <div className="stat-card" style={{ color: "var(--muted)" }}>Нет данных</div>}
    </div>
  );
}

function SettingsView({ subs, settings, onChangeSettings, onExportCsv, onExportJson, onImportJson, onLoadDemo, onClearAll, onSyncNow, onAddMember, onRemoveMember, onPickBankFile, onLoadSampleBank }) {
  const fileRef = useRef(null);
  const bankRef = useRef(null);
  const [memberInput, setMemberInput] = useState("");
  const s = settings.sync;

  const saveSettings = (patch) => onChangeSettings({ ...patch, updatedAt: Date.now() });

  return (
    <div>
      <h2>Облачная синхронизация</h2>
      <div className="settings-group sync-group">
        <label><input type="checkbox" checked={s.enabled} onChange={(e) => saveSettings({ sync: { ...s, enabled: e.target.checked, error: "" } })} /> Включить синхронизацию</label>
        <input style={{ width: 200 }} value={s.url} onChange={(e) => saveSettings({ sync: { ...s, url: e.target.value } })} placeholder="http://localhost:3001" />
        <input style={{ width: 120 }} value={s.familyId} onChange={(e) => saveSettings({ sync: { ...s, familyId: e.target.value } })} placeholder="family1" />
        <button className="btn" onClick={onSyncNow}>Синхронизировать сейчас</button>
        <div style={{ fontSize: ".8rem", color: "var(--muted)", width: "100%" }}>
          {s.error ? `⚠ Ошибка: ${s.error}` : s.lastSync ? `Синхронизировано: ${new Date(s.lastSync).toLocaleString("ru-RU")} · семья «${s.familyId}»` : "Синхронизация выключена"}
        </div>
      </div>
      <h2>Участники семейного бюджета</h2>
      <div className="settings-group">
        <input style={{ width: 180 }} value={memberInput} onChange={(e) => setMemberInput(e.target.value)} placeholder="Имя участника" />
        <button className="btn" onClick={() => { onAddMember(memberInput); setMemberInput(""); }}>Добавить</button>
        <div style={{ width: "100%", display: "flex", gap: 8, flexWrap: "wrap" }}>
          {settings.members.map((m, i) => (
            <span className="member-chip" key={m}>
              {m}
              {i > 0 && <button className="icon-btn" title="Удалить" onClick={() => onRemoveMember(i)}>✕</button>}
            </span>
          ))}
        </div>
      </div>
      <h2>Импорт банковской выписки</h2>
      <div className="settings-group">
        <button className="btn" onClick={() => bankRef.current.click()}>Импорт CSV из банка</button>
        <input ref={bankRef} type="file" accept=".csv,.txt" hidden onChange={(e) => { if (e.target.files[0]) onPickBankFile(e.target.files[0]); e.target.value = ""; }} />
        <button className="btn btn-ghost" onClick={onLoadSampleBank}>Пример выписки</button>
        <div style={{ width: "100%", fontSize: ".8rem", color: "var(--muted)" }}>Формат: колонки «дата», «описание», «сумма» (разделители ; , или таб). Повторяющиеся платежи будут найдены автоматически.</div>
      </div>
      <h2>Данные</h2>
      <div className="settings-group">
        <button className="btn" onClick={onExportCsv}>Экспорт в CSV</button>
        <button className="btn" onClick={onExportJson}>Резервная копия (JSON)</button>
        <button className="btn" onClick={() => fileRef.current.click()}>Импорт из JSON</button>
        <input ref={fileRef} type="file" accept=".json" hidden onChange={(e) => { if (e.target.files[0]) onImportJson(e.target.files[0]); e.target.value = ""; }} />
        <button className="btn btn-ghost" onClick={onLoadDemo}>Загрузить примеры</button>
        <button className="btn btn-danger" onClick={onClearAll}>Очистить всё</button>
      </div>
      <h2>Бюджет на месяц</h2>
      <div className="settings-group">
        <input style={{ width: 180 }} type="number" min="0" step="100" placeholder="0 — без лимита"
          value={settings.monthlyBudget || ""}
          onChange={(e) => saveSettings({ monthlyBudget: Math.max(0, Number(e.target.value) || 0) })} />
        <label style={{ fontSize: ".85rem", color: "var(--muted)" }}>в валюте по умолчанию</label>
      </div>
      <h2>Напоминания</h2>
      <div className="settings-group">
        <label>Напоминать о списании за
          <select value={settings.reminderDays} onChange={(e) => saveSettings({ reminderDays: parseInt(e.target.value, 10) })}>
            <option value="1">1 день</option>
            <option value="3">3 дня</option>
            <option value="7">7 дней</option>
          </select>
        </label>
      </div>
      <h2>Валюта по умолчанию</h2>
      <div className="settings-group">
        {["₽", "$", "€"].map((c) => (
          <label key={c}>
            <input type="radio" name="defCur" checked={settings.defaultCurrency === c} onChange={() => saveSettings({ defaultCurrency: c })} /> {c} {c === "₽" ? "Рубль" : c === "$" ? "Доллар" : "Евро"}
          </label>
        ))}
      </div>
    </div>
  );
}

function ImportModal({ candidates, defaultCurrency, onClose, onAdd }) {
  const [checkedSet, setCheckedSet] = useState(() => new Set(candidates.map((_, i) => i)));
  const toggle = (i) => setCheckedSet((prev) => {
    const next = new Set(prev);
    if (next.has(i)) next.delete(i); else next.add(i);
    return next;
  });
  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <h2>Обнаруженные повторяющиеся платежи</h2>
        <p style={{ fontSize: ".85rem", color: "var(--muted)", marginBottom: 10 }}>Отметьте платежи, которые нужно добавить как подписки.</p>
        {candidates.map((c, i) => {
          const cat = categoryById(guessCategory(c.desc));
          return (
            <label className="imp-item" key={c.key}>
              <input type="checkbox" checked={checkedSet.has(i)} onChange={() => toggle(i)} />
              <span className="icon" style={{ background: cat.color + "1a" }}>{cat.icon}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b>{c.desc}</b> · {fmtMoney(c.amount, defaultCurrency)} {PERIOD_LABEL[c.period]}
                <div className="u-tag">{c.count} списаний · следующее: {fmtDate(parseISO(c.nextDate))}</div>
              </span>
            </label>
          );
        })}
        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={() => setCheckedSet(new Set(candidates.map((_, i) => i)))}>Выбрать все</button>
          <button className="btn btn-primary" disabled={!checkedSet.size} onClick={() => onAdd([...checkedSet])}>Добавить выбранные</button>
          <button className="btn" onClick={onClose}>Отмена</button>
        </div>
      </div>
    </div>
  );
}

function SubModal({ sub, defaultCurrency, members, onSave, onClose }) {
  const [form, setForm] = useState(() => sub ? { ...sub } : {
    id: "", name: "", price: "", currency: defaultCurrency, period: "month", category: "other",
    nextDate: toISO(addDays(new Date(), 30)), status: "active", member: members[0], color: COLORS[0],
  });

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = (e) => {
    e.preventDefault();
    const data = {
      ...form,
      id: form.id || uid(),
      name: form.name.trim(),
      price: parseFloat(form.price) || 0,
    };
    if (!data.name || data.price <= 0 || !data.nextDate) return;
    onSave(data);
  };

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <h2>{sub ? "Редактировать подписку" : "Новая подписка"}</h2>
        <form onSubmit={submit}>
          <label>Название
            <input type="text" required maxLength="60" placeholder="Например, Музыка" value={form.name} onChange={(e) => set("name", e.target.value)} />
          </label>
          <div className="form-row">
            <label>Цена
              <input type="number" required min="0" step="0.01" placeholder="299" value={form.price} onChange={(e) => set("price", e.target.value)} />
            </label>
            <label>Валюта
              <select value={form.currency} onChange={(e) => set("currency", e.target.value)}>
                <option>₽</option><option>$</option><option>€</option>
              </select>
            </label>
          </div>
          <div className="form-row">
            <label>Период оплаты
              <select value={form.period} onChange={(e) => set("period", e.target.value)}>
                <option value="week">Неделя</option>
                <option value="month">Месяц</option>
                <option value="quarter">Квартал</option>
                <option value="year">Год</option>
              </select>
            </label>
            <label>Категория
              <select value={form.category} onChange={(e) => set("category", e.target.value)}>
                {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
              </select>
            </label>
          </div>
          <div className="form-row">
            <label>Дата следующего списания
              <input type="date" required value={form.nextDate} onChange={(e) => set("nextDate", e.target.value)} />
            </label>
            <label>Статус
              <select value={form.status} onChange={(e) => set("status", e.target.value)}>
                <option value="active">Активна</option>
                <option value="paused">Приостановлена</option>
                <option value="cancelled">Отменена</option>
              </select>
            </label>
          </div>
          <label>Участник
            <select value={form.member} onChange={(e) => set("member", e.target.value)}>
              {members.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label>Цвет
            <div className="color-row">
              {COLORS.map((c) => (
                <span key={c} className={`color-swatch${form.color === c ? " selected" : ""}`} style={{ background: c }} onClick={() => set("color", c)} />
              ))}
            </div>
          </label>
          <div className="modal-actions">
            <button type="submit" className="btn btn-primary">Сохранить</button>
            <button type="button" className="btn" onClick={onClose}>Отмена</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function App() {
  const [data, setData] = useState(() => loadData());
  const [tab, setTab] = useState("subscriptions");
  const [modalSub, setModalSub] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterCategory, setFilterCategory] = useState("all");
  const [importCandidates, setImportCandidates] = useState(null);
  const [pendingImport, setPendingImport] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);
  const toastTimer = useRef(null);
  const syncTimer = useRef(null);
  const lastPushed = useRef("");

  const { subs, settings } = data;

  useEffect(() => { saveData(subs, settings); }, [subs, settings]);

  useEffect(() => () => { clearTimeout(toastTimer.current); clearTimeout(syncTimer.current); }, []);

  const toast = (msg) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 2500);
  };

  const openEdit = (sub) => { setModalSub(sub); setModalOpen(true); };
  const openAdd = () => { setModalSub(null); setModalOpen(true); };

  const saveSub = (sub) => {
    setData((d) => {
      let list;
      if (d.subs.some((s) => s.id === sub.id)) {
        list = d.subs.map((s) => {
          if (s.id !== sub.id) return s;
          const entry = { date: toISO(new Date()), price: sub.price, oldPrice: s.price };
          return { ...sub, updatedAt: Date.now(), history: [...(s.history || []), entry].slice(-40) };
        });
      } else {
        list = [...d.subs, { ...sub, updatedAt: Date.now() }];
      }
      return { ...d, subs: list };
    });
    setModalOpen(false);
    toast("Сохранено");
  };

  const deleteSub = (sub) => {
    if (!window.confirm(`Удалить подписку «${sub.name}»?`)) return;
    setData((d) => ({ ...d, subs: d.subs.filter((s) => s.id !== sub.id) }));
    toast("Подписка удалена");
  };

  const changeSettings = (patch) => setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }));

  const addMember = (name) => {
    const n = (name || "").trim();
    if (!n) { toast("Введите имя"); return; }
    if (settings.members.includes(n)) { toast("Такой участник уже есть"); return; }
    setData((d) => ({ ...d, settings: { ...d.settings, members: [...d.settings.members, n] } }));
    toast("Участник добавлен");
  };

  const removeMember = (i) => {
    if (!window.confirm("Удалить участника? Его подписки останутся.")) return;
    setData((d) => ({ ...d, settings: { ...d.settings, members: d.settings.members.filter((_, j) => j !== i) } }));
    toast("Участник удалён");
  };

  const importCandidatesToSubs = (indexes) => {
    setData((d) => {
      const add = indexes.map((i) => {
        const c = pendingImport.candidates[i];
        return {
          id: uid(), name: c.desc, price: c.amount, currency: d.settings.defaultCurrency,
          period: c.period, category: guessCategory(c.desc), nextDate: c.nextDate,
          status: "active", member: d.settings.members[0], color: COLORS[Math.floor(Math.random() * COLORS.length)],
          updatedAt: Date.now(), history: [{ date: toISO(new Date()) }],
        };
      });
      return { ...d, subs: [...d.subs, ...add] };
    });
    setPendingImport(null);
    setImportCandidates(null);
    toast(`Добавлено: ${indexes.length}`);
  };

  const analyzeStatement = (text) => {
    const ops = parseStatement(text);
    if (!ops.length) { toast("Не удалось разобрать выписку"); return; }
    const cands = detectRecurring(ops, new Date());
    if (!cands.length) { toast("Повторяющиеся платежи не найдены"); return; }
    setPendingImport({ candidates: cands, ops });
    setImportCandidates(cands.map((c) => ({ ...c, key: c.desc + c.amount + c.period })));
  };

  const pickBankFile = (file) => {
    const reader = new FileReader();
    reader.onload = () => analyzeStatement(reader.result);
    reader.readAsText(file);
  };

  const loadSampleBank = () => analyzeStatement(SAMPLE_STATEMENT);

  const pushNow = () => {
    const s = settings.sync;
    if (!s.enabled) { toast("Синхронизация выключена"); return; }
    if (!s.url || !s.familyId) { toast("Укажите адрес сервера и семью"); return; }
    const payload = JSON.stringify({
      familyId: s.familyId,
      subs: subs.map(({ history, ...rest }) => rest),
      settings: { ...settings, sync: undefined },
      clientId: (s.clientId || "web"),
    });
    fetch(s.url + "/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
    })
      .then((r) => {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then((res) => {
        lastPushed.current = payload;
        const syncPatch = {
          sync: {
            ...s,
            enabled: true,
            error: "",
            lastSync: Date.now(),
            clientId: s.clientId || "web",
          },
        };
        setData((d) => {
          const mergedSubs = (res.subs || []).map((rs) => {
            const local = (d.subs).find((ls) => ls.id === rs.id);
            const pick = local && local.updatedAt > rs.updatedAt ? local : rs;
            if (local && local.history && !pick.history) pick.history = local.history;
            return pick;
          });
          for (const ls of d.subs) {
            if (!mergedSubs.some((ms) => ms.id === ls.id)) mergedSubs.push(ls);
          }
          const mSettings = { ...d.settings, ...(res.settings || {}), ...syncPatch };
          return { ...d, subs: mergedSubs, settings: mSettings };
        });
        toast("Синхронизировано");
      })
      .catch((err) => {
        setData((d) => ({ ...d, settings: { ...d.settings, sync: { ...d.settings.sync, error: String(err.message || err) } } }));
        toast("Ошибка синхронизации");
      });
  };

  useEffect(() => {
    if (!settings.sync || !settings.sync.enabled) return;
    if (!settings.sync.url || !settings.sync.familyId) return;
    if (settings.sync.error) return;
    const payload = JSON.stringify({
      familyId: settings.sync.familyId,
      subs: subs.map(({ history, ...rest }) => rest),
      settings: { ...settings, sync: undefined },
      clientId: (settings.sync.clientId || "web"),
    });
    if (payload === lastPushed.current) return;
    clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(() => {
      lastPushed.current = payload;
      fetch(settings.sync.url + "/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      }).catch(() => {});
    }, 1200);
  }, [subs, settings]);

  const exportCsv = () => {
    if (!subs.length) { toast("Нет данных для экспорта"); return; }
    const header = ["Название", "Категория", "Цена", "Валюта", "Период", "Следующее списание", "Статус", "Участник", "Цвет"];
    const rows = subs.map((s) => [s.name, categoryById(s.category).name, s.price, s.currency, PERIOD_LABEL[s.period], s.nextDate, STATUS_LABEL[s.status], memberName(s, settings.members), s.color]);
    const csv = [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    downloadBlob("\uFEFF" + csv, `subscriptions_${toISO(new Date())}.csv`, "text/csv;charset=utf-8");
    toast("CSV выгружен");
  };

  const exportJson = () => {
    downloadBlob(JSON.stringify(data, null, 2), `subscriptions_backup_${toISO(new Date())}.json`, "application/json");
    toast("Резервная копия сохранена");
  };

  const importJson = (file) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!Array.isArray(parsed.subs)) throw new Error("bad format");
        setData({ subs: parsed.subs, settings: { ...settings, ...(parsed.settings || {}) } });
        toast("Данные импортированы");
      } catch {
        toast("Ошибка: неверный файл");
      }
    };
    reader.readAsText(file);
  };

  const loadDemo = () => {
    if (subs.length && !window.confirm("Заменить текущие данные примерами?")) return;
    setData((d) => ({ ...d, subs: demoData() }));
    toast("Примеры загружены");
  };

  const clearAll = () => {
    if (!subs.length) { toast("Данных нет"); return; }
    if (!window.confirm("Удалить все подписки?")) return;
    setData((d) => ({ ...d, subs: [] }));
    toast("Данные очищены");
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <h1>Учёт подписок</h1>
          <button className="btn btn-primary" onClick={openAdd}>+ Добавить</button>
        </div>
      </header>

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={`tab${tab === t.id ? " active" : ""}`} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </nav>

      <main className="container">
        {tab === "subscriptions" && (
          <SubscriptionsView
            subs={subs} settings={settings}
            filterStatus={filterStatus} setFilterStatus={setFilterStatus}
            filterCategory={filterCategory} setFilterCategory={setFilterCategory}
            onEdit={openEdit} onDelete={deleteSub} onAdd={openAdd}
          />
        )}
        {tab === "calendar" && <CalendarView subs={subs} />}
        {tab === "stats" && <StatsView subs={subs} />}
        {tab === "reports" && <ReportsView subs={subs} settings={settings} />}
        {tab === "settings" && (
          <SettingsView
            subs={subs} settings={settings} onChangeSettings={changeSettings}
            onExportCsv={exportCsv} onExportJson={exportJson} onImportJson={importJson}
            onLoadDemo={loadDemo} onClearAll={clearAll} onSyncNow={pushNow}
            onAddMember={addMember} onRemoveMember={removeMember}
            onPickBankFile={pickBankFile} onLoadSampleBank={loadSampleBank}
          />
        )}
      </main>

      {modalOpen && <SubModal sub={modalSub} defaultCurrency={settings.defaultCurrency} members={settings.members} onSave={saveSub} onClose={() => setModalOpen(false)} />}

      {importCandidates && (
        <ImportModal
          candidates={importCandidates}
          defaultCurrency={settings.defaultCurrency}
          onClose={() => { setImportCandidates(null); setPendingImport(null); }}
          onAdd={importCandidatesToSubs}
        />
      )}

      {toastMsg && <div className="toast">{toastMsg}</div>}
    </>
  );
}