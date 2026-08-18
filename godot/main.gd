extends Control

const SAVE_PATH := "user://subtrack_save.json"
const EDIT_SCENE := preload("res://edit.tscn")

const CAT_IDS := ["music", "video", "storage", "games", "fitness", "news", "other"]
const CAT_NAMES := ["Музыка", "Кино и видео", "Облако", "Игры", "Фитнес", "Новости и книги", "Другое"]
const CAT_COLORS := [
	Color("7c3aed"), Color("e11d48"), Color("2563eb"), Color("8b5cf6"),
	Color("059669"), Color("d97706"), Color("64748b"),
]
const COLORS := [
	Color("7c3aed"), Color("e11d48"), Color("2563eb"), Color("059669"),
	Color("d97706"), Color("0891b2"), Color("db2777"), Color("65a30d"),
	Color("64748b"), Color("ea580c"),
]
const PERIOD_LABELS := {"week": "в неделю", "month": "в месяц", "quarter": "в квартал", "year": "в год"}
const MONTH_FACTOR := {"week": 52.0 / 12.0, "month": 1.0, "quarter": 1.0 / 3.0, "year": 1.0 / 12.0}
const YEAR_FACTOR := {"week": 52.0, "month": 12.0, "quarter": 4.0, "year": 1.0}
const STATUSES := {"active": "Активна", "paused": "Приостановлена", "cancelled": "Отменена"}
const MONTHS := ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"]
const MONTHS_GEN := ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"]

const SAMPLE_STATEMENT := "Дата;Описание;Сумма\n01.01.2026;Музыка подписка;−299\n05.01.2026;Кофе у дома;−240\n08.01.2026;Киносервис;−799\n10.01.2026;Стриминг музыки;−299\n15.01.2026;Облачное хранилище 200 ГБ;−139\n18.01.2026;Журнал Технологии;−249\n20.01.2026;Игровой пакет сезон;−499\n01.02.2026;Музыка подписка;−299\n08.02.2026;Киносервис;−799\n10.02.2026;Стриминг музыки;−299\n15.02.2026;Облачное хранилище 200 ГБ;−139\n18.02.2026;Журнал Технологии;−249\n20.02.2026;Игровой пакет сезон;−499\n25.02.2026;Аптека;−850\n01.03.2026;Музыка подписка;−299\n08.03.2026;Киносервис;−799\n10.03.2026;Стриминг музыки;−299\n15.03.2026;Облачное хранилище 200 ГБ;−139\n18.03.2026;Журнал Технологии;−249\n20.03.2026;Игровой пакет сезон;−499\n10.03.2026;Последнее кафе;−640"

var subs: Array = []
var settings := {"defaultCurrency": "₽", "reminderDays": 3, "members": ["Семья"], "sync": {"enabled": false, "url": "", "familyId": "", "clientId": "godot", "lastSync": 0, "error": ""}}

var cal_year: int
var cal_month: int
var sel_day: Dictionary = {}
var edit_popup: PopupPanel
var toast_timer: Timer

var sum_lbl := {}
var budget_panel: PanelContainer
var budget_lbl: Label
var budget_bar: ProgressBar
var upcoming_box: VBoxContainer
var subs_box: VBoxContainer
var cal_title: Label
var cal_grid: GridContainer
var cal_sel: Label
var cal_legend: Label
var stats_box: VBoxContainer
var stats_status: Label
var stats_periods: Label
var rem_op: OptionButton
var cur_op: OptionButton
var toast_lbl: Label
var report_rises: VBoxContainer
var report_months: VBoxContainer
var report_year: Label
var report_members: VBoxContainer
var sync_chk: CheckButton
var sync_url: LineEdit
var sync_fam: LineEdit
var sync_lbl: Label
var member_input: LineEdit
var members_box: VBoxContainer
var http: HTTPRequest
var sync_timer: Timer
var last_pushed := ""
var import_popup: PopupPanel
var import_box: VBoxContainer
var import_items: Array = []
var import_cands: Array = []

func _ready() -> void:
	_load()
	var t := _today()
	cal_year = t["y"]
	cal_month = t["m"]
	_build_ui()
	edit_popup = EDIT_SCENE.instantiate()
	add_child(edit_popup)
	edit_popup.saved.connect(_on_sub_saved)
	_build_toast()
	_build_net()
	_build_import_popup()
	_refresh_all()

func _build_ui() -> void:
	var root_mc := MarginContainer.new()
	root_mc.set_anchors_preset(Control.PRESET_FULL_RECT)
	root_mc.add_theme_constant_override("margin_left", 14)
	root_mc.add_theme_constant_override("margin_right", 14)
	root_mc.add_theme_constant_override("margin_top", 10)
	root_mc.add_theme_constant_override("margin_bottom", 10)
	add_child(root_mc)

	var vb := VBoxContainer.new()
	root_mc.add_child(vb)

	var header := HBoxContainer.new()
	vb.add_child(header)
	var title := Label.new()
	title.text = "Учёт подписок"
	title.add_theme_font_size_override("font_size", 22)
	title.add_theme_color_override("font_color", Color("4f46e5"))
	header.add_child(title)
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header.add_child(spacer)
	var add_btn := Button.new()
	add_btn.text = "+ Добавить"
	add_btn.pressed.connect(_on_add)
	header.add_child(add_btn)

	var tabs := TabContainer.new()
	tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	vb.add_child(tabs)

	tabs.add_child(_build_subs_tab())
	tabs.add_child(_build_cal_tab())
	tabs.add_child(_build_stats_tab())
	tabs.add_child(_build_reports_tab())
	tabs.add_child(_build_settings_tab())
	tabs.set_tab_title(0, "Подписки")
	tabs.set_tab_title(1, "Календарь")
	tabs.set_tab_title(2, "Статистика")
	tabs.set_tab_title(3, "Отчёты")
	tabs.set_tab_title(4, "Настройки")

func _panel_style(bg := Color(1, 1, 1), radius := 10.0) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.set_corner_radius_all(int(radius))
	sb.content_margin_left = 12.0
	sb.content_margin_right = 12.0
	sb.content_margin_top = 10.0
	sb.content_margin_bottom = 10.0
	return sb

func _build_subs_tab() -> Control:
	var tab := VBoxContainer.new()
	tab.name = "Subs"
	tab.size_flags_vertical = Control.SIZE_EXPAND_FILL

	var summary := HBoxContainer.new()
	summary.add_theme_constant_override("separation", 10)
	tab.add_child(summary)
	for key in ["month", "year", "count", "next"]:
		var panel := PanelContainer.new()
		panel.add_theme_stylebox_override("panel", _panel_style())
		panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var pvb := VBoxContainer.new()
		pvb.add_theme_constant_override("separation", 2)
		panel.add_child(pvb)
		var cap := Label.new()
		cap.add_theme_font_size_override("font_size", 12)
		cap.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
		pvb.add_child(cap)
		var val := Label.new()
		val.add_theme_font_size_override("font_size", 20)
		val.add_theme_color_override("font_color", Color(0.09, 0.11, 0.15))
		pvb.add_child(val)
		var sub := Label.new()
		sub.add_theme_font_size_override("font_size", 11)
		sub.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
		pvb.add_child(sub)
		sum_lbl[key] = {"cap": cap, "val": val, "sub": sub}
		summary.add_child(panel)
	sum_lbl["month"]["cap"].text = "В %s" % MONTHS_GEN[_today()["m"] - 1]
	sum_lbl["year"]["cap"].text = "В год"
	sum_lbl["count"]["cap"].text = "Активных подписок"
	sum_lbl["next"]["cap"].text = "Ближайшее списание"

	budget_panel = PanelContainer.new()
	budget_panel.add_theme_stylebox_override("panel", _panel_style())
	budget_panel.visible = false
	tab.add_child(budget_panel)
	var bvb := VBoxContainer.new()
	bvb.add_theme_constant_override("separation", 6)
	budget_panel.add_child(bvb)
	budget_lbl = Label.new()
	budget_lbl.add_theme_font_size_override("font_size", 12)
	bvb.add_child(budget_lbl)
	budget_bar = ProgressBar.new()
	budget_bar.show_percentage = false
	budget_bar.custom_minimum_size.y = 10
	bvb.add_child(budget_bar)

	tab.add_child(_section_label("Ближайшие платежи"))
	var up_scroll := ScrollContainer.new()
	up_scroll.custom_minimum_size.y = 120
	up_scroll.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	up_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	tab.add_child(up_scroll)
	upcoming_box = VBoxContainer.new()
	upcoming_box.add_theme_constant_override("separation", 6)
	up_scroll.add_child(upcoming_box)

	tab.add_child(_section_label("Подписки"))
	var subs_scroll := ScrollContainer.new()
	subs_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	subs_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	tab.add_child(subs_scroll)
	subs_box = VBoxContainer.new()
	subs_box.add_theme_constant_override("separation", 8)
	subs_scroll.add_child(subs_box)

	return tab

func _build_cal_tab() -> Control:
	var tab := VBoxContainer.new()
	tab.name = "Cal"
	tab.size_flags_vertical = Control.SIZE_EXPAND_FILL

	var nav := HBoxContainer.new()
	nav.add_theme_constant_override("separation", 10)
	tab.add_child(nav)
	var prev := Button.new()
	prev.text = "←"
	prev.pressed.connect(func(): cal_month -= 1; if cal_month == 0: cal_month = 12; cal_year -= 1; sel_day = {}; _build_calendar())
	prev.custom_minimum_size = Vector2(40, 0)
	nav.add_child(prev)
	cal_title = Label.new()
	cal_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	cal_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cal_title.add_theme_font_size_override("font_size", 18)
	nav.add_child(cal_title)
	var next := Button.new()
	next.text = "→"
	next.pressed.connect(func(): cal_month += 1; if cal_month == 13: cal_month = 1; cal_year += 1; sel_day = {}; _build_calendar())
	next.custom_minimum_size = Vector2(40, 0)
	nav.add_child(next)

	cal_grid = GridContainer.new()
	cal_grid.columns = 7
	cal_grid.add_theme_constant_override("h_separation", 6)
	cal_grid.add_theme_constant_override("v_separation", 6)
	cal_grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tab.add_child(cal_grid)

	cal_sel = Label.new()
	cal_sel.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	cal_sel.add_theme_color_override("font_color", Color(0.09, 0.11, 0.15))
	tab.add_child(cal_sel)

	cal_legend = Label.new()
	cal_legend.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
	tab.add_child(cal_legend)

	return tab

func _build_stats_tab() -> Control:
	var tab := VBoxContainer.new()
	tab.name = "Stats"
	tab.size_flags_vertical = Control.SIZE_EXPAND_FILL
	tab.add_child(_section_label("Расходы по категориям в месяц"))
	stats_box = VBoxContainer.new()
	stats_box.add_theme_constant_override("separation", 8)
	tab.add_child(stats_box)
	tab.add_child(_section_label("Статусы"))
	stats_status = Label.new()
	stats_status.add_theme_color_override("font_color", Color(0.09, 0.11, 0.15))
	tab.add_child(stats_status)
	tab.add_child(_section_label("Доля периодов оплаты"))
	stats_periods = Label.new()
	stats_periods.add_theme_color_override("font_color", Color(0.09, 0.11, 0.15))
	tab.add_child(stats_periods)
	return tab

func _build_reports_tab() -> Control:
	var tab := VBoxContainer.new()
	tab.name = "Reports"
	tab.size_flags_vertical = Control.SIZE_EXPAND_FILL
	tab.add_child(_section_label("Предупреждения о росте стоимости"))
	report_rises = VBoxContainer.new()
	report_rises.add_theme_constant_override("separation", 4)
	tab.add_child(report_rises)
	var months_scroll := ScrollContainer.new()
	months_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	months_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	tab.add_child(months_scroll)
	var months_vb := VBoxContainer.new()
	months_vb.add_theme_constant_override("separation", 6)
	months_scroll.add_child(months_vb)
	months_vb.add_child(_section_label("По месяцам (12 месяцев)"))
	report_months = VBoxContainer.new()
	report_months.add_theme_constant_override("separation", 4)
	months_vb.add_child(report_months)
	months_vb.add_child(_section_label("Итого за 12 месяцев"))
	report_year = Label.new()
	report_year.add_theme_color_override("font_color", Color(0.09, 0.11, 0.15))
	months_vb.add_child(report_year)
	months_vb.add_child(_section_label("Расходы по участникам"))
	report_members = VBoxContainer.new()
	report_members.add_theme_constant_override("separation", 4)
	months_vb.add_child(report_members)
	return tab

func _build_settings_tab() -> Control:
	var tab := VBoxContainer.new()
	tab.name = "Settings"
	tab.add_theme_constant_override("separation", 6)
	tab.add_child(_section_label("Облачная синхронизация"))
	sync_chk = CheckButton.new()
	sync_chk.text = "Включить синхронизацию"
	sync_chk.toggled.connect(func(on: bool): settings["sync"]["enabled"] = on; settings["sync"]["error"] = ""; _save(); _refresh_sync_status())
	tab.add_child(sync_chk)
	var sync_row := HBoxContainer.new()
	sync_row.add_theme_constant_override("separation", 8)
	tab.add_child(sync_row)
	sync_url = LineEdit.new()
	sync_url.placeholder_text = "http://localhost:3001"
	sync_url.custom_minimum_size.x = 220
	sync_url.text_changed.connect(func(_t: String): settings["sync"]["url"] = sync_url.text.strip_edges(); _save("sync"))
	sync_row.add_child(sync_url)
	sync_fam = LineEdit.new()
	sync_fam.placeholder_text = "family1"
	sync_fam.custom_minimum_size.x = 110
	sync_fam.text_changed.connect(func(_t: String): settings["sync"]["familyId"] = sync_fam.text.strip_edges(); _save("sync"))
	sync_row.add_child(sync_fam)
	var sync_btn := Button.new()
	sync_btn.text = "Синхронизировать сейчас"
	sync_btn.pressed.connect(func(): sync_timer.stop(); _do_sync(true))
	sync_row.add_child(sync_btn)
	sync_lbl = Label.new()
	sync_lbl.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
	sync_lbl.add_theme_font_size_override("font_size", 12)
	tab.add_child(sync_lbl)

	tab.add_child(_section_label("Участники семейного бюджета"))
	var member_row := HBoxContainer.new()
	member_row.add_theme_constant_override("separation", 8)
	tab.add_child(member_row)
	member_input = LineEdit.new()
	member_input.placeholder_text = "Имя участника"
	member_input.custom_minimum_size.x = 180
	member_row.add_child(member_input)
	var member_add := Button.new()
	member_add.text = "Добавить"
	member_add.pressed.connect(_on_add_member)
	member_row.add_child(member_add)
	members_box = VBoxContainer.new()
	members_box.add_theme_constant_override("separation", 4)
	tab.add_child(members_box)

	tab.add_child(_section_label("Импорт банковской выписки"))
	var bank_row := HBoxContainer.new()
	bank_row.add_theme_constant_override("separation", 8)
	tab.add_child(bank_row)
	var bank_btn := Button.new()
	bank_btn.text = "Импорт CSV из банка"
	bank_btn.pressed.connect(_on_pick_bank)
	bank_row.add_child(bank_btn)
	var sample_btn := Button.new()
	sample_btn.text = "Пример выписки"
	sample_btn.pressed.connect(func(): _analyze_statement(SAMPLE_STATEMENT))
	bank_row.add_child(sample_btn)
	var bank_hint := Label.new()
	bank_hint.text = "Формат: колонки «дата», «описание», «сумма» (разделители ; , или таб)"
	bank_hint.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
	bank_hint.add_theme_font_size_override("font_size", 12)
	tab.add_child(bank_hint)

	tab.add_child(_section_label("Данные"))
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	tab.add_child(row)
	var csv_btn := Button.new()
	csv_btn.text = "Экспорт в CSV"
	csv_btn.pressed.connect(_export_csv)
	row.add_child(csv_btn)
	var demo_btn := Button.new()
	demo_btn.text = "Загрузить примеры"
	demo_btn.pressed.connect(_on_demo_pressed)
	row.add_child(demo_btn)
	var clear_btn := Button.new()
	clear_btn.text = "Очистить всё"
	clear_btn.pressed.connect(_on_clear_pressed)
	row.add_child(clear_btn)

	tab.add_child(_section_label("Напоминания"))
	rem_op = OptionButton.new()
	for v in [1, 3, 7]:
		var label := "%d дней" % v
		if v == 1:
			label = "%d день" % v
		elif v < 5:
			label = "%d дня" % v
		rem_op.add_item(label)
	rem_op.item_selected.connect(func(idx: int): settings["reminderDays"] = [1, 3, 7][idx]; _save(); _refresh_all())
	tab.add_child(rem_op)

	tab.add_child(_section_label("Бюджет на месяц (в валюте по умолчанию)"))
	var bud_row := HBoxContainer.new()
	bud_row.add_theme_constant_override("separation", 8)
	tab.add_child(bud_row)
	var bud_spin := SpinBox.new()
	bud_spin.min_value = 0.0
	bud_spin.max_value = 1_000_000.0
	bud_spin.step = 100.0
	bud_spin.value = float(settings.get("monthlyBudget", 0) or 0)
	bud_spin.value_changed.connect(func(v: float): settings["monthlyBudget"] = int(v); _save(); _refresh_summary())
	bud_row.add_child(bud_spin)
	var bud_hint := Label.new()
	bud_hint.text = "0 — без лимита"
	bud_hint.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
	bud_hint.add_theme_font_size_override("font_size", 12)
	bud_row.add_child(bud_hint)

	tab.add_child(_section_label("Валюта по умолчанию"))
	cur_op = OptionButton.new()
	for c in ["₽", "$", "€"]:
		cur_op.add_item(c)
	cur_op.item_selected.connect(func(idx: int): settings["defaultCurrency"] = "₽$€"[idx]; _save())
	tab.add_child(cur_op)
	return tab

func _section_label(text: String) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", 15)
	l.add_theme_color_override("font_color", Color(0.09, 0.11, 0.15))
	return l

func _build_toast() -> void:
	toast_lbl = Label.new()
	toast_lbl.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	toast_lbl.anchor_top = 1.0
	toast_lbl.anchor_bottom = 1.0
	toast_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	toast_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	toast_lbl.add_theme_stylebox_override("normal", _panel_style(Color(0.09, 0.11, 0.18), 8))
	toast_lbl.add_theme_color_override("font_color", Color.WHITE)
	toast_lbl.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.3))
	toast_lbl.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	toast_lbl.offset_top = -64.0
	toast_lbl.offset_bottom = -16.0
	toast_lbl.visible = false
	add_child(toast_lbl)
	toast_timer = Timer.new()
	toast_timer.one_shot = true
	toast_timer.timeout.connect(func(): toast_lbl.visible = false)
	add_child(toast_timer)

func _toast(msg: String) -> void:
	toast_lbl.text = msg
	toast_lbl.visible = true
	toast_timer.start(2.5)

func _confirm(text: String) -> bool:
	var d := ConfirmationDialog.new()
	d.dialog_text = text
	d.ok_button_text = "Да"
	d.cancel_button_text = "Отмена"
	d.hide_on_cancel = true
	add_child(d)
	d.popup_centered()
	var ok := false
	var done := false
	d.confirmed.connect(func(): ok = true; done = true)
	d.canceled.connect(func(): done = true)
	while not done:
		await get_tree().process_frame
	d.queue_free()
	return ok

func _on_demo_pressed() -> void:
	if await _confirm("Заменить текущие данные примерами?"):
		_load_demo()

func _on_clear_pressed() -> void:
	if await _confirm("Удалить все подписки?"):
		subs.clear()
		_save()
		_refresh_all()
		_toast("Данные очищены")

func _month_cost(s: Dictionary) -> float:
	if s["status"] == "cancelled":
		return 0.0
	return float(s["price"]) * MONTH_FACTOR[s["period"]]

func _year_cost(s: Dictionary) -> float:
	if s["status"] == "cancelled":
		return 0.0
	return float(s["price"]) * YEAR_FACTOR[s["period"]]

func _totals_by_currency(fn: Callable) -> Dictionary:
	var m := {}
	for s in subs:
		if s["status"] == "cancelled":
			continue
		var v: float = fn.call(s)
		if v <= 0.0:
			continue
		var c: String = s["currency"]
		m[c] = m.get(c, 0.0) + v
	return m

func _fmt_money(v: float, cur: String) -> String:
	var s := str(round(v * 100.0) / 100.0)
	s = s.replace(".", ",")
	return s + " " + cur

func _fmt_totals(m: Dictionary) -> String:
	if m.is_empty():
		return "0 ₽"
	var keys: Array = m.keys()
	keys.sort_custom(func(a, b): return m[a] > m[b])
	var parts: Array = []
	for k in keys:
		parts.append(_fmt_money(m[k], k))
	return " · ".join(parts)

func _today() -> Dictionary:
	var dt := Time.get_date_dict_from_system()
	return {"y": dt["year"], "m": dt["month"], "d": dt["day"]}

func _date_key(z: Dictionary) -> String:
	return "%04d-%02d-%02d" % [z["y"], z["m"], z["d"]]

func _parse_date(s: String) -> Dictionary:
	var p := s.split("-")
	return {"y": int(p[0]), "m": int(p[1]), "d": int(p[2])}

func _days_in_month(y: int, m: int) -> int:
	var dm := [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
	if m == 2 and ((y % 4 == 0 and y % 100 != 0) or y % 400 == 0):
		return 29
	return dm[m - 1]

func _normalize(z: Dictionary) -> Dictionary:
	while z["m"] > 12:
		z["m"] -= 12
		z["y"] += 1
	if z["d"] > _days_in_month(z["y"], z["m"]):
		z["d"] = _days_in_month(z["y"], z["m"])
	return z

func _advance(z: Dictionary, period: String) -> Dictionary:
	match period:
		"week":
			z["d"] += 7
		"month":
			z["m"] += 1
		"quarter":
			z["m"] += 3
		_:
			z["y"] += 1
	return _normalize(z)

func _cmp_dates(a: Dictionary, b: Dictionary) -> int:
	var ka := _date_key(a)
	var kb := _date_key(b)
	if ka < kb:
		return -1
	if ka > kb:
		return 1
	return 0

func _next_date(sub: Dictionary) -> Dictionary:
	var z := _parse_date(sub["next_date"])
	while _cmp_dates(z, _today()) < 0:
		z = _advance(z, sub["period"])
	return z

func _days_until(z: Dictionary) -> int:
	var t := _today()
	var a := Time.get_unix_time_from_datetime_dict({"year": z["y"], "month": z["m"], "day": z["d"]})
	var b := Time.get_unix_time_from_datetime_dict({"year": t["y"], "month": t["m"], "day": t["d"]})
	return int(round((a - b) / 86400.0))

func _cat_index(s: Dictionary) -> int:
	var idx := CAT_IDS.find(s["category"])
	return idx if idx >= 0 else CAT_IDS.size() - 1

func _cat_color(s: Dictionary) -> Color:
	return CAT_COLORS[_cat_index(s)]

func _color_hex(s: Dictionary) -> String:
	return "#" + s["color"].to_html(false)

func _refresh_all() -> void:
	_refresh_summary()
	_refresh_upcoming()
	_refresh_subs()
	_build_calendar()
	_refresh_stats()
	_refresh_reports()
	_refresh_sync_status()
	_refresh_members()
	var ri := [1, 3, 7].find(int(settings["reminderDays"]))
	rem_op.select(ri if ri >= 0 else 1)
	var ci := "₽$€".find(str(settings["defaultCurrency"]))
	cur_op.select(ci if ci >= 0 else 0)

func _refresh_summary() -> void:
	sum_lbl["month"]["val"].text = _fmt_totals(_totals_by_currency(_month_cost))
	sum_lbl["year"]["val"].text = _fmt_totals(_totals_by_currency(_year_cost))
	var act := 0
	var paused := 0
	for s in subs:
		if s["status"] == "active":
			act += 1
		elif s["status"] == "paused":
			paused += 1
	sum_lbl["count"]["val"].text = str(act)
	sum_lbl["count"]["sub"].text = ("+ %d приостановлено" % paused) if paused > 0 else ""
	var nearest: Dictionary = {}
	var nearest_d: Dictionary = {}
	for s in subs:
		if s["status"] != "active":
			continue
		var d := _next_date(s)
		if nearest.is_empty() or _cmp_dates(d, nearest_d) < 0:
			nearest = s
			nearest_d = d
	if not nearest.is_empty():
		var diff := _days_until(nearest_d)
		sum_lbl["next"]["val"].text = "%d %s" % [nearest_d["d"], MONTHS_GEN[nearest_d["m"] - 1]]
		var when := "сегодня" if diff == 0 else "завтра" if diff == 1 else "через %d дн." % diff
		sum_lbl["next"]["sub"].text = "%s · %s · %s" % [nearest["name"], _fmt_money(nearest["price"], nearest["currency"]), when]
	else:
		sum_lbl["next"]["val"].text = "—"
		sum_lbl["next"]["sub"].text = ""
	_refresh_budget()

func _refresh_budget() -> void:
	var budget: float = float(settings.get("monthlyBudget", 0) or 0)
	if budget <= 0.0:
		budget_panel.visible = false
		return
	var spent := 0.0
	for e in _totals_by_currency(_month_cost):
		if e["cur"] == String(settings["defaultCurrency"]):
			spent = e["v"]
			break
	var over := spent > budget
	var pct := mini(100, int(round(spent / budget * 100.0)))
	budget_panel.visible = true
	if over:
		budget_lbl.text = "⚠️ Превышение бюджета: потрачено %s из %s" % [
			_fmt_money(spent, String(settings["defaultCurrency"])),
			_fmt_money(budget, String(settings["defaultCurrency"]))]
		budget_bar.modulate = Color(0.86, 0.15, 0.15)
	elif pct >= 80:
		budget_lbl.text = "Бюджет на месяц: потрачено %s из %s (%d%%)" % [
			_fmt_money(spent, String(settings["defaultCurrency"])),
			_fmt_money(budget, String(settings["defaultCurrency"])), pct]
		budget_bar.modulate = Color(0.85, 0.47, 0.02)
	else:
		budget_lbl.text = "Бюджет на месяц: потрачено %s из %s (%d%%)" % [
			_fmt_money(spent, String(settings["defaultCurrency"])),
			_fmt_money(budget, String(settings["defaultCurrency"])), pct]
		budget_bar.modulate = Color(0.02, 0.59, 0.41)
	budget_bar.min_value = 0.0
	budget_bar.max_value = maxf(budget, 1.0)
	budget_bar.value = minf(spent, budget)

func _refresh_upcoming() -> void:
	for c in upcoming_box.get_children():
		c.queue_free()
	var items: Array = []
	for s in subs:
		if s["status"] != "active":
			continue
		items.append({"s": s, "d": _next_date(s)})
	items.sort_custom(func(a, b): return _cmp_dates(a["d"], b["d"]) < 0)
	if items.is_empty():
		var l := Label.new()
		l.text = "Платежей нет"
		l.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
		upcoming_box.add_child(l)
	for item in items.slice(0, 5):
		var s: Dictionary = item["s"]
		var d: Dictionary = item["d"]
		var panel := PanelContainer.new()
		panel.add_theme_stylebox_override("panel", _panel_style())
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 10)
		panel.add_child(row)
		var chip := ColorRect.new()
		chip.color = _cat_color(s)
		chip.custom_minimum_size = Vector2(10, 34)
		row.add_child(chip)
		var vb := VBoxContainer.new()
		vb.add_theme_constant_override("separation", 1)
		row.add_child(vb)
		var nl := Label.new()
		nl.text = s["name"]
		nl.add_theme_font_size_override("font_size", 13)
		vb.add_child(nl)
		var dl := Label.new()
		dl.text = "%d %s" % [d["d"], MONTHS_GEN[d["m"] - 1]]
		dl.add_theme_font_size_override("font_size", 11)
		dl.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
		vb.add_child(dl)
		var spacer := Control.new()
		spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(spacer)
		var price := Label.new()
		var diff := _days_until(d)
		var when := "сегодня" if diff <= 0 else "завтра" if diff == 1 else "%d дн." % diff
		price.text = _fmt_money(s["price"], s["currency"]) + "  (" + when + ")"
		price.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		price.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		row.add_child(price)
		upcoming_box.add_child(panel)

func _refresh_subs() -> void:
	for c in subs_box.get_children():
		c.queue_free()
	if subs.is_empty():
		var l := Label.new()
		l.text = "Подписок пока нет. Нажмите «+ Добавить», чтобы создать первую."
		l.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
		subs_box.add_child(l)
	var sorted := subs.duplicate()
	sorted.sort_custom(func(a, b): return a["status"] != b["status"] and a["status"] == "active")
	for s in sorted:
		var panel := PanelContainer.new()
		panel.add_theme_stylebox_override("panel", _panel_style())
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 12)
		panel.add_child(row)
		var chip := ColorRect.new()
		chip.color = _cat_color(s)
		chip.custom_minimum_size = Vector2(10, 40)
		row.add_child(chip)
		var vb := VBoxContainer.new()
		vb.add_theme_constant_override("separation", 2)
		vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(vb)
		var nl := Label.new()
		var meta := ""
		match s["status"]:
			"active":
				meta = " · активна"
			"paused":
				meta = " · приостановлена"
			"cancelled":
				meta = " · отменена"
		nl.text = "%s  [%s]%s" % [s["name"], _member_name(s), meta]
		nl.add_theme_font_size_override("font_size", 14)
		vb.add_child(nl)
		var ml := Label.new()
		ml.text = CAT_NAMES[_cat_index(s)]
		ml.add_theme_font_size_override("font_size", 11)
		ml.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
		vb.add_child(ml)
		var pl := Label.new()
		var nd := _next_date(s)
		var diff := _days_until(nd)
		var next_text := ""
		match s["status"]:
			"active":
				next_text = "Следующее списание: %d %s" % [nd["d"], MONTHS_GEN[nd["m"] - 1]]
				if diff == 0:
					next_text += " · сегодня"
				elif diff == 1:
					next_text += " · завтра"
				else:
					next_text += " · через %d дн." % diff
			"paused":
				next_text = "Приостановлена"
			"cancelled":
				next_text = "Отменена"
		var rise := _price_rise(s)
		if rise != "":
			next_text += "   ⚠ " + rise
		pl.text = "%s %s\n%s" % [_fmt_money(s["price"], s["currency"]), PERIOD_LABELS[s["period"]], next_text]
		pl.custom_minimum_size.x = 300
		pl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		pl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		row.add_child(pl)
		var edit_btn := Button.new()
		edit_btn.text = "Изменить"
		edit_btn.pressed.connect(_on_edit.bind(s))
		row.add_child(edit_btn)
		var del_btn := Button.new()
		del_btn.text = "Удалить"
		del_btn.pressed.connect(_on_delete.bind(s))
		row.add_child(del_btn)
		subs_box.add_child(panel)

func _build_calendar() -> void:
	for c in cal_grid.get_children():
		c.queue_free()
	cal_title.text = "%s %d" % [MONTHS[cal_month - 1], cal_year]
	var dows := ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
	for dw in dows:
		var l := Label.new()
		l.text = dw
		l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		l.add_theme_font_size_override("font_size", 11)
		l.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
		cal_grid.add_child(l)
	var first := Time.get_date_dict_from_unix_time(Time.get_unix_time_from_datetime_dict({"year": cal_year, "month": cal_month, "day": 1}))
	var first_wd: int = first["weekday"]
	var offset: int = (first_wd + 6) % 7
	var dim := _days_in_month(cal_year, cal_month)
	var prev_dim := _days_in_month(cal_year if cal_month > 1 else cal_year - 1, cal_month - 1 if cal_month > 1 else 12)

	var by_day := {}
	for s in subs:
		if s["status"] != "active":
			continue
		var z := _next_date(s)
		var guard := 0
		while z["y"] < cal_year or (z["y"] == cal_year and z["m"] <= cal_month):
			if z["y"] == cal_year and z["m"] == cal_month:
				by_day[z["d"]] = by_day.get(z["d"], []) + [s]
			if z["y"] > cal_year or (z["y"] == cal_year and z["m"] >= cal_month):
				break
			z = _advance(z, s["period"])
			guard += 1
			if guard > 200:
				break

	for i in range(offset):
		_cal_cell(prev_dim - offset + 1 + i, true)
	for day in range(1, dim + 1):
		_cal_cell(day, false, by_day.get(day, []))
	var trailing: int = (offset + dim) % 7
	for i in range(1, 7 - trailing if trailing > 0 else 0):
		_cal_cell(i, true)

	var cats_found := {}
	for s in subs:
		if s["status"] != "active":
			continue
		cats_found[CAT_NAMES[_cat_index(s)]] = _cat_color(s)
	cal_legend.text = ""
	if not cats_found.is_empty():
		var parts: Array = []
		for name in cats_found:
			parts.append("■ %s" % name)
		cal_legend.text = " ".join(parts)
	_refresh_cal_sel()

func _cal_cell(day: int, out: bool, items: Array = []) -> void:
	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(46, 46)
	var sb := _panel_style(Color(0.97, 0.97, 0.99), 8)
	panel.add_theme_stylebox_override("panel", sb)
	if out:
		panel.modulate.a = 0.35
	else:
		var z := {"y": cal_year, "m": cal_month, "d": day}
		var key := _date_key(z)
		var sel_key := _date_key(sel_day) if not sel_day.is_empty() else ""
		if not sel_day.is_empty() and key == sel_key:
			var sel_sb := StyleBoxFlat.new()
			sel_sb.bg_color = Color("4f46e5")
			sel_sb.set_corner_radius_all(8)
			sel_sb.content_margin_left = 6.0
			sel_sb.content_margin_right = 6.0
			sel_sb.content_margin_top = 4.0
			sel_sb.content_margin_bottom = 4.0
			panel.add_theme_stylebox_override("panel", sel_sb)
		if key == _date_key(_today()) and (sel_day.is_empty() or key != sel_key):
			var today_sb := StyleBoxFlat.new()
			today_sb.bg_color = Color("ede9fe")
			today_sb.set_corner_radius_all(8)
			today_sb.border_width_left = 2
			today_sb.border_width_right = 2
			today_sb.border_width_top = 2
			today_sb.border_width_bottom = 2
			today_sb.border_color = Color("4f46e5")
			today_sb.content_margin_left = 6.0
			today_sb.content_margin_right = 6.0
			today_sb.content_margin_top = 4.0
			today_sb.content_margin_bottom = 4.0
			panel.add_theme_stylebox_override("panel", today_sb)
		var vb := VBoxContainer.new()
		vb.add_theme_constant_override("separation", 2)
		panel.add_child(vb)
		var dl := Label.new()
		dl.text = str(day)
		dl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		dl.add_theme_font_size_override("font_size", 13)
		vb.add_child(dl)
		if items.size() > 0:
			var dots := HBoxContainer.new()
			dots.alignment = BoxContainer.ALIGNMENT_CENTER
			dots.add_theme_constant_override("separation", 2)
			vb.add_child(dots)
			for s in items.slice(0, 4):
				var dot := ColorRect.new()
				dot.color = _cat_color(s)
				dot.custom_minimum_size = Vector2(6, 6)
				dots.add_child(dot)
		panel.gui_input.connect(_on_cell_input.bind(day))
	cal_grid.add_child(panel)

func _on_cell_input(ev: InputEvent, day: int) -> void:
	if ev is InputEventMouseButton and ev.pressed and ev.button_index == MOUSE_BUTTON_LEFT:
		sel_day = {"y": cal_year, "m": cal_month, "d": day}
		_build_calendar()

func _refresh_cal_sel() -> void:
	if sel_day.is_empty():
		cal_sel.text = ""
		return
	var items: Array = []
	for s in subs:
		if s["status"] != "active":
			continue
		var z := _next_date(s)
		if z["y"] == sel_day["y"] and z["m"] == sel_day["m"] and z["d"] == sel_day["d"]:
			items.append(s)
	var lines: Array = ["%d %s %d" % [sel_day["d"], MONTHS_GEN[sel_day["m"] - 1], sel_day["y"]]]
	if items.is_empty():
		lines.append("Списаний нет")
	for s in items:
		lines.append("• %s — %s" % [s["name"], _fmt_money(s["price"], s["currency"])])
	cal_sel.text = "\n".join(lines)

func _refresh_stats() -> void:
	for c in stats_box.get_children():
		c.queue_free()
	var costs := {}
	for i in range(CAT_IDS.size()):
		costs[CAT_IDS[i]] = {"cost": 0.0, "count": 0}
	for s in subs:
		if s["status"] == "cancelled":
			continue
		var ci := _cat_index(s)
		costs[CAT_IDS[ci]]["cost"] += _month_cost(s)
		costs[CAT_IDS[ci]]["count"] += 1
	var total_max := 0.0
	for id in costs:
		total_max = max(total_max, costs[id]["cost"])
	if total_max <= 0.0:
		total_max = 1.0
	var order: Array = costs.keys()
	order.sort_custom(func(a, b): return costs[a]["cost"] > costs[b]["cost"])
	var any_data := false
	for id in order:
		var c: Dictionary = costs[id]
		if c["cost"] <= 0.0 and c["count"] == 0:
			continue
		any_data = true
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 10)
		stats_box.add_child(row)
		var nl := Label.new()
		nl.text = CAT_NAMES[CAT_IDS.find(id)]
		nl.custom_minimum_size.x = 150
		row.add_child(nl)
		var bar := ProgressBar.new()
		bar.min_value = 0.0
		bar.max_value = total_max
		bar.value = c["cost"]
		bar.show_percentage = false
		bar.custom_minimum_size.x = 200
		bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var fill := StyleBoxFlat.new()
		fill.bg_color = CAT_COLORS[CAT_IDS.find(id)]
		fill.set_corner_radius_all(5)
		var bg := StyleBoxFlat.new()
		bg.bg_color = Color(0.93, 0.94, 0.97)
		bg.set_corner_radius_all(5)
		bar.add_theme_stylebox_override("fill", fill)
		bar.add_theme_stylebox_override("background", bg)
		row.add_child(bar)
		var vl := Label.new()
		vl.text = "%s · %d" % [_fmt_money(c["cost"], "₽"), c["count"]]
		vl.custom_minimum_size.x = 140
		vl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		row.add_child(vl)
	if not any_data:
		var l := Label.new()
		l.text = "Нет данных"
		l.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
		stats_box.add_child(l)
	var sc := {"active": 0, "paused": 0, "cancelled": 0}
	var pc := {"week": 0, "month": 0, "quarter": 0, "year": 0}
	var total := float(max(1, subs.size()))
	for s in subs:
		sc[s["status"]] += 1
		pc[s["period"]] += 1
	var sl: Array = []
	for k in ["active", "paused", "cancelled"]:
		sl.append("%s — %d (%d%%)" % [STATUSES[k], sc[k], int(round(sc[k] / total * 100.0))])
	stats_status.text = "\n".join(sl)
	var pl: Array = []
	for k in ["week", "month", "quarter", "year"]:
		pl.append("%s — %d" % [PERIOD_LABELS[k], pc[k]])
	stats_periods.text = "\n".join(pl)

func _on_add() -> void:
	edit_popup.open_it({}, settings["defaultCurrency"])

func _on_edit(sub: Dictionary) -> void:
	edit_popup.open_it(sub, settings["defaultCurrency"])

func _on_delete(sub: Dictionary) -> void:
	if not await _confirm("Удалить подписку «%s»?" % sub["name"]):
		return
	subs = subs.filter(func(x): return x["id"] != sub["id"])
	_save()
	_refresh_all()
	_toast("Подписка удалена")

func _on_sub_saved(data: Dictionary) -> void:
	var found := false
	for i in range(subs.size()):
		if subs[i]["id"] == data["id"]:
			found = true
			var old_price := float(subs[i].get("price", 0.0))
			if absf(old_price - float(data["price"])) > 0.001:
				var hist: Array = subs[i].get("history", [])
				hist.append({"date": _date_key(_today()), "price": float(data["price"]), "oldPrice": old_price})
				data["history"] = hist.slice(max(0, hist.size() - 40), hist.size())
			else:
				data["history"] = subs[i].get("history", [])
			data["updatedAt"] = Time.get_unix_time_from_system() * 1000
			subs[i] = data
			break
	if not found:
		data["updatedAt"] = Time.get_unix_time_from_system() * 1000
		subs.append(data)
	_save()
	_refresh_all()
	_toast("Сохранено")

func _load_demo() -> void:
	for m in ["Семья", "Папа"]:
		if not settings["members"].has(m):
			settings["members"].append(m)
	var t := _today()
	var mk := func(days: int):
		var d := {"y": t["y"], "m": t["m"], "d": t["d"] + days}
		return _date_key(_normalize(d))
	subs = [
		{"id": "d1", "name": "Музыка", "price": 299.0, "currency": "₽", "period": "month", "category": "music", "next_date": mk.call(2), "status": "active", "member": "Семья", "color": Color("7c3aed"), "history": [{"date": _date_key(t), "price": 299.0, "oldPrice": 249.0}]},
		{"id": "d2", "name": "Киносервис", "price": 799.0, "currency": "₽", "period": "month", "category": "video", "next_date": mk.call(7), "status": "active", "member": "Семья", "color": Color("e11d48")},
		{"id": "d3", "name": "Облако 200 ГБ", "price": 139.0, "currency": "₽", "period": "month", "category": "storage", "next_date": mk.call(12), "status": "active", "member": "Семья", "color": Color("2563eb")},
		{"id": "d4", "name": "Игровой пакет", "price": 499.0, "currency": "₽", "period": "quarter", "category": "games", "next_date": mk.call(20), "status": "active", "member": "Папа", "color": Color("8b5cf6")},
		{"id": "d5", "name": "Спортзал онлайн", "price": 990.0, "currency": "₽", "period": "year", "category": "fitness", "next_date": mk.call(35), "status": "active", "member": "Папа", "color": Color("059669")},
		{"id": "d6", "name": "Журналы", "price": 249.0, "currency": "₽", "period": "month", "category": "news", "next_date": mk.call(4), "status": "paused", "member": "Семья", "color": Color("d97706")},
		{"id": "d7", "name": "Международный кино", "price": 9.99, "currency": "$", "period": "month", "category": "video", "next_date": mk.call(25), "status": "active", "member": "Семья", "color": Color("db2777")},
	]
	_save()
	_refresh_all()
	_toast("Примеры загружены")

func _load() -> void:
	if not FileAccess.file_exists(SAVE_PATH):
		return
	var f := FileAccess.open(SAVE_PATH, FileAccess.READ)
	if f == null:
		return
	var data: Variant = JSON.parse_string(f.get_as_text())
	if data is Dictionary:
		if data.has("subs"):
			subs = data["subs"]
		if data.has("settings") and data["settings"] is Dictionary:
			for k in data["settings"]:
				settings[k] = data["settings"][k]

func _save(mode := "") -> void:
	var f := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if f == null:
		return
	f.store_string(JSON.stringify({"subs": subs, "settings": settings}, "\t"))
	if mode != "sync":
		_schedule_sync()

func _export_csv() -> void:
	if subs.is_empty():
		_toast("Нет данных для экспорта")
		return
	var lines := ["\"Название\",\"Категория\",\"Цена\",\"Валюта\",\"Период\",\"Следующее списание\",\"Статус\",\"Участник\",\"Цвет\""]
	for s in subs:
		var row: Array = [s["name"], CAT_NAMES[_cat_index(s)], str(s["price"]), s["currency"], PERIOD_LABELS[s["period"]], s["next_date"], STATUSES[s["status"]], _member_name(s), _color_hex(s)]
		lines.append("\"" + "\",\"".join(row) + "\"")
	var path := "user://subscriptions_%s.csv" % _date_key(_today())
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		_toast("Не удалось сохранить CSV")
		return
	f.store_string("\uFEFF" + "\n".join(lines) + "\n")
	_toast("CSV сохранён: " + path)

func _member_name(s: Dictionary) -> String:
	var m: String = String(s.get("member", ""))
	if m == "":
		return String(settings["members"][0])
	return m

func _price_rise(s: Dictionary) -> String:
	var h: Array = s.get("history", [])
	if h.is_empty():
		return ""
	var last: Dictionary = h[-1]
	if not last.has("price") or not last.has("oldPrice"):
		return ""
	var old_v := float(last["oldPrice"])
	var new_v := float(last["price"])
	if old_v <= 0.0 or new_v <= old_v:
		return ""
	var pct := int(round((new_v - old_v) / old_v * 100.0))
	return "%s → %s (+%d%%)" % [_fmt_money(old_v, s["currency"]), _fmt_money(new_v, s["currency"]), pct]

func _charges_in_month(sub: Dictionary, y: int, m: int) -> float:
	if sub["status"] == "cancelled":
		return 0.0
	var z := _parse_date(sub["next_date"])
	var n := 0
	var guard := 0
	while z["y"] < y or (z["y"] == y and z["m"] <= m):
		if z["y"] == y and z["m"] == m:
			n += 1
		if z["y"] > y or (z["y"] == y and z["m"] >= m):
			break
		z = _advance(z, sub["period"])
		guard += 1
		if guard > 200:
			break
	return float(n * float(sub["price"]))

func _refresh_reports() -> void:
	for c in report_rises.get_children():
		c.queue_free()
	var rises: Array = []
	for s in subs:
		var r := _price_rise(s)
		if r != "":
			rises.append([s, r])
	if rises.is_empty():
		var empty := Label.new()
		empty.text = "Повышений не обнаружено"
		empty.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
		report_rises.add_child(empty)
	for pair in rises:
		var l := Label.new()
		l.text = "⚠ %s — %s" % [String(pair[0]["name"]), String(pair[1])]
		l.add_theme_color_override("font_color", Color(0.7, 0.33, 0.04))
		report_rises.add_child(l)

	for c in report_months.get_children():
		c.queue_free()
	var t := _today()
	var months := []
	var max_total := 0.0
	var year_total := 0.0
	var year_cats := {}
	for i in range(11, -1, -1):
		var ym: int = int(t["m"]) - i
		var yy: int = int(t["y"])
		while ym <= 0:
			ym += 12
			yy -= 1
		var by_cat := {}
		var total := 0.0
		for s in subs:
			var v := _charges_in_month(s, yy, ym)
			if v <= 0.0:
				continue
			total += v
			var cid: String = s["category"]
			by_cat[cid] = by_cat.get(cid, 0.0) + v
			year_cats[cid] = year_cats.get(cid, 0.0) + v
		max_total = max(max_total, total)
		year_total += total
		months.append({"y": yy, "m": ym, "total": total, "by_cat": by_cat})
	for mrec in months:
		_refresh_report_month_bar(mrec, max_total)

	report_year.text = "Итого за 12 месяцев: %s" % _fmt_money(year_total, "₽")
	if not year_cats.is_empty():
		var parts: Array = []
		var order: Array = year_cats.keys()
		order.sort_custom(func(a, b): return year_cats[a] > year_cats[b])
		for cid in order:
			parts.append("%s %s — %s" % [CAT_NAMES[_cat_index({"category": cid})], CAT_NAMES[_cat_index({"category": cid})], _fmt_money(year_cats[cid], "₽")])
		report_year.text += "\n" + "\n".join(parts)

	for c in report_members.get_children():
		c.queue_free()
	var by_member := {}
	for s in subs:
		if s["status"] == "cancelled":
			continue
		var name := _member_name(s)
		by_member[name] = by_member.get(name, 0.0) + 0.0
	for mrec in months:
		for s in subs:
			if s["status"] == "cancelled":
				continue
			var v := _charges_in_month(s, mrec["y"], mrec["m"])
			if v > 0.0:
				by_member[_member_name(s)] = by_member.get(_member_name(s), 0.0) + v
	if by_member.is_empty():
		var empty2 := Label.new()
		empty2.text = "Нет данных"
		empty2.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
		report_members.add_child(empty2)
	else:
		var m_max := 1.0
		for name in by_member:
			m_max = max(m_max, by_member[name])
		var m_order: Array = by_member.keys()
		m_order.sort_custom(func(a, b): return by_member[a] > by_member[b])
		for name in m_order:
			var row := HBoxContainer.new()
			row.add_theme_constant_override("separation", 10)
			report_members.add_child(row)
			var nl := Label.new()
			nl.text = String(name)
			nl.custom_minimum_size.x = 140
			row.add_child(nl)
			var bar := ProgressBar.new()
			bar.min_value = 0.0
			bar.max_value = m_max
			bar.value = by_member[name]
			bar.show_percentage = false
			bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			bar.custom_minimum_size.x = 160
			var fill := StyleBoxFlat.new()
			fill.bg_color = Color("0d9488")
			fill.set_corner_radius_all(5)
			var bg := StyleBoxFlat.new()
			bg.bg_color = Color(0.93, 0.94, 0.97)
			bg.set_corner_radius_all(5)
			bar.add_theme_stylebox_override("fill", fill)
			bar.add_theme_stylebox_override("background", bg)
			row.add_child(bar)
			var vl := Label.new()
			vl.text = _fmt_money(by_member[name], "₽")
			vl.custom_minimum_size.x = 110
			vl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
			row.add_child(vl)

func _refresh_report_month_bar(mrec: Dictionary, max_total: float) -> void:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	report_months.add_child(row)
	var nl := Label.new()
	nl.text = "%s %d" % [MONTHS[mrec["m"] - 1], mrec["y"]]
	nl.custom_minimum_size.x = 150
	row.add_child(nl)
	var bar := ProgressBar.new()
	bar.min_value = 0.0
	bar.max_value = max_total if max_total > 0.0 else 1.0
	bar.value = mrec["total"]
	bar.show_percentage = false
	bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bar.custom_minimum_size.x = 160
	var fill := StyleBoxFlat.new()
	fill.bg_color = Color("4f46e5")
	fill.set_corner_radius_all(5)
	var bg := StyleBoxFlat.new()
	bg.bg_color = Color(0.93, 0.94, 0.97)
	bg.set_corner_radius_all(5)
	bar.add_theme_stylebox_override("fill", fill)
	bar.add_theme_stylebox_override("background", bg)
	row.add_child(bar)
	var vl := Label.new()
	vl.text = _fmt_money(mrec["total"], "₽")
	vl.custom_minimum_size.x = 110
	vl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	row.add_child(vl)
	var detail := Label.new()
	if mrec["by_cat"].is_empty():
		detail.text = "нет списаний"
		detail.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
	else:
		var parts: Array = []
		var order: Array = mrec["by_cat"].keys()
		order.sort_custom(func(a, b): return mrec["by_cat"][a] > mrec["by_cat"][b])
		for cid in order:
			parts.append("%s %s" % [CAT_NAMES[_cat_index({"category": cid})], _fmt_money(mrec["by_cat"][cid], "₽")])
		detail.text = " · ".join(parts)
	detail.add_theme_font_size_override("font_size", 11)
	detail.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
	row.add_child(detail)

func _build_net() -> void:
	http = HTTPRequest.new()
	add_child(http)
	http.request_completed.connect(_on_sync_done)
	sync_timer = Timer.new()
	sync_timer.one_shot = true
	sync_timer.timeout.connect(_do_sync)
	add_child(sync_timer)

func _schedule_sync() -> void:
	var s: Dictionary = settings["sync"]
	if not s.get("enabled", false):
		return
	if String(s.get("url", "")).is_empty() or String(s.get("familyId", "")).is_empty():
		return
	if String(s.get("error", "")) != "":
		return
	sync_timer.start(1.2)

func _build_payload() -> String:
	var payload := {
		"familyId": String(settings["sync"]["familyId"]),
		"subs": [],
		"settings": settings.duplicate(true),
		"clientId": "godot",
	}
	payload["settings"].erase("sync")
	for s in subs:
		var copy: Dictionary = s.duplicate(true)
		copy.erase("history")
		payload["subs"].append(copy)
	return JSON.stringify(payload)

func _do_sync(force := false) -> void:
	var s: Dictionary = settings["sync"]
	if not s.get("enabled", false):
		return
	var url := String(s.get("url", "")).strip_edges()
	if url.is_empty() or String(s.get("familyId", "")).is_empty():
		return
	var payload := _build_payload()
	if payload == last_pushed and not force:
		return
	last_pushed = payload
	var err := http.request(url + "/api/sync", ["Content-Type: application/json"], HTTPClient.METHOD_POST, payload)
	if err != OK:
		settings["sync"]["error"] = "нет соединения (%d)" % err
		_save("sync")
		_refresh_sync_status()

func _on_sync_done(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	if result != HTTPRequest.RESULT_SUCCESS or code != 200:
		settings["sync"]["error"] = "ошибка сервера (%d)" % code
		_save("sync")
		_refresh_sync_status()
		_toast("Ошибка синхронизации")
		return
	var res: Variant = JSON.parse_string(body.get_string_from_utf8())
	if not (res is Dictionary) or not res.has("subs"):
		settings["sync"]["error"] = "неверный ответ сервера"
		_save("sync")
		_refresh_sync_status()
		_toast("Ошибка синхронизации")
		return
	var server_subs: Array = res["subs"]
	var merged: Array = []
	for rs in server_subs:
		var rs_d: Dictionary = rs
		var replaced := false
		for ls in subs:
			if ls["id"] == rs_d.get("id", ""):
				replaced = true
				if int(ls.get("updatedAt", 0)) >= int(rs_d.get("updatedAt", 0)):
					merged.append(ls)
				else:
					if not rs_d.has("history") and ls.has("history"):
						rs_d["history"] = ls["history"]
					merged.append(rs_d)
				break
		if not replaced:
			merged.append(rs_d)
	for ls in subs:
		var has := false
		for ms in merged:
			if ms["id"] == ls["id"]:
				has = true
				break
		if not has:
			merged.append(ls)
	subs = merged
	if res.has("settings") and res["settings"] is Dictionary:
		for k in res["settings"]:
			settings[k] = res["settings"][k]
	settings["sync"]["lastSync"] = Time.get_unix_time_from_system() * 1000
	settings["sync"]["error"] = ""
	settings["sync"]["enabled"] = true
	_save("sync")
	_refresh_all()
	_toast("Синхронизировано")

func _refresh_sync_status() -> void:
	var s: Dictionary = settings["sync"]
	sync_chk.set_pressed_no_signal(bool(s.get("enabled", false)))
	sync_url.text = String(s.get("url", ""))
	sync_fam.text = String(s.get("familyId", ""))
	if String(s.get("error", "")) != "":
		sync_lbl.text = "⚠ Ошибка: %s" % s["error"]
		sync_lbl.add_theme_color_override("font_color", Color(0.72, 0.1, 0.1))
	elif int(s.get("lastSync", 0)) > 0:
		var dt := Time.get_datetime_dict_from_unix_time(int(s["lastSync"]) / 1000.0)
		sync_lbl.text = "Синхронизировано: %02d.%02d.%04d %02d:%02d · семья «%s»" % [dt["day"], dt["month"], dt["year"], dt["hour"], dt["minute"], s["familyId"]]
		sync_lbl.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))
	else:
		sync_lbl.text = "Синхронизация выключена"
		sync_lbl.add_theme_color_override("font_color", Color(0.42, 0.45, 0.52))

func _on_add_member() -> void:
	var name := member_input.text.strip_edges()
	if name.is_empty():
		_toast("Введите имя")
		return
	if settings["members"].has(name):
		_toast("Такой участник уже есть")
		return
	settings["members"].append(name)
	member_input.text = ""
	_save()
	_refresh_members()
	_toast("Участник добавлен")

func _refresh_members() -> void:
	for c in members_box.get_children():
		c.queue_free()
	for i in range(settings["members"].size()):
		var chip := HBoxContainer.new()
		chip.add_theme_constant_override("separation", 6)
		members_box.add_child(chip)
		var l := Label.new()
		l.text = "• %s" % settings["members"][i]
		l.add_theme_font_size_override("font_size", 13)
		chip.add_child(l)
		if i > 0:
			var del := Button.new()
			del.text = "✕"
			del.custom_minimum_size = Vector2(28, 0)
			del.pressed.connect(_on_remove_member.bind(i))
			chip.add_child(del)

func _on_remove_member(i: int) -> void:
	if not await _confirm("Удалить участника «%s»? Его подписки останутся." % settings["members"][i]):
		return
	settings["members"].remove_at(i)
	_save()
	_refresh_members()
	_toast("Участник удалён")

func _on_pick_bank() -> void:
	var fd := FileDialog.new()
	fd.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	fd.access = FileDialog.ACCESS_FILESYSTEM
	fd.filters = PackedStringArray(["*.csv ; CSV", "*.txt ; Текст", "*.tsv ; TSV"])
	fd.title = "Выберите банковскую выписку"
	add_child(fd)
	fd.file_selected.connect(_on_bank_file)
	fd.popup_centered(Vector2i(700, 500))

func _on_bank_file(path: String) -> void:
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		_toast("Не удалось открыть файл")
		return
	_analyze_statement(f.get_as_text())

func _analyze_statement(text: String) -> void:
	var ops := _parse_statement(text)
	if ops.is_empty():
		_toast("Не удалось разобрать выписку")
		return
	var cands := _detect_recurring(ops)
	if cands.is_empty():
		_toast("Повторяющиеся платежи не найдены")
		return
	import_cands = cands
	_show_import_popup()

func _parse_statement(text: String) -> Array:
	var ops: Array = []
	var lines: Array = []
	for raw in text.replace("\uFEFF", "").replace("\r", "").split("\n"):
		var line := str(raw).strip_edges()
		if line != "":
			lines.append(line)
	if lines.is_empty():
		return ops
	var di := -1
	var si := -1
	var ei := -1
	var ii := -1
	var head: Array = str(lines[0]).split(";")
	if head.size() == 1:
		head = str(lines[0]).split(",")
	if head.size() == 1:
		head = str(lines[0]).split("\t")
	for i in range(head.size()):
		var low := String(head[i]).to_lower()
		if di < 0 and (low.contains("дата") or low == "date"):
			di = i
		elif si < 0 and (low.contains("опис") or low.contains("назван") or low.contains("категор") or low.contains("merchant") or low.contains("desc") or low.contains("наимен")):
			si = i
		elif ei < 0 and (low.contains("расход") or low.contains("списа") or low.contains("дебет") or low.contains("debit") or low.contains("сумм") or low.contains("amount") or low.contains("payment")):
			ei = i
		elif ii < 0 and (low.contains("приход") or low.contains("доход") or low.contains("кредит") or low.contains("credit") or low.contains("income") or low.contains("поступ")):
			ii = i
	if di < 0 and si < 0:
		return ops
	for raw in lines.slice(1):
		var parts: Array
		if str(raw).contains(";"):
			parts = str(raw).split(";")
		elif str(raw).contains("\t"):
			parts = str(raw).split("\t")
		else:
			parts = str(raw).split(",")
		for i in range(parts.size()):
			parts[i] = str(parts[i]).strip_edges().replace("\"", "")
		var dz := _parse_statement_date(str(parts[di])) if di >= 0 and di < parts.size() else {}
		var desc := ""
		if si >= 0 and si < parts.size():
			desc = String(parts[si]).strip_edges()
		elif not parts.is_empty():
			desc = String(parts[0]).strip_edges()
		if dz.is_empty() or desc == "":
			continue
		var amt := -1e30
		if ei >= 0 and ei < parts.size():
			amt = _parse_amount(String(parts[ei]))
		if amt <= -1e29 and ii >= 0 and ii < parts.size():
			amt = _parse_amount(String(parts[ii]))
		if amt <= -1e29:
			continue
		if ei >= 0 and amt >= 0.0:
			continue
		ops.append({"date": _date_key(dz), "desc": desc, "amount": absf(amt)})
	return ops

func _parse_amount(s: String) -> float:
	var t := s.replace("\u00A0", "").strip_edges()
	var neg := t.begins_with("-") or t.begins_with("−") or t.ends_with("-") or t.ends_with("−")
	var digits := ""
	for ch in t:
		if ch in "0123456789.,":
			digits += ch
	var v := -1e30
	if digits != "":
		v = digits.replace(",", ".").to_float()
		if v >= 1000000.0:
			v = t.replace(".", "").replace(",", ".").replace(" ", "").to_float()
	if neg:
		v = -v
	return v

func _parse_statement_date(s: String) -> Dictionary:
	var t := s.strip_edges()
	if t.is_empty():
		return {}
	var m := RegEx.new()
	m.compile("^(\\d{1,2})[./-](\\d{1,2})[./-](\\d{4})$")
	var mm := m.search(t)
	if mm:
		return {"y": int(mm.get_string(3)), "m": int(mm.get_string(2)), "d": int(mm.get_string(1))}
	m = RegEx.new()
	m.compile("^(\\d{4})[./-](\\d{1,2})[./-](\\d{1,2})$")
	mm = m.search(t)
	if mm:
		return {"y": int(mm.get_string(1)), "m": int(mm.get_string(2)), "d": int(mm.get_string(3))}
	return {}

func _detect_recurring(ops: Array) -> Array:
	var by_desc := {}
	for op in ops:
		if float(op["amount"]) <= 0.0:
			continue
		var key := String(op["desc"]).to_lower().strip_edges().replace("  ", " ")
		if not by_desc.has(key):
			by_desc[key] = []
		by_desc[key].append(op)
	var buckets := [
		{"period": "week", "min": 6, "max": 8},
		{"period": "month", "min": 27, "max": 33},
		{"period": "quarter", "min": 85, "max": 95},
		{"period": "year", "min": 358, "max": 372},
	]
	var out: Array = []
	for key in by_desc:
		var list: Array = by_desc[key]
		if list.size() < 2:
			continue
		var sorted := list.duplicate()
		sorted.sort_custom(func(a, b): return String(a["date"]) < String(b["date"]))
		var diffs: Array = []
		for i in range(1, sorted.size()):
			var a := _parse_date(String(sorted[i - 1]["date"]))
			var b := _parse_date(String(sorted[i]["date"]))
			diffs.append(_days_between(a, b))
		var mid_diffs := diffs.duplicate()
		mid_diffs.sort()
		var mid: int = int(mid_diffs[mid_diffs.size() / 2])
		var bucket: Dictionary = {}
		for bk in buckets:
			if mid >= int(bk["min"]) and mid <= int(bk["max"]):
				bucket = bk
				break
		if bucket.is_empty():
			continue
		var consistent := true
		for d in diffs:
			if abs(int(d) - mid) > max(3, int(float(mid) * 0.15)):
				consistent = false
				break
		if not consistent:
			continue
		var amount := 0.0
		for op in list:
			amount += float(op["amount"])
		amount = round(amount / float(list.size()) * 100.0) / 100.0
		var last: Dictionary = sorted[sorted.size() - 1]
		var lz := _parse_date(String(last["date"]))
		var nz := {"y": int(lz["y"]), "m": int(lz["m"]), "d": int(lz["d"]) + mid}
		nz = _normalize(nz)
		out.append({
			"desc": String(last["desc"]),
			"amount": amount,
			"period": String(bucket["period"]),
			"count": sorted.size(),
			"nextDate": _date_key(nz),
		})
	out.sort_custom(_cand_cmp)
	return out

func _days_between(a: Dictionary, b: Dictionary) -> int:
	var t1 := Time.get_unix_time_from_datetime_dict({"year": int(a["y"]), "month": int(a["m"]), "day": int(a["d"])})
	var t2 := Time.get_unix_time_from_datetime_dict({"year": int(b["y"]), "month": int(b["m"]), "day": int(b["d"])})
	return int(round((t2 - t1) / 86400.0))

func _cand_cmp(a: Dictionary, b: Dictionary) -> bool:
	if int(a["count"]) != int(b["count"]):
		return int(a["count"]) > int(b["count"])
	return float(a["amount"]) > float(b["amount"])

func _guess_category(desc: String) -> String:
	var d := desc.to_lower()
	var rules := [
		["музык", "music"], ["яндекс плюс", "music"], ["мелоди", "music"], ["apple music", "music"], ["спотифай", "music"], ["звук", "music"], ["spotify", "music"],
		["кино", "video"], ["видео", "video"], ["мегафон", "video"], ["ivi", "video"], ["иви", "video"], ["кинопоиск", "video"], ["смотр", "video"], ["wink", "video"], ["ютуб", "video"], ["youtube", "video"], ["премиум", "video"], ["амедиатека", "video"],
		["облак", "storage"], ["icloud", "storage"], ["onedrive", "storage"], ["яндекс диск", "storage"], ["dropbox", "storage"], ["диск", "storage"],
		["игр", "games"], ["игра", "games"], ["playstation", "games"], ["xbox", "games"], ["steam", "games"], ["стим", "games"], ["epic", "games"],
		["фитнес", "fitness"], ["спорт", "fitness"], ["тренаж", "fitness"], ["йога", "fitness"], ["зал", "fitness"],
		["новост", "news"], ["книг", "news"], ["литрес", "news"], ["чтение", "news"], ["газет", "news"], ["журн", "news"],
	]
	for rule in rules:
		if d.contains(String(rule[0])):
			return String(rule[1])
	return "other"

func _build_import_popup() -> void:
	import_popup = PopupPanel.new()
	import_popup.title = "Обнаруженные повторяющиеся платежи"
	add_child(import_popup)
	var mc := MarginContainer.new()
	mc.add_theme_constant_override("margin_left", 18)
	mc.add_theme_constant_override("margin_right", 18)
	mc.add_theme_constant_override("margin_top", 12)
	mc.add_theme_constant_override("margin_bottom", 12)
	import_popup.add_child(mc)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 8)
	mc.add_child(vb)
	import_box = VBoxContainer.new()
	import_box.add_theme_constant_override("separation", 6)
	vb.add_child(import_box)
	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation", 10)
	actions.alignment = BoxContainer.ALIGNMENT_END
	vb.add_child(actions)
	var all_btn := Button.new()
	all_btn.text = "Выбрать все"
	all_btn.pressed.connect(func(): for b in import_items: b.button_pressed = true)
	actions.add_child(all_btn)
	var add_btn := Button.new()
	add_btn.text = "Добавить выбранные"
	add_btn.pressed.connect(_on_import_add)
	actions.add_child(add_btn)
	var cancel_btn := Button.new()
	cancel_btn.text = "Отмена"
	cancel_btn.pressed.connect(func(): import_popup.hide())
	actions.add_child(cancel_btn)

func _show_import_popup() -> void:
	for c in import_box.get_children():
		c.queue_free()
	import_items.clear()
	for cand in import_cands:
		var item := HBoxContainer.new()
		item.add_theme_constant_override("separation", 8)
		import_box.add_child(item)
		var cb := CheckButton.new()
		cb.button_pressed = true
		import_items.append(cb)
		item.add_child(cb)
		var l := Label.new()
		l.text = "%s — %s %s · %d списаний · следующее: %s" % [
			String(cand["desc"]),
			_fmt_money(float(cand["amount"]), String(settings["defaultCurrency"])),
			PERIOD_LABELS[String(cand["period"])],
			int(cand["count"]),
			String(cand["nextDate"]),
		]
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		l.add_theme_color_override("font_color", Color(0.09, 0.11, 0.15))
		item.add_child(l)
	import_popup.popup_centered(Vector2i(620, 0))

func _on_import_add() -> void:
	var added := 0
	for i in range(import_items.size()):
		if not import_items[i].button_pressed:
			continue
		var cand: Dictionary = import_cands[i]
		var color_idx := randi() % COLORS.size()
		subs.append({
			"id": "s" + str(Time.get_ticks_msec()) + str(i),
			"name": String(cand["desc"]),
			"price": float(cand["amount"]),
			"currency": String(settings["defaultCurrency"]),
			"period": String(cand["period"]),
			"category": _guess_category(String(cand["desc"])),
			"next_date": String(cand["nextDate"]),
			"status": "active",
			"member": String(settings["members"][0]),
			"color": COLORS[color_idx],
			"updatedAt": Time.get_unix_time_from_system() * 1000,
			"history": [{"date": _date_key(_today())}],
		})
		added += 1
	import_popup.hide()
	if added > 0:
		_save()
		_refresh_all()
		_toast("Добавлено: %d" % added)
