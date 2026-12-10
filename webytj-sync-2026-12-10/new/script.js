/* =====================================================================
   НАСТРОЙКИ СТУДИИ — всё, что меняется, лежит здесь.
   Общий файл для всех страниц: index.html, constructor.html, service.html.
   ===================================================================== */
const CONFIG = {
  name: "WebyTj",                       // название (в шапке, подвале, заявке)
  tagline: "",                          // пусто = текст из index.html
  city: "Душанбе и онлайн",
  fastTerm: "2 недели",
  base: "demo/",                        // папка с живыми шаблонами
  currency: "с.",                       // сомони
  showPrices: true,                     // false = «по запросу» вместо цифр
  contacts: {                           // пустые строки не показываются
    bot: "webytj_bot",                  // @username Telegram-бота без @: ссылка в подвале и куда уходит техзадание
    telegram: ["zloy_kitticat", "Fsosiyt"], // без @: запасной чат, только если bot пустой
    whatsapp: "992991112010",           // только цифры
    phone: "+992 9888991703",
    email: "webytjorg@gmail.com",
    instagram: "",
  },
  // сервер заявок: "" = api/lead.php (PHP-хостинг), или адрес функций Supabase: "https://ПРОЕКТ.supabase.co/functions/v1"
  api: "https://thyfvqlgkzimzcexpypv.supabase.co/functions/v1",
  // куда уходит заявка, если сервер недоступен: "telegram" (копируем текст и открываем чат), "whatsapp", "email"
  submitTo: "telegram",
  // тарифы на главной. Цены ориентировочные, «от». Во всё входит бэкенд, база данных и поддержка 3 месяца
  tiers: [
    { name: "Визитка", price: 2000, term: "до 1 недели", items: ["1–3 страницы", "форма заявки в Telegram", "карта и контакты", "русский и таджикский"] },
    { name: "Лендинг", price: 3000, term: "до 2 недель", items: ["до 10 блоков", "анимации на прокрутке", "заявки в Telegram и базу", "базовое SEO"] },
    { name: "Кафе / ресторан", price: 5000, term: "до 2 недель", items: ["меню с фото", "заказ или бронь столика", "админка для меню", "отзывы и карта"], hot: true },
    { name: "Магазин", price: 8000, term: "от 2 недель", items: ["каталог с фильтрами", "корзина и заказы", "админка товаров", "до 300 товаров"] },
  ],
  // тарифы обслуживания (service.html), сомони, «от»
  service: [
    { id: "start", name: "Старт", price: 300, term: "в месяц", items: ["хостинг и домен под контролем", "резервная копия раз в неделю", "мониторинг доступности", "до 1 часа правок"] },
    { id: "business", name: "Бизнес", price: 600, term: "в месяц", items: ["всё из «Старт»", "ежедневные копии", "обновления и защита", "до 3 часов правок", "ответ в течение дня"], hot: true },
    { id: "shop", name: "Магазин", price: 1200, term: "в месяц", items: ["всё из «Бизнес»", "товары и цены за вас", "проверка заказов и оплаты", "до 6 часов правок"] },
    { id: "once", name: "Разовая задача", price: 200, term: "за задачу", items: ["правка или новый блок", "перенос на другой хостинг", "проверка и ремонт сайта"] },
  ],
  // типы сайта в конструкторе: стартовая цена «от» и ориентир по дням
  types: {
    vizitka:   { label: "Визитка",          icon: "◐", price: 2000, days: 6 },
    landing:   { label: "Лендинг",          icon: "▤", price: 3000, days: 8 },
    cafe:      { label: "Кафе / ресторан",  icon: "☕", price: 5000, days: 10 },
    shop:      { label: "Магазин",          icon: "▦", price: 8000, days: 14 },
    event:     { label: "Мероприятие",      icon: "✳", price: 4000, days: 10 },
    portfolio: { label: "Портфолио",        icon: "▣", price: 2500, days: 7 },
    company:   { label: "Сайт компании",    icon: "▥", price: 5000, days: 12 },
    other:     { label: "Другое",           icon: "?", price: 2000, days: 12 },
  },
  // функции: дни сверху (цену называем после обсуждения объёма)
  features: {
    form:     { label: "Форма заявки",           days: 0 },
    tg:       { label: "Заявки в Telegram",      days: 0 },
    menu:     { label: "Меню / прайс",           days: 1 },
    booking:  { label: "Онлайн-запись / бронь",  days: 2 },
    catalog:  { label: "Каталог с фильтрами",    days: 2 },
    cart:     { label: "Корзина и заказ",        days: 2 },
    pay:      { label: "Онлайн-оплата",          days: 2 },
    gallery:  { label: "Галерея / портфолио",    days: 1 },
    reviews:  { label: "Отзывы",                 days: 0 },
    map:      { label: "Карта и контакты",       days: 0 },
    blog:     { label: "Блог / новости",         days: 2 },
    anim:     { label: "Анимации / 3D",          days: 3 },
    cms:      { label: "Админка для правок",     days: 2 },
    seo:      { label: "SEO и аналитика",        days: 1 },
  },
  includedPages: 3,                      // страниц без прибавки к сроку
  includedLangs: 2,                      // языков без прибавки к сроку
};

/* Назначения для фильтра каталога */
const PURPOSES = {
  vizitka: "Визитка специалиста",
  cafe: "Кафе и рестораны",
  shop: "Магазин / каталог",
  event: "Мероприятие",
  landing: "Лендинг услуги",
  beauty: "Салон и запись",
  night: "Клуб и бар",
  clinic: "Клиника",
};

/* Шаблоны. Новый шаблон = новая строка + скриншоты в shots/<folder>-d.jpg и -m.jpg. Цена берётся из CONFIG.types */
const TEMPLATES = [
  { folder: "vizitka",  name: "Анна Белова", purpose: "vizitka", type: "vizitka",
    desc: "Спокойный сайт психолога: услуги с ценами, отзывы, запись на встречу и дышащий круг.",
    feats: ["form", "menu", "reviews", "map"], term: "1 нед." },
  { folder: "art-expo", name: "Душанбе", purpose: "event", type: "event",
    desc: "Яркая выставка: живая арка-икат, программа, художники и сборка билета.",
    feats: ["anim", "gallery", "cart", "map"], term: "2 нед." },
  { folder: "coffee",   name: "Пиёла", purpose: "cafe", type: "cafe",
    desc: "Кофейня: рисованная анимация варки, меню, корзина, отзывы и вакансии.",
    feats: ["menu", "cart", "reviews", "anim", "map"], term: "2 нед." },
  { folder: "cosmetics", name: "Гулоб", purpose: "shop", type: "shop",
    desc: "Магазин косметики: каталог с фильтрами и поиском, быстрый просмотр, корзина.",
    feats: ["catalog", "cart", "form", "anim"], term: "2 нед." },
  { folder: "toza", name: "Тоза", purpose: "landing", type: "landing",
    desc: "Стирка ковров: ковёр-икат отмывается курсором, до и после, калькулятор цены и вызов курьера.",
    feats: ["form", "booking", "cart", "reviews", "anim", "map"], term: "1–2 нед." },
  { folder: "oina", name: "Оина", purpose: "beauty", type: "company",
    desc: "Салон красоты: прайс, мастера с графиком и онлайн-запись по свободному времени с переносом и отменой.",
    feats: ["booking", "form", "menu", "reviews", "anim", "map"], term: "2 нед." },
  { folder: "kashkashak", name: "Кашкашак", purpose: "night", type: "cafe",
    desc: "Ночной шоу-клуб 18+: вход с проверкой возраста, неоновая вывеска, афиша, бар с предзаказом и бронь стола на схеме зала.",
    feats: ["booking", "menu", "cart", "form", "anim", "map"], term: "2 нед." },  { folder: "clinic", name: "Дармон", purpose: "clinic", type: "company",
    desc: "Многопрофильная клиника: направления, прайс с поиском, программы обследования, врачи с графиком и онлайн-запись к врачу.",
    feats: ["booking", "menu", "cart", "form", "reviews", "map"], term: "2–3 нед." },
];

const VIA = { telegram: ["Telegram", "@username"], whatsapp: ["WhatsApp", "+992 …"], phone: ["Телефон", "+992 …"], email: ["Email", "name@mail.com"] };

/* ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches || document.body.classList.contains("still"); // still: страницы политик без анимаций
const money = n => n.toLocaleString("ru-RU") + " " + CONFIG.currency;
const from = n => CONFIG.showPrices ? "от " + money(n) : "по запросу";
const real = TEMPLATES.filter(t => !t.soon);
const src = t => CONFIG.base + t.folder + "/index.html";
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* --- подстановка настроек в страницу --- */
$$("[data-cfg]").forEach(el => { const v = CONFIG[el.dataset.cfg]; if (v) el.textContent = v; });
if ($("#statCount")) $("#statCount").textContent = real.length;
{
  const c = CONFIG.contacts, list = [];
  if (c.bot) list.push(["https://t.me/" + c.bot, "Telegram @" + c.bot]);
  else [].concat(c.telegram || []).forEach(u => list.push(["https://t.me/" + u, "Telegram @" + u]));
  if (c.whatsapp) list.push(["https://wa.me/" + c.whatsapp, "WhatsApp"]);
  if (c.phone) list.push(["tel:" + c.phone.replace(/[^\d+]/g, ""), c.phone]);
  if (c.email) list.push(["mailto:" + c.email, c.email]);
  if (c.instagram) list.push(["https://instagram.com/" + c.instagram, "Instagram @" + c.instagram]);
  $("#contactList").innerHTML = list.map(([href, t]) => `<li><a href="${esc(href)}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join("");
}

/* --- стопка листов в герое (главная) --- */
if ($("#sheets")) {
  const box = $("#sheets");
  box.innerHTML = real.map((t, i) => `
    <figure class="sheet" data-i="${i}" tabindex="0" aria-label="${esc(t.name)}">
      <img src="shots/${t.folder}-d.jpg" alt="${esc(t.name)}" ${i ? 'loading="lazy"' : ""}>
      <figcaption><span>${esc(t.name)}</span><b>${esc(PURPOSES[t.purpose])}</b></figcaption>
    </figure>`).join("") + `<span class="sheets__hint">нажмите, чтобы листать</span>`;
  const sheets = $$(".sheet", box);
  let order = sheets.map((_, i) => i), fan = 0.5;
  const lay = () => order.forEach((idx, pos) => {
    const s = sheets[idx], k = pos - (order.length - 1);   // 0 у верхнего листа
    s.style.zIndex = pos;
    s.style.transform = `translate(-50%,-50%) translate(${k * 9 * fan}px,${k * 10}px) rotate(${k * 1.6 * fan + (pos % 2 ? 0.5 : -0.5)}deg) scale(${1 + k * 0.025})`;
  });
  const next = () => { order.unshift(order.pop()); lay(); };
  box.addEventListener("click", e => { if (e.target.closest(".sheet")) next(); });
  box.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); next(); } });
  $(".hero").addEventListener("pointermove", e => { fan = 0.5 + 0.5 * (e.clientX / innerWidth); lay(); });
  lay();
  if (!reduce) { const t = setInterval(next, 3800); box.addEventListener("pointerenter", () => clearInterval(t)); }
}

/* --- каталог с фильтрами (главная) --- */
if ($("#catalogGrid")) {
  const grid = $("#catalogGrid"), pc = $("#purposeChips"), fc = $("#featureChips");
  let purpose = "all";
  const feats = new Set();
  const count = p => real.filter(t => t.purpose === p).length;
  pc.innerHTML = `<button class="chip" type="button" data-p="all" aria-pressed="true">Все<sup>${real.length}</sup></button>` +
    Object.entries(PURPOSES).map(([k, v]) => `<button class="chip" type="button" data-p="${k}" aria-pressed="false">${esc(v)}<sup>${count(k) || "скоро"}</sup></button>`).join("");
  const usedFeats = [...new Set(real.flatMap(t => t.feats))];
  fc.innerHTML = usedFeats.map(f => `<button class="chip" type="button" data-f="${f}" aria-pressed="false">${esc(CONFIG.features[f].label)}</button>`).join("");

  const card = t => t.soon ? `
    <article class="card card--soon">
      <span class="card__tag">скоро</span>
      <h3 class="card__title">${esc(t.name)}</h3>
      <p class="card__desc">${esc(t.desc)}</p>
      <a class="btn btn--line btn--sm" href="constructor.html?type=${t.purpose === "beauty" ? "vizitka" : "landing"}">Заказать такой</a>
    </article>` : `
    <article class="card">
      <div class="card__view" data-open="${t.folder}" role="button" tabindex="0" aria-label="Превью «${esc(t.name)}»">
        <img src="shots/${t.folder}-d.jpg" alt="" loading="lazy">
        <div class="card__phone"><img src="shots/${t.folder}-m.jpg" alt="" loading="lazy"></div>
        <i class="dim dim--w"><span>1440 px</span></i>
      </div>
      <div class="card__body">
        <span class="card__tag">${esc(PURPOSES[t.purpose])}</span>
        <h3 class="card__title">${esc(t.name)}</h3>
        <p class="card__desc">${esc(t.desc)}</p>
        <ul class="card__feats">${t.feats.map(f => `<li>${esc(CONFIG.features[f].label)}</li>`).join("")}</ul>
      </div>
      <div class="card__btns">
        <button class="btn btn--ink btn--sm" type="button" data-open="${t.folder}">Превью</button>
        <a class="btn btn--line btn--sm" href="${esc(src(t))}" target="_blank" rel="noopener">Открыть</a>
        <a class="btn btn--line btn--sm" href="constructor.html?like=${t.folder}">Хочу такой</a>
      </div>
      <div class="card__stamp">
        <div><span>Срок</span><b>${t.term}</b></div>
        <div><span>Цена</span><b>${from(CONFIG.types[t.type].price)}</b></div>
      </div>
    </article>`;

  const render = () => {
    const list = TEMPLATES.filter(t =>
      (purpose === "all" || t.purpose === purpose) &&
      (t.soon ? purpose !== "all" || !feats.size : [...feats].every(f => t.feats.includes(f))));
    grid.innerHTML = list.map(card).join("");
    translate(grid);
    $("#catalogEmpty").hidden = list.length > 0;
    more.hidden = list.length <= 3 || !grid.classList.contains("short");
    const n = purpose === "all" ? 0 : 1;
    fbtn.querySelector("sup").textContent = n + feats.size || "";
  };
  // телефон: фильтры прячутся за кнопкой «Фильтры», в каталоге сначала 3 шаблона
  const fbtn = document.createElement("button"), filters = $(".filters"), more = document.createElement("button");
  fbtn.type = "button"; fbtn.className = "filters__btn chip"; fbtn.setAttribute("aria-expanded", "false");
  fbtn.innerHTML = 'Фильтры<sup></sup>';
  filters.before(fbtn);
  fbtn.addEventListener("click", () => { const on = !filters.classList.contains("open"); filters.classList.toggle("open", on); fbtn.setAttribute("aria-expanded", on); });
  grid.classList.add("short");
  more.type = "button"; more.className = "btn btn--line catalog__more"; more.textContent = "Смотреть больше";
  grid.after(more);
  more.addEventListener("click", () => { grid.classList.remove("short"); more.hidden = true; });
  pc.addEventListener("click", e => {
    const b = e.target.closest("[data-p]"); if (!b) return;
    purpose = b.dataset.p;
    $$("[data-p]", pc).forEach(x => x.setAttribute("aria-pressed", x === b));
    render();
  });
  fc.addEventListener("click", e => {
    const b = e.target.closest("[data-f]"); if (!b) return;
    feats.has(b.dataset.f) ? feats.delete(b.dataset.f) : feats.add(b.dataset.f);
    b.setAttribute("aria-pressed", feats.has(b.dataset.f));
    render();
  });
  render();
}

/* --- просмотр шаблона во всплывающем окне (главная) --- */
if ($("#viewer")) {
  const dlg = $("#viewer"), frame = $("#viewerFrame");
  const open = folder => {
    const t = real.find(x => x.folder === folder);
    if (!t) return;
    $("#viewerTitle").textContent = L(t.name);
    $("#viewerOpen").href = frame.src = src(t);
    dlg.showModal();
  };
  document.addEventListener("click", e => { const o = e.target.closest("[data-open]"); if (o) open(o.dataset.open); });
  document.addEventListener("keydown", e => { const o = e.target.closest?.(".card__view"); if (o && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(o.dataset.open); } });
  $(".seg").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    $$(".seg button").forEach(x => x.setAttribute("aria-pressed", x === b));
    dlg.classList.toggle("phone", b.dataset.dev === "phone");
  });
  const close = () => dlg.close();
  $(".viewer__close").addEventListener("click", close);
  dlg.addEventListener("click", e => { if (e.target === dlg) close(); });
  dlg.addEventListener("close", () => { frame.src = "about:blank"; });
}

/* --- тарифы (главная и обслуживание) --- */
const tierHtml = (t, href) => `
  <article class="tier${t.hot ? " tier--hot" : ""}">${t.hot ? `<span class="tier__badge">часто берут</span>` : ""}
    <p class="mono">${esc(t.term)}</p>
    <h3>${esc(t.name)}</h3>
    <div class="tier__price">${from(t.price)}</div>
    <ul>${t.items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>
    <a class="btn btn--line" href="${href}">Обсудить</a>
  </article>`;
if ($("#tiers")) $("#tiers").innerHTML = CONFIG.tiers.map(t => tierHtml(t, "constructor.html")).join("");
if ($("#serviceTiers")) $("#serviceTiers").innerHTML = CONFIG.service.map(t => tierHtml(t, "#service-order")).join("");

/* =====================================================================
   ЗАЯВКИ: общее для конструктора и обслуживания
   ===================================================================== */
const opt = (name, value, label, type = "radio", extra = "") =>
  `<label class="opt"><input type="${type}" name="${name}" value="${esc(value)}"><span>${extra}${esc(label)}</span></label>`;

const validContact = (via, v) => ({
  telegram: /^@?[a-zA-Z0-9_]{4,32}$|^\+?[\d\s()-]{9,}$/,
  whatsapp: /^\+?[\d\s()-]{9,}$/,
  phone: /^\+?[\d\s()-]{9,}$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
})[via]?.test(v) ?? false;

// подпись и подсказка поля контакта под выбранный способ связи
const syncContact = f => {
  const [label, ph] = VIA[f.via.value] || VIA.telegram;
  $("#contactLabel").textContent = L(label) + " *";
  f.contact.placeholder = f.contact.dataset.ph = ph;
};

/* Заявка уходит на сервер (CONFIG.api или api/lead.php): сохраняется в базу и пересылается в Telegram.
   Если сервера нет (сайт открыт как файл или PHP не работает), false и запасной путь через чат. */
async function sendLead(data) {
  try {
    const r = await fetch(CONFIG.api ? CONFIG.api.replace(/\/+$/, "") + "/lead" : "api/lead.php", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...data, lang: LANG }),
    });
    const j = r.ok && await r.json();
    return j && j.ok === true ? j : null;   // { ok, id, code }: code открывает заявку в боте
  } catch (e) { return null; }
}

// общая проверка имени, контакта и согласия; true = можно отправлять
function checkForm(f) {
  const err = $("#formErr"), bad = [];
  $$("[aria-invalid]", f).forEach(x => x.removeAttribute("aria-invalid"));
  if (f.name.value.trim().length < 2) bad.push(f.name);
  if (!validContact(f.via.value, f.contact.value.trim())) bad.push(f.contact);
  if (!f.agree.checked) bad.push(f.agree);
  if (!bad.length) { err.textContent = ""; return true; }
  bad.forEach(x => x.setAttribute("aria-invalid", "true"));
  err.textContent = L(bad[0] === f.agree ? "Отметьте согласие на обработку данных" : bad[0] === f.name ? "Как к вам обращаться?" : "Проверьте контакт для связи");
  bad[0].focus();
  return false;
}

// отправка + окно с результатом
async function submitLead(f, data) {
  const submit = f.querySelector("[type=submit]");
  submit.disabled = true;
  const c = CONFIG.contacts;
  // вкладку для бота открываем сразу по нажатию: после ожидания сервера браузер её заблокирует
  const win = c.bot ? window.open("", "_blank") : null;
  const sent = await sendLead({ ...data, website: f.website.value });
  submit.disabled = false;
  const btn = $("#sendTg"), text = data.text;
  $("#doneText").textContent = text;
  $("#copyBtn").textContent = L("Скопировать текст");
  // с кодом бот сам пришлёт клиенту его техзадание и свяжет чат с заявкой
  const tgUrl = c.bot ? `https://t.me/${c.bot}` + (sent?.code ? "?start=" + sent.code : "") : "https://t.me/" + [].concat(c.telegram)[0];
  btn.href = tgUrl;
  let opened = false;
  const go = () => { if (win) { win.opener = null; win.location.href = tgUrl; opened = true; } };
  if (sent) {
    $("#doneLead").textContent = L(c.bot ? "Заявка отправлена. Открываем нашего бота в Telegram: нажмите «Старт», и техзадание придёт туда автоматически." : "Заявка отправлена. Мы свяжемся с вами в течение дня.");
    btn.textContent = L(c.bot ? "Открыть бота в Telegram" : "Написать нам в Telegram");
    go();
  } else if (CONFIG.submitTo === "whatsapp" && c.whatsapp) {
    btn.href = `https://wa.me/${c.whatsapp}?text=${encodeURIComponent(text)}`; btn.textContent = L("Отправить в WhatsApp");
    $("#doneLead").textContent = L("Отправьте заявку нам в WhatsApp, ответим в течение дня.");
  } else if (CONFIG.submitTo === "email" && c.email) {
    btn.href = `mailto:${c.email}?subject=${encodeURIComponent("Заявка с сайта")}&body=${encodeURIComponent(text)}`; btn.textContent = L("Отправить на почту");
    $("#doneLead").textContent = L("Отправьте заявку нам на почту, ответим в течение дня.");
  } else {
    btn.textContent = L("Открыть Telegram");
    $("#doneLead").textContent = L("Текст заявки скопирован. Откройте чат и вставьте его, ответим в течение дня.");
    copy(text);
    go();
  }
  if (win && !opened) win.close();   // WhatsApp/почта: пустая вкладка не нужна
  $("#done").showModal();
}

const copy = t => navigator.clipboard?.writeText(t).catch(() => {});
if ($("#done")) {
  $("#copyBtn").addEventListener("click", e => { copy($("#doneText").textContent); e.target.textContent = L("Скопировано ✓"); });
  $("#doneClose").addEventListener("click", () => $("#done").close());
}

/* --- форма обслуживания (service.html) --- */
if ($("#serviceForm")) {
  const f = $("#serviceForm");
  $("#optPlan").innerHTML = `<span class="opts__label">Тариф</span>` + CONFIG.service.map(t => opt("plan", t.id, t.name)).join("") + opt("plan", "none", "Пока не знаю");
  $("#optVia").innerHTML = `<span class="opts__label">Как с вами связаться</span>` + Object.entries(VIA).map(([k, [l]]) => opt("via", k, l)).join("");
  f.via.value = "telegram";
  f.plan.value = "none";
  syncContact(f);
  f.addEventListener("change", e => { if (e.target.name === "via") syncContact(f); });
  document.addEventListener("langchange", () => syncContact(f));
  // «Обсудить» у тарифа сразу выбирает его в форме
  $("#serviceTiers").addEventListener("click", e => {
    const card = e.target.closest(".tier"); if (!card || !e.target.closest("a")) return;
    f.plan.value = CONFIG.service[$$(".tier", $("#serviceTiers")).indexOf(card)].id;
  });
  f.addEventListener("submit", e => {
    e.preventDefault();
    if (!checkForm(f)) return;
    const plan = CONFIG.service.find(t => t.id === f.plan.value);
    const line = (k, v) => v ? `${k}: ${v}\n` : "";
    const text = `ЗАЯВКА НА ОБСЛУЖИВАНИЕ — ${CONFIG.name}\n\n` +
      line("Сайт", f.site.value.trim()) + line("Тариф", plan && `${plan.name} (${from(plan.price)} ${plan.term})`) +
      line("Задача", f.comment.value.trim()) + `\n` +
      line("Имя", f.name.value.trim()) + line(VIA[f.via.value][0], f.contact.value.trim());
    submitLead(f, { name: f.name.value.trim(), via: f.via.value, contact: f.contact.value.trim(), type: "service", text });
  });
}

/* --- «Сайт для …»: слово печатается и стирается по буквам (главная) --- */
const FOR_WORDS = {
  ru: ["кофейни", "салона красоты", "магазина", "психолога", "выставки", "ресторана", "автосервиса"],
  tg: ["қаҳвахона", "салони зебоӣ", "мағоза", "равоншинос", "намоишгоҳ", "тарабхона", "автосервис"],
  en: ["a coffee shop", "a beauty salon", "a store", "a psychologist", "an exhibition", "a restaurant", "a car service"],
};
if ($("#forWord")) {
  const el = $("#forWord");
  const words = () => FOR_WORDS[LANG] || FOR_WORDS.ru;
  let i = 0, pos = words()[0].length, dir = -1, wait = 2200;
  el.textContent = words()[0];
  document.addEventListener("langchange", () => { el.textContent = words()[i % words().length]; pos = el.textContent.length; dir = -1; });
  const tick = () => {
    const word = words()[i % words().length];
    if (reduce) { el.textContent = word; i++; return setTimeout(tick, 2600); }
    if (wait > 0) { const w = wait; wait = 0; return setTimeout(tick, w); }
    pos = Math.max(0, Math.min(word.length, pos + dir));
    el.textContent = word.slice(0, pos);
    if (dir < 0 && pos === 0) { i++; dir = 1; wait = 250; }
    else if (dir > 0 && pos === words()[i % words().length].length) { dir = -1; wait = 2200; }
    setTimeout(tick, dir < 0 ? 35 : 70);
  };
  tick();
}

/* --- язык: выбор запоминается и действует на всех страницах --- */
const PAGE_TITLE = document.title;
function setLang(lang) {
  if (!(lang in DICTS) && lang !== "ru") lang = "ru";
  LANG = lang;
  document.documentElement.lang = lang;
  $$(".lang button").forEach(b => b.setAttribute("aria-pressed", b.dataset.lang === lang));
  translate(document.body);
  $$("[data-l]").forEach(el => el.hidden = el.dataset.l !== lang);   // целые блоки на своём языке (политика)
  document.title = L(PAGE_TITLE);
  if ($("#formErr")) $("#formErr").textContent = "";
  document.dispatchEvent(new Event("langchange"));
  try { localStorage.setItem("lang", lang); } catch (e) {}
}
/* языки: один блок с текущим языком, по нажатию выпадает список */
if ($(".lang")) {
  const box = $(".lang"), menu = document.createElement("div"), cur = document.createElement("button");
  menu.className = "lang__menu"; menu.hidden = true;
  menu.append(...$$("[data-lang]", box));
  cur.type = "button"; cur.className = "lang__cur";
  cur.setAttribute("aria-haspopup", "true"); cur.setAttribute("aria-expanded", "false"); cur.setAttribute("aria-label", "Язык");
  box.append(cur, menu);
  const show = on => { menu.hidden = !on; cur.setAttribute("aria-expanded", on); };
  cur.addEventListener("click", () => show(menu.hidden));
  menu.addEventListener("click", e => { const b = e.target.closest("[data-lang]"); if (b) { setLang(b.dataset.lang); show(false); cur.focus(); } });
  document.addEventListener("click", e => { if (!box.contains(e.target)) show(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !menu.hidden) { show(false); cur.focus(); } });
  document.addEventListener("langchange", () => { cur.textContent = $("[data-lang][aria-pressed=true]", menu)?.textContent || "RU"; });
}
{
  let saved = "ru";
  try { saved = localStorage.getItem("lang") || "ru"; } catch (e) {}
  setLang(saved);
}

/* --- меню разделов на телефоне: кнопка ☰ раскрывает .nav под шапкой --- */
if ($(".top .nav")) {
  const top = $(".top"), nav = $(".top .nav");
  nav.id = "siteNav";
  const b = document.createElement("button");
  b.type = "button"; b.className = "nav-toggle";
  b.setAttribute("aria-controls", "siteNav"); b.setAttribute("aria-expanded", "false"); b.setAttribute("aria-label", "Меню");
  b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path class="bars" d="M4 7h16M4 12h16M4 17h16"/><path class="x" d="M6 6l12 12M18 6L6 18"/></svg>';
  top.append(b);
  const set = on => { top.classList.toggle("open", on); b.setAttribute("aria-expanded", on); };
  b.addEventListener("click", () => set(!top.classList.contains("open")));
  nav.addEventListener("click", e => { if (e.target.closest("a")) set(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") set(false); });
}

/* на главной ссылки «index.html#…» ведут на ту же страницу: делаем их просто «#…»,
   иначе Chrome при открытии файла с диска пишет в консоль «Unsafe attempt to load URL» */
if (/(^|\/)(index\.html)?$/.test(location.pathname)) $$('a[href^="index.html#"]').forEach(a => a.setAttribute("href", a.getAttribute("href").slice(10)));

/* --- плавное появление блоков при прокрутке --- */
document.addEventListener("DOMContentLoaded", () => {
  if (reduce || !("IntersectionObserver" in window)) return;
  const sel = ".sec-head, .tier, .person, .steps li, .incl div, .faq details, .order__grid > *, .doc h2, .doc p, .doc ul, .foot__big, .foot__cols > *, .err > *";
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    const el = e.target;
    io.unobserve(el);
    el.classList.add("in");
    // снимаем класс после показа, чтобы вернулись обычные hover-переходы
    setTimeout(() => { el.classList.remove("rv", "in"); el.style.removeProperty("--d"); }, 800 + parseFloat(el.style.getPropertyValue("--d") || 0) * 1000);
  }), { rootMargin: "0px 0px -8% 0px" });
  $$(sel).forEach(el => {
    // форму не трогаем: поле name="style" перекрывает form.style; то, что видно сразу, не прячем
    if (el.tagName === "FORM" || el.getBoundingClientRect().top < innerHeight * .9) return;
    const i = [...el.parentElement.children].indexOf(el);
    el.style.setProperty("--d", Math.min(i, 5) * 0.07 + "s");
    el.classList.add("rv");
    io.observe(el);
  });
});
