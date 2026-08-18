extends PopupPanel

signal saved(data: Dictionary)

const CAT_IDS := ["music", "video", "storage", "games", "fitness", "news", "other"]
const CAT_NAMES := ["Музыка", "Кино и видео", "Облако", "Игры", "Фитнес", "Новости и книги", "Другое"]
const COLORS := [
	Color("7c3aed"), Color("e11d48"), Color("2563eb"), Color("059669"),
	Color("d97706"), Color("0891b2"), Color("db2777"), Color("65a30d"),
	Color("64748b"), Color("ea580c"),
]
const PERIOD_KEYS := ["week", "month", "quarter", "year"]
const PERIOD_NAMES := ["Неделя", "Месяц", "Квартал", "Год"]
const STATUS_KEYS := ["active", "paused", "cancelled"]
const STATUS_NAMES := ["Активна", "Приостановлена", "Отменена"]
const MONTHS_GEN := ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"]

var _sub := {}
var members: Array = ["Семья"]
var _title: Label
var _name: LineEdit
var _price: SpinBox
var _cur: OptionButton
var _period: OptionButton
var _cat: OptionButton
var _day: SpinBox
var _month: OptionButton
var _year: SpinBox
var _status: OptionButton
var _member: OptionButton
var _color_btn: ColorPickerButton

func _ready() -> void:
	var mc := MarginContainer.new()
	mc.add_theme_constant_override("margin_left", 20)
	mc.add_theme_constant_override("margin_right", 20)
	mc.add_theme_constant_override("margin_top", 14)
	mc.add_theme_constant_override("margin_bottom", 14)
	add_child(mc)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 10)
	mc.add_child(vb)

	_title = Label.new()
	_title.text = "Новая подписка"
	_title.add_theme_font_size_override("font_size", 18)
	vb.add_child(_title)

	vb.add_child(_field_label("Название"))
	_name = LineEdit.new()
	_name.max_length = 60
	_name.placeholder_text = "Например, Музыка"
	vb.add_child(_name)

	var price_row := HBoxContainer.new()
	price_row.add_theme_constant_override("separation", 10)
	vb.add_child(price_row)
	price_row.add_child(_field_label("Цена"))
	_price = SpinBox.new()
	_price.min_value = 0.0
	_price.max_value = 1000000.0
	_price.step = 0.01
	_price.custom_minimum_size.x = 130
	price_row.add_child(_price)
	price_row.add_child(_field_label("Валюта"))
	_cur = OptionButton.new()
	for c in ["₽", "$", "€"]:
		_cur.add_item(c)
	price_row.add_child(_cur)

	var period_row := HBoxContainer.new()
	period_row.add_theme_constant_override("separation", 10)
	vb.add_child(period_row)
	period_row.add_child(_field_label("Период оплаты"))
	_period = OptionButton.new()
	for p in PERIOD_NAMES:
		_period.add_item(p)
	period_row.add_child(_period)
	period_row.add_child(_field_label("Категория"))
	_cat = OptionButton.new()
	for c in CAT_NAMES:
		_cat.add_item(c)
	period_row.add_child(_cat)

	var date_row := HBoxContainer.new()
	date_row.add_theme_constant_override("separation", 10)
	vb.add_child(date_row)
	date_row.add_child(_field_label("Следующее списание"))
	_day = SpinBox.new()
	_day.min_value = 1
	_day.max_value = 31
	_day.custom_minimum_size.x = 70
	date_row.add_child(_day)
	_month = OptionButton.new()
	for m in MONTHS_GEN:
		_month.add_item(m)
	date_row.add_child(_month)
	_year = SpinBox.new()
	_year.min_value = 2020
	_year.max_value = 2100
	_year.custom_minimum_size.x = 90
	date_row.add_child(_year)

	var status_row := HBoxContainer.new()
	status_row.add_theme_constant_override("separation", 10)
	vb.add_child(status_row)
	status_row.add_child(_field_label("Статус"))
	_status = OptionButton.new()
	for s in STATUS_NAMES:
		_status.add_item(s)
	status_row.add_child(_status)

	var member_row := HBoxContainer.new()
	member_row.add_theme_constant_override("separation", 10)
	vb.add_child(member_row)
	member_row.add_child(_field_label("Участник"))
	_member = OptionButton.new()
	_member.custom_minimum_size.x = 150
	member_row.add_child(_member)

	var color_row := HBoxContainer.new()
	color_row.add_theme_constant_override("separation", 10)
	vb.add_child(color_row)
	color_row.add_child(_field_label("Цвет"))
	_color_btn = ColorPickerButton.new()
	_color_btn.custom_minimum_size = Vector2(48, 28)
	color_row.add_child(_color_btn)

	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation", 10)
	actions.alignment = BoxContainer.ALIGNMENT_END
	vb.add_child(actions)
	var save_btn := Button.new()
	save_btn.text = "Сохранить"
	save_btn.pressed.connect(_on_save)
	actions.add_child(save_btn)
	var cancel_btn := Button.new()
	cancel_btn.text = "Отмена"
	cancel_btn.pressed.connect(func(): hide())
	actions.add_child(cancel_btn)

func _field_label(text: String) -> Label:
	var l := Label.new()
	l.text = text
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	return l

func open_it(sub: Dictionary, def_cur: String, member_list: Array = []) -> void:
	_sub = sub.duplicate(true)
	members = member_list if not member_list.is_empty() else ["Семья"]
	_name.text = String(_sub.get("name", ""))
	_price.set_value_no_signal(float(_sub.get("price", 0.0)))
	_cur.select(max(0, "₽$€".find(str(_sub.get("currency", def_cur)))))
	var pi := PERIOD_KEYS.find(_sub.get("period", "month"))
	_period.select(pi if pi >= 0 else 1)
	var ci := CAT_IDS.find(_sub.get("category", "other"))
	_cat.select(ci if ci >= 0 else CAT_IDS.size() - 1)
	var si := STATUS_KEYS.find(_sub.get("status", "active"))
	_status.select(si if si >= 0 else 0)
	_member.clear()
	for m in members:
		_member.add_item(String(m))
	var mi := members.find(_sub.get("member", members[0]))
	_member.select(mi if mi >= 0 else 0)
	var d := _today()
	if _sub.has("next_date") and str(_sub["next_date"]) != "":
		var p: Array = String(_sub["next_date"]).split("-")
		d = {"y": int(p[0]), "m": int(p[1]), "d": int(p[2])}
	_day.set_value_no_signal(float(d["d"]))
	_month.select(d["m"] - 1)
	_year.set_value_no_signal(float(d["y"]))
	var col: Color = Color(_sub.get("color", COLORS[0]))
	_color_btn.color = col
	_title.text = "Новая подписка" if _sub.is_empty() else "Редактировать подписку"
	popup_centered(Vector2i(480, 0))

func _on_save() -> void:
	var name := _name.text.strip_edges()
	if name.is_empty():
		_name.grab_focus()
		_name.placeholder_text = "Укажите название"
		return
	var price := _price.value
	if price <= 0.0:
		_price.grab_focus()
		return
	var y := int(_year.value)
	var m := _month.selected + 1
	var d: int = min(int(_day.value), _days_in_month(y, m))
	if _day.value > float(d):
		_day.set_value_no_signal(float(d))
	var data := {
		"id": String(_sub.get("id", "s" + str(Time.get_ticks_msec()))),
		"name": name,
		"price": price,
		"currency": "₽$€"[_cur.selected],
		"period": PERIOD_KEYS[_period.selected],
		"category": CAT_IDS[_cat.selected],
"next_date": "%04d-%02d-%02d" % [y, m, d],
		"status": STATUS_KEYS[_status.selected],
		"member": String(members[_member.selected]),
		"color": _color_btn.color,
	}
	if _sub.has("history"):
		data["history"] = _sub["history"]
	saved.emit(data)
	hide()

func _days_in_month(y: int, m: int) -> int:
	var dm := [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
	if m == 2 and ((y % 4 == 0 and y % 100 != 0) or y % 400 == 0):
		return 29
	return dm[m - 1]

func _today() -> Dictionary:
	var dt := Time.get_date_dict_from_system()
	return {"y": dt["year"], "m": dt["month"], "d": dt["day"]}
