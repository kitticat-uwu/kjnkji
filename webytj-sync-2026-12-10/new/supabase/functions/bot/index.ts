// WebyTj: Telegram-бот (вебхук). Подключается кнопкой «Подключить» в админке (panel/).
// Клиентам: меню (шаблоны, конструктор, цены, обслуживание), язык RU/TJ/EN, любое сообщение уходит команде.
// Команде: заявки с сайта и из бота с кнопками «Беру» / «Готово», ответ клиенту реплаем, /leads, /stats.
import { db, enc, env, getLead, h, leadKb, leadText, notifyLead, SITE, team, tg, webhookSecret } from "../_shared/core.ts";

/* ---------- тексты для клиентов ---------- */
type Lang = "ru" | "tg" | "en";
const T: Record<Lang, Record<string, string>> = {
'ru': {
  'brief': "Ваше техзадание №%d у нас ✅\n\nМы изучим его и ответим прямо здесь, обычно в течение дня. Хотите что-то добавить (фото, логотип, пожелания)? Просто напишите в этот чат.\n\n— — —\n%s",
  'hello': "Здравствуйте, %s! Это WebyTj, студия сайтов в Душанбе.\n\nДелаем сайты для бизнеса: визитки, лендинги, сайты для кафе и ресторанов, интернет-магазины. С доменом, заявками в Telegram и 3 месяцами поддержки.\n\nВыберите, что вас интересует, или просто напишите сообщение: ответит живой человек.",
  'b_tpl': '🗂 Шаблоны', 'b_build': '🧩 Собрать сайт', 'b_price': '💰 Цены', 'b_serv': '🛠 Обслуживание', 'b_write': '✍️ Написать нам', 'b_lang': '🌐 Язык',
  'tpl': "Готовые шаблоны с живыми демо: кафе, магазин, салон, визитка специалиста и другие. Любой перекрасим и наполним под ваш бизнес.", 'tpl_btn': 'Смотреть шаблоны',
  'build': "В конструкторе за 2–3 минуты соберёте техзадание: тип сайта, стиль, функции. Сразу увидите ориентир цены и срок, а заявка придёт нам.", 'build_btn': 'Открыть конструктор',
  'price': "Ориентировочные цены (итог зависит от объёма):\n\n• Визитка — от 2 000 с.\n• Лендинг — от 3 000 с.\n• Мероприятие — от 4 000 с.\n• Кафе / ресторан — от 5 000 с.\n• Сайт компании — от 5 000 с.\n• Магазин — от 8 000 с.\n\nВ цену входят дизайн под ваш бренд, сервер и база заявок, 3 месяца поддержки. Точную сумму назовём после короткого разговора.",
  'serv': "Берём сайт на обслуживание: хостинг и домен, резервные копии, защита, правки. Тарифы от 300 с. в месяц, разовая работа от 200 с.", 'serv_btn': 'Подробнее',
  'write': "Напишите одним сообщением, чем занимается ваш бизнес и какой сайт нужен. Можно приложить фото или голосовое. Мы ответим прямо здесь.",
  'got': "Спасибо! Передали команде, ответим здесь в ближайшее время (обычно в течение дня).",
  'flood': "Сообщений слишком много. Мы уже получили ваше обращение и скоро ответим.",
  'lang': "Выберите язык · Забонро интихоб кунед · Choose a language",
},
'tg': {
  'brief': "Супориши техникии шумо №%d ба мо расид ✅\n\nМо онро меомӯзем ва ҳамин ҷо ҷавоб медиҳем, одатан дар давоми рӯз. Агар чизе илова кардан хоҳед (акс, логотип, хоҳишҳо), ба ҳамин чат нависед.\n\n— — —\n%s",
  'hello': "Ассалому алейкум, %s! Ин WebyTj, студияи сохтани сайтҳо дар Душанбе.\n\nМо барои тиҷорат сайт месозем: визиткаҳо, лендингҳо, сайт барои қаҳвахона ва тарабхона, мағозаҳои интернетӣ. Бо домен, дархостҳо дар Telegram ва 3 моҳ дастгирӣ.\n\nЧизи лозимаро интихоб кунед ё ба мо паём нависед: ба шумо одами зинда ҷавоб медиҳад.",
  'b_tpl': '🗂 Шаблонҳо', 'b_build': '🧩 Сайт созед', 'b_price': '💰 Нархҳо', 'b_serv': '🛠 Хизматрасонӣ', 'b_write': '✍️ Ба мо нависед', 'b_lang': '🌐 Забон',
  'tpl': "Шаблонҳои тайёр бо намоиши зинда: қаҳвахона, мағоза, салон, визиткаи мутахассис ва ғайра. Ҳар якеро барои тиҷорати шумо ранг ва пур мекунем.", 'tpl_btn': 'Дидани шаблонҳо',
  'build': "Дар конструктор дар 2–3 дақиқа супориши техникиро ҷамъ мекунед: навъи сайт, услуб, функсияҳо. Нарх ва мӯҳлати тахминиро дарҳол мебинед, дархост ба мо меояд.", 'build_btn': 'Кушодани конструктор',
  'price': "Нархҳои тахминӣ (маблағи ниҳоӣ аз ҳаҷми кор вобаста аст):\n\n• Визитка — аз 2 000 с.\n• Лендинг — аз 3 000 с.\n• Чорабинӣ — аз 4 000 с.\n• Қаҳвахона / тарабхона — аз 5 000 с.\n• Сайти ширкат — аз 5 000 с.\n• Мағоза — аз 8 000 с.\n\nДар нарх дизайн барои бренди шумо, сервер ва базаи дархостҳо, 3 моҳ дастгирӣ дохил аст. Маблағи дақиқро пас аз сӯҳбати кӯтоҳ мегӯем.",
  'serv': "Сайтро ба хизматрасонӣ мегирем: хостинг ва домен, нусхаҳои эҳтиётӣ, ҳифз, ислоҳҳо. Тарифҳо аз 300 с. дар як моҳ, кори яккарата аз 200 с.", 'serv_btn': 'Муфассал',
  'write': "Дар як паём нависед, ки тиҷорати шумо бо чӣ машғул аст ва чӣ гуна сайт лозим. Метавонед акс ё паёми овозӣ замима кунед. Мо ҳамин ҷо ҷавоб медиҳем.",
  'got': "Ташаккур! Ба даста расонидем, ба зудӣ ҳамин ҷо ҷавоб медиҳем (одатан дар давоми рӯз).",
  'flood': "Паёмҳо хеле зиёданд. Мо муроҷиати шуморо гирифтем ва ба зудӣ ҷавоб медиҳем.",
  'lang': "Выберите язык · Забонро интихоб кунед · Choose a language",
},
'en': {
  'brief': "We have your brief №%d ✅\n\nWe will review it and reply right here, usually within a day. Want to add something (photos, logo, wishes)? Just write in this chat.\n\n— — —\n%s",
  'hello': "Hello, %s! This is WebyTj, a web studio in Dushanbe.\n\nWe build websites for business: business cards, landing pages, sites for cafés and restaurants, online shops. Domain, Telegram leads and 3 months of support included.\n\nPick what you need below or just send us a message: a real person will reply.",
  'b_tpl': '🗂 Templates', 'b_build': '🧩 Build a site', 'b_price': '💰 Prices', 'b_serv': '🛠 Maintenance', 'b_write': '✍️ Message us', 'b_lang': '🌐 Language',
  'tpl': "Ready-made templates with live demos: café, shop, salon, specialist card and more. We restyle and fill any of them for your business.", 'tpl_btn': 'View templates',
  'build': "In the builder you put together a brief in 2–3 minutes: site type, style, features. You see an estimated price and timeline right away, and the request comes to us.", 'build_btn': 'Open the builder',
  'price': "Approximate prices (the final cost depends on scope):\n\n• Business card site — from 2,000 TJS\n• Landing page — from 3,000 TJS\n• Event — from 4,000 TJS\n• Café / restaurant — from 5,000 TJS\n• Company site — from 5,000 TJS\n• Online shop — from 8,000 TJS\n\nIncludes design for your brand, server and leads database, 3 months of support. We give the exact price after a short call.",
  'serv': "We look after your site: hosting and domain, backups, security, edits. Plans from 300 TJS a month, one-off jobs from 200 TJS.", 'serv_btn': 'Learn more',
  'write': "Tell us in one message what your business does and what site you need. Photos and voice notes are welcome. We will reply right here.",
  'got': "Thank you! We passed it to the team and will reply here soon (usually within a day).",
  'flood': "Too many messages. We already have your request and will reply soon.",
  'lang': "Выберите язык · Забонро интихоб кунед · Choose a language",
},};
const menu = (l: Lang) => ({ keyboard: [
  [{ text: T[l].b_tpl }, { text: T[l].b_build }],
  [{ text: T[l].b_price }, { text: T[l].b_serv }],
  [{ text: T[l].b_write }, { text: T[l].b_lang }],
], resize_keyboard: true, is_persistent: true });
const langKb = { inline_keyboard: [[{ text: "🇷🇺 Русский", callback_data: "lang:ru" }, { text: "🇹🇯 Тоҷикӣ", callback_data: "lang:tg" }, { text: "🇬🇧 English", callback_data: "lang:en" }]] };
const urlKb = (text: string, url: string) => ({ inline_keyboard: [[{ text, url }]] });

const DEV_HELP = "Вы в команде WebyTj ✅\n\nСюда приходят заявки с сайта и сообщения клиентов из бота.\n• Под заявкой кнопки «🙋 Беру» и «✅ Готово».\n• Чтобы ответить клиенту из бота, сделайте <b>reply</b> на его сообщение: ответ уйдёт ему от имени бота (текст, фото, голосовое, файл).\n\n/leads открытые заявки\n/stats статистика\n/help эта подсказка";

/* ---------- кто пишет ---------- */
// deno-lint-ignore no-explicit-any
type From = any;
const getUser = async (chat: number) => (await db.from("bot_users").select("*").eq("chat_id", chat).maybeSingle()).data;
const guessLang = (code?: string): Lang => {
  const c = String(code ?? "").slice(0, 2);
  return c === "tg" ? "tg" : ["ru", "uk", "be", "kk", "uz", "ky", "az", ""].includes(c) ? "ru" : "en";
};
const who = (f: From) => {
  const n = `${f.first_name ?? ""} ${f.last_name ?? ""}`.trim();
  return f.username ? (n ? `${n} (@${f.username})` : "@" + f.username) : (n || "без имени");
};
const teamNames = () => env("BOT_TEAM").split(",").map((x) => x.trim().replace(/^@/, "").toLowerCase()).filter(Boolean);
// участник команды: уже вошёл, или его @ указан в секрете BOT_TEAM
async function isDev(chat: number, f: From): Promise<boolean> {
  if ((await getUser(chat))?.role === "dev") return true;
  return !!f?.username && teamNames().includes(String(f.username).toLowerCase());
}
async function makeDev(chat: number, f: From) {
  await db.from("bot_users").upsert({ chat_id: chat, role: "dev", name: await enc(who(f)), username: await enc(f.username ?? ""), lang: "ru" });
  await tg("setMyCommands", { scope: { type: "chat", chat_id: chat }, commands: [
    { command: "leads", description: "Открытые заявки" },
    { command: "stats", description: "Статистика заявок" },
    { command: "help", description: "Как отвечать клиентам" },
  ] });
}
// сравнение секрета за постоянное время
const same = (a: string, b: string) => a.length === b.length && [...a].reduce((x, ch, i) => x | (ch.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;

Deno.serve(async (req) => {
  // запрос принимаем только от Telegram: он присылает секрет, заданный при подключении вебхука
  if (req.method !== "POST" || !same(await webhookSecret(), req.headers.get("x-telegram-bot-api-secret-token") ?? "")) return new Response("{}", { status: 403 });
  // deno-lint-ignore no-explicit-any
  let u: any;
  try { u = await req.json(); } catch { return new Response("{}"); }
  try { await handle(u); } catch (e) { console.error("bot:", e); }
  // всегда 200: иначе Telegram будет повторять то же обновление
  return new Response("{}", { headers: { "Content-Type": "application/json" } });
});

// deno-lint-ignore no-explicit-any
async function handle(u: any) {
  const site = SITE.split(",")[0].trim();

  /* ---------- кнопки ---------- */
  if (u.callback_query) {
    const cq = u.callback_query;
    const chat = Number(cq.message?.chat?.id ?? 0);
    const data = String(cq.data ?? "");
    let toast = "", m: RegExpMatchArray | null;
    if ((m = data.match(/^lang:(ru|tg|en)$/))) {
      const l = m[1] as Lang;
      await db.from("bot_users").update({ lang: l }).eq("chat_id", chat);
      await tg("deleteMessage", { chat_id: chat, message_id: cq.message.message_id });
      await tg("sendMessage", { chat_id: chat, text: T[l].hello.replace("%s", cq.from?.first_name ?? ""), reply_markup: menu(l) });
    } else if ((m = data.match(/^(take|done):(\d+)$/)) && await isDev(chat, cq.from)) {
      const l = await getLead(Number(m[2]));
      if (l) {
        const me = cq.from?.username ? "@" + cq.from.username : (cq.from?.first_name ?? "команда");
        if (m[1] === "take") {
          l.taken_by = l.taken_by === me ? null : me;
          await db.from("leads").update({ taken_by: l.taken_by }).eq("id", l.id);
          toast = l.taken_by ? "Заявка ваша" : "Снято с вас";
        } else {
          l.done = !l.done;
          await db.from("leads").update({ done: l.done }).eq("id", l.id);
          toast = l.done ? "Отмечено: обработано" : "Вернули в работу";
        }
        await tg("editMessageText", { chat_id: chat, message_id: cq.message.message_id, text: leadText(l), parse_mode: "HTML", disable_web_page_preview: true, reply_markup: leadKb(l) });
      }
    }
    await tg("answerCallbackQuery", { callback_query_id: cq.id, text: toast });
    return;
  }

  const msg = u.message;
  if (!msg?.from || msg.from.is_bot) return;
  const chat = Number(msg.chat.id), from = msg.from;
  const text = String(msg.text ?? "").trim();
  const cmd = (text.split(" ")[0] ?? "").replace(/@\w+$/, "").toLowerCase();
  const isPrivate = msg.chat.type === "private";

  // техзадание с сайта: t.me/<бот>?start=<код> присылает клиенту его заявку и связывает чат с ней (до проверки команды, чтобы и мы могли проверить)
  const arg = cmd === "/start" ? (text.split(/\s+/)[1] ?? "") : "";
  if (isPrivate && /^[a-f0-9]{32}$/.test(arg) && await claimLead(chat, from, arg)) return;

  /* ---------- команда ---------- */
  // вход по коду из секрета BOT_TEAM_CODE: /team КОД, работает и в группе
  const code = env("BOT_TEAM_CODE");
  if (cmd === "/team" && code && same(code, text.slice(5).trim())) {
    await makeDev(chat, isPrivate ? from : { first_name: msg.chat.title ?? "группа" });
    await tg("sendMessage", { chat_id: chat, text: DEV_HELP, parse_mode: "HTML" });
    return;
  }
  if (await isDev(chat, from)) {
    if ((await getUser(chat))?.role !== "dev") await makeDev(chat, from);
    const reply = msg.reply_to_message?.message_id;
    if (reply) {
      const { data: link } = await db.from("bot_links").select("client_chat").eq("dev_chat", chat).eq("dev_msg", reply).maybeSingle();
      if (link) {
        const ok = await tg("copyMessage", { chat_id: Number(link.client_chat), from_chat_id: chat, message_id: msg.message_id });
        if (ok) await tg("setMessageReaction", { chat_id: chat, message_id: msg.message_id, reaction: [{ type: "emoji", emoji: "👍" }] });
        else await tg("sendMessage", { chat_id: chat, reply_to_message_id: msg.message_id, text: "⚠️ Не доставлено: возможно, клиент остановил бота." });
        return;
      }
    }
    if (cmd === "/leads") {
      const { data: rows } = await db.from("leads").select("id").eq("done", false).order("id", { ascending: false }).limit(5);
      if (!rows?.length) await tg("sendMessage", { chat_id: chat, text: "🎉 Открытых заявок нет." });
      for (const r of (rows ?? []).reverse()) {
        const l = await getLead(r.id);
        if (l) await tg("sendMessage", { chat_id: chat, text: leadText(l), parse_mode: "HTML", disable_web_page_preview: true, reply_markup: leadKb(l) });
      }
    } else if (cmd === "/stats") {
      // deno-lint-ignore no-explicit-any
      const n = async (f: (q: any) => any) => (await f(db.from("leads").select("id", { count: "exact", head: true }))).count ?? 0;
      const ago = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();
      const tz = 5 * 3600_000, now = Date.now() + tz;   // Душанбе: UTC+5 без перехода на летнее время
      const today = new Date(now - now % 86400_000 - tz).toISOString();
      const clients = (await db.from("bot_users").select("chat_id", { count: "exact", head: true }).eq("role", "client")).count ?? 0;
      const s = "📊 <b>Заявки</b>\n"
        + `Сегодня: ${await n((q) => q.gte("created", today))}\n`
        + `7 дней: ${await n((q) => q.gte("created", ago(7)))}\n`
        + `30 дней: ${await n((q) => q.gte("created", ago(30)))}\n`
        + `Открытых: ${await n((q) => q.eq("done", false))} (никто не взял: ${await n((q) => q.eq("done", false).is("taken_by", null))})\n\n`
        + `👥 Клиентов в боте: ${clients}`;
      await tg("sendMessage", { chat_id: chat, text: s, parse_mode: "HTML" });
    } else {
      await tg("sendMessage", { chat_id: chat, text: DEV_HELP, parse_mode: "HTML" });
    }
    return;
  }
  if (!isPrivate) return;   // в чужих группах бот молчит

  /* ---------- клиент ---------- */
  let usr = await getUser(chat);
  if (!usr) {
    await db.from("bot_users").insert({ chat_id: chat, role: "client", name: await enc(who(from)), username: await enc(from.username ?? ""), lang: guessLang(from.language_code) });
    usr = await getUser(chat);
  }
  const L: Lang = (usr?.lang as Lang) in T ? usr.lang : "ru";
  const t = T[L];
  const send = (s: string, kb?: unknown) => tg("sendMessage", { chat_id: chat, text: s, disable_web_page_preview: true, ...(kb ? { reply_markup: kb } : {}) });
  // кнопка меню на любом из трёх языков
  const is = (k: string) => Object.values(T).some((x) => x[k] === text);

  if (cmd === "/start" || cmd === "/menu") return void await send(t.hello.replace("%s", from.first_name ?? ""), menu(L));
  if (cmd === "/lang" || is("b_lang")) return void await send(t.lang, langKb);
  if (is("b_tpl")) return void await send(t.tpl, urlKb(t.tpl_btn, `${site}/#catalog`));
  if (is("b_build")) return void await send(t.build, urlKb(t.build_btn, `${site}/constructor.html`));
  if (is("b_price")) return void await send(t.price, urlKb(t.build_btn, `${site}/constructor.html`));
  if (is("b_serv")) return void await send(t.serv, urlKb(t.serv_btn, `${site}/service.html`));
  if (is("b_write")) return void await send(t.write);
  if (cmd.startsWith("/")) return void await send(t.write, menu(L));

  // не больше 20 сообщений в час от одного клиента, чтобы спам не завалил команду
  const hour = Math.floor(Date.now() / 3600_000);
  const { data: fl } = await db.from("bot_flood").select("hour,n").eq("chat_id", chat).maybeSingle();
  const cntH = fl && Number(fl.hour) === hour ? fl.n + 1 : 1;
  await db.from("bot_flood").upsert({ chat_id: chat, hour, n: cntH });
  if (cntH > 20) { if (cntH === 21) await send(t.flood); return; }

  const kind = msg.photo ? "[фото]" : msg.voice ? "[голосовое]" : msg.document ? "[файл]" : msg.video ? "[видео]" : "";
  const body = `${kind} ${text || String(msg.caption ?? "").trim()}`.trim() || "[сообщение]";
  const media = text === "";
  const devs = await team();
  // deno-lint-ignore no-explicit-any
  const link = async (r: any, dev: number) => { if (r) await db.from("bot_links").upsert({ dev_chat: dev, dev_msg: r.result.message_id, client_chat: chat }); };

  const { data: last } = usr?.last_lead ? await db.from("leads").select("id,created").eq("id", usr.last_lead).maybeSingle() : { data: null };
  if (!last || new Date(last.created).getTime() < Date.now() - 12 * 3600_000) {
    // первое обращение за 12 часов становится заявкой: видна в админке и в /leads
    const contact = from.username ? "@" + from.username : "tg id " + chat;
    const { data: ins, error } = await db.from("leads").insert({
      ip: "bot", name: await enc(who(from)), via: "telegram", contact: await enc(contact), type: "bot", lang: L, text: await enc(body),
    }).select("id").single();
    if (error || !ins) { console.error("bot lead db:", error); return; }
    await db.from("bot_users").update({ last_lead: ins.id }).eq("chat_id", chat);
    const l = await getLead(ins.id);
    if (l) await notifyLead(l, chat);
    if (media) for (const dev of devs) await link(await tg("copyMessage", { chat_id: dev, from_chat_id: chat, message_id: msg.message_id }), dev);
    await send(t.got);
  } else {
    // продолжение разговора: просто передаём команде с подписью, к какой заявке
    const head = `💬 <b>${h(who(from))}</b> · заявка №${last.id}`;
    for (const dev of devs) {
      const r = media
        ? await tg("copyMessage", { chat_id: dev, from_chat_id: chat, message_id: msg.message_id, parse_mode: "HTML", caption: head + (msg.caption ? "\n\n" + h(msg.caption) : "") })
        : await tg("sendMessage", { chat_id: dev, text: `${head}\n\n${h(text)}`, parse_mode: "HTML", disable_web_page_preview: true });
      await link(r, dev);
    }
  }
}

// клиент пришёл с сайта по ссылке с кодом заявки: отдаём ему техзадание, команде — сообщение, на которое можно ответить реплаем
async function claimLead(chat: number, from: From, code: string): Promise<boolean> {
  const { data: row } = await db.from("leads").select("id").eq("start_code", code).maybeSingle();
  if (!row) return false;   // код уже использован: обычное приветствие
  await db.from("leads").update({ start_code: null, client_chat: chat }).eq("id", row.id);
  const l = await getLead(row.id);
  if (!l) return false;
  const L: Lang = (l.lang as Lang) in T ? l.lang as Lang : "ru";
  const usr = await getUser(chat);
  if (!usr) await db.from("bot_users").insert({ chat_id: chat, role: "client", name: await enc(who(from)), username: await enc(from.username ?? ""), lang: L, last_lead: l.id });
  else if (usr.role === "client") await db.from("bot_users").update({ lang: L, last_lead: l.id }).eq("chat_id", chat);
  const brief = l.text.length > 3500 ? l.text.slice(0, 3500) + "…" : l.text;
  await tg("sendMessage", { chat_id: chat, text: T[L].brief.replace("%d", String(l.id)).replace("%s", () => brief), disable_web_page_preview: true, reply_markup: menu(L) });
  const note = `📲 <b>${h(who(from))}</b> открыл бота по заявке №${l.id}\nОтветьте <b>реплаем</b> на это сообщение: ответ уйдёт клиенту в бот.`;
  for (const dev of await team()) {
    const r = await tg("sendMessage", { chat_id: dev, text: note, parse_mode: "HTML" });
    if (r) await db.from("bot_links").upsert({ dev_chat: dev, dev_msg: r.result.message_id, client_chat: chat });
  }
  return true;
}
