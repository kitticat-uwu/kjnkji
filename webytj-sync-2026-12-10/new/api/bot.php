<?php
// WebyTj: Telegram-бот (вебхук). Подключается одной кнопкой в /admin/ → «Telegram-бот».
// Клиентам: меню (шаблоны, конструктор, цены, обслуживание), язык RU/TJ/EN, любое сообщение уходит команде.
// Команде: заявки с сайта и из бота с кнопками «Беру» / «Готово», ответ клиенту реплаем, /leads, /stats.
declare(strict_types=1);
header('Content-Type: application/json');
header('X-Robots-Tag: noindex');
date_default_timezone_set('Asia/Dushanbe');

$cfg = require __DIR__ . '/../data/config.php';
require __DIR__ . '/../data/secure.php';
require __DIR__ . '/../data/bot.php';

$key = wt_key($cfg);
// запрос принимаем только от Telegram: он присылает секрет, заданный при подключении вебхука
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !hash_equals(bot_secret($key), (string)($_SERVER['HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN'] ?? ''))) {
    http_response_code(403); exit('{}');
}
$u = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($u)) exit('{}');

$db = bot_db($cfg);
$db->exec('CREATE TABLE IF NOT EXISTS bot_flood (chat_id INTEGER PRIMARY KEY, hour INTEGER, n INTEGER)');
$site = 'https://' . preg_replace('/[^A-Za-z0-9.\-:]/', '', (string)($_SERVER['HTTP_HOST'] ?? ''));
if (!empty($cfg['site_url'])) $site = rtrim((string)$cfg['site_url'], '/');

/* ---------- тексты для клиентов ---------- */
$T = [
'ru' => [
  'brief' => "Ваше техзадание №%d у нас ✅\n\nМы изучим его и ответим прямо здесь, обычно в течение дня. Хотите что-то добавить (фото, логотип, пожелания)? Просто напишите в этот чат.\n\n— — —\n%s",
  'hello' => "Здравствуйте, %s! Это WebyTj, студия сайтов в Душанбе.\n\nДелаем сайты для бизнеса: визитки, лендинги, сайты для кафе и ресторанов, интернет-магазины. С доменом, заявками в Telegram и 3 месяцами поддержки.\n\nВыберите, что вас интересует, или просто напишите сообщение: ответит живой человек.",
  'b_tpl' => '🗂 Шаблоны', 'b_build' => '🧩 Собрать сайт', 'b_price' => '💰 Цены', 'b_serv' => '🛠 Обслуживание', 'b_write' => '✍️ Написать нам', 'b_lang' => '🌐 Язык',
  'tpl' => "Готовые шаблоны с живыми демо: кафе, магазин, салон, визитка специалиста и другие. Любой перекрасим и наполним под ваш бизнес.", 'tpl_btn' => 'Смотреть шаблоны',
  'build' => "В конструкторе за 2–3 минуты соберёте техзадание: тип сайта, стиль, функции. Сразу увидите ориентир цены и срок, а заявка придёт нам.", 'build_btn' => 'Открыть конструктор',
  'price' => "Ориентировочные цены (итог зависит от объёма):\n\n• Визитка — от 2 000 с.\n• Лендинг — от 3 000 с.\n• Мероприятие — от 4 000 с.\n• Кафе / ресторан — от 5 000 с.\n• Сайт компании — от 5 000 с.\n• Магазин — от 8 000 с.\n\nВ цену входят дизайн под ваш бренд, сервер и база заявок, 3 месяца поддержки. Точную сумму назовём после короткого разговора.",
  'serv' => "Берём сайт на обслуживание: хостинг и домен, резервные копии, защита, правки. Тарифы от 300 с. в месяц, разовая работа от 200 с.", 'serv_btn' => 'Подробнее',
  'write' => "Напишите одним сообщением, чем занимается ваш бизнес и какой сайт нужен. Можно приложить фото или голосовое. Мы ответим прямо здесь.",
  'got' => "Спасибо! Передали команде, ответим здесь в ближайшее время (обычно в течение дня).",
  'flood' => "Сообщений слишком много. Мы уже получили ваше обращение и скоро ответим.",
  'lang' => "Выберите язык · Забонро интихоб кунед · Choose a language",
],
'tg' => [
  'brief' => "Супориши техникии шумо №%d ба мо расид ✅\n\nМо онро меомӯзем ва ҳамин ҷо ҷавоб медиҳем, одатан дар давоми рӯз. Агар чизе илова кардан хоҳед (акс, логотип, хоҳишҳо), ба ҳамин чат нависед.\n\n— — —\n%s",
  'hello' => "Ассалому алейкум, %s! Ин WebyTj, студияи сохтани сайтҳо дар Душанбе.\n\nМо барои тиҷорат сайт месозем: визиткаҳо, лендингҳо, сайт барои қаҳвахона ва тарабхона, мағозаҳои интернетӣ. Бо домен, дархостҳо дар Telegram ва 3 моҳ дастгирӣ.\n\nЧизи лозимаро интихоб кунед ё ба мо паём нависед: ба шумо одами зинда ҷавоб медиҳад.",
  'b_tpl' => '🗂 Шаблонҳо', 'b_build' => '🧩 Сайт созед', 'b_price' => '💰 Нархҳо', 'b_serv' => '🛠 Хизматрасонӣ', 'b_write' => '✍️ Ба мо нависед', 'b_lang' => '🌐 Забон',
  'tpl' => "Шаблонҳои тайёр бо намоиши зинда: қаҳвахона, мағоза, салон, визиткаи мутахассис ва ғайра. Ҳар якеро барои тиҷорати шумо ранг ва пур мекунем.", 'tpl_btn' => 'Дидани шаблонҳо',
  'build' => "Дар конструктор дар 2–3 дақиқа супориши техникиро ҷамъ мекунед: навъи сайт, услуб, функсияҳо. Нарх ва мӯҳлати тахминиро дарҳол мебинед, дархост ба мо меояд.", 'build_btn' => 'Кушодани конструктор',
  'price' => "Нархҳои тахминӣ (маблағи ниҳоӣ аз ҳаҷми кор вобаста аст):\n\n• Визитка — аз 2 000 с.\n• Лендинг — аз 3 000 с.\n• Чорабинӣ — аз 4 000 с.\n• Қаҳвахона / тарабхона — аз 5 000 с.\n• Сайти ширкат — аз 5 000 с.\n• Мағоза — аз 8 000 с.\n\nДар нарх дизайн барои бренди шумо, сервер ва базаи дархостҳо, 3 моҳ дастгирӣ дохил аст. Маблағи дақиқро пас аз сӯҳбати кӯтоҳ мегӯем.",
  'serv' => "Сайтро ба хизматрасонӣ мегирем: хостинг ва домен, нусхаҳои эҳтиётӣ, ҳифз, ислоҳҳо. Тарифҳо аз 300 с. дар як моҳ, кори яккарата аз 200 с.", 'serv_btn' => 'Муфассал',
  'write' => "Дар як паём нависед, ки тиҷорати шумо бо чӣ машғул аст ва чӣ гуна сайт лозим. Метавонед акс ё паёми овозӣ замима кунед. Мо ҳамин ҷо ҷавоб медиҳем.",
  'got' => "Ташаккур! Ба даста расонидем, ба зудӣ ҳамин ҷо ҷавоб медиҳем (одатан дар давоми рӯз).",
  'flood' => "Паёмҳо хеле зиёданд. Мо муроҷиати шуморо гирифтем ва ба зудӣ ҷавоб медиҳем.",
  'lang' => "Выберите язык · Забонро интихоб кунед · Choose a language",
],
'en' => [
  'brief' => "We have your brief №%d ✅\n\nWe will review it and reply right here, usually within a day. Want to add something (photos, logo, wishes)? Just write in this chat.\n\n— — —\n%s",
  'hello' => "Hello, %s! This is WebyTj, a web studio in Dushanbe.\n\nWe build websites for business: business cards, landing pages, sites for cafés and restaurants, online shops. Domain, Telegram leads and 3 months of support included.\n\nPick what you need below or just send us a message: a real person will reply.",
  'b_tpl' => '🗂 Templates', 'b_build' => '🧩 Build a site', 'b_price' => '💰 Prices', 'b_serv' => '🛠 Maintenance', 'b_write' => '✍️ Message us', 'b_lang' => '🌐 Language',
  'tpl' => "Ready-made templates with live demos: café, shop, salon, specialist card and more. We restyle and fill any of them for your business.", 'tpl_btn' => 'View templates',
  'build' => "In the builder you put together a brief in 2–3 minutes: site type, style, features. You see an estimated price and timeline right away, and the request comes to us.", 'build_btn' => 'Open the builder',
  'price' => "Approximate prices (the final cost depends on scope):\n\n• Business card site — from 2,000 TJS\n• Landing page — from 3,000 TJS\n• Event — from 4,000 TJS\n• Café / restaurant — from 5,000 TJS\n• Company site — from 5,000 TJS\n• Online shop — from 8,000 TJS\n\nIncludes design for your brand, server and leads database, 3 months of support. We give the exact price after a short call.",
  'serv' => "We look after your site: hosting and domain, backups, security, edits. Plans from 300 TJS a month, one-off jobs from 200 TJS.", 'serv_btn' => 'Learn more',
  'write' => "Tell us in one message what your business does and what site you need. Photos and voice notes are welcome. We will reply right here.",
  'got' => "Thank you! We passed it to the team and will reply here soon (usually within a day).",
  'flood' => "Too many messages. We already have your request and will reply soon.",
  'lang' => "Выберите язык · Забонро интихоб кунед · Choose a language",
],
];
$menu = fn(string $l) => ['keyboard' => [
    [['text' => $T[$l]['b_tpl']], ['text' => $T[$l]['b_build']]],
    [['text' => $T[$l]['b_price']], ['text' => $T[$l]['b_serv']]],
    [['text' => $T[$l]['b_write']], ['text' => $T[$l]['b_lang']]],
], 'resize_keyboard' => true, 'is_persistent' => true];
$langKb = ['inline_keyboard' => [[['text' => '🇷🇺 Русский', 'callback_data' => 'lang:ru'], ['text' => '🇹🇯 Тоҷикӣ', 'callback_data' => 'lang:tg'], ['text' => '🇬🇧 English', 'callback_data' => 'lang:en']]]];
$url = fn(string $text, string $href) => ['inline_keyboard' => [[['text' => $text, 'url' => $href]]]];

$DEV_HELP = "Вы в команде WebyTj ✅\n\nСюда приходят заявки с сайта и сообщения клиентов из бота.\n• Под заявкой кнопки «🙋 Беру» и «✅ Готово».\n• Чтобы ответить клиенту из бота, сделайте <b>reply</b> на его сообщение: ответ уйдёт ему от имени бота (текст, фото, голосовое, файл).\n\n/leads открытые заявки\n/stats статистика\n/help эта подсказка";

/* ---------- кто пишет ---------- */
function bot_user(PDO $db, int $chat): ?array {
    $q = $db->prepare('SELECT * FROM bot_users WHERE chat_id = ?'); $q->execute([$chat]);
    return $q->fetch(PDO::FETCH_ASSOC) ?: null;
}
function guess_lang(?string $code): string {
    $c = substr((string)$code, 0, 2);
    if ($c === 'tg') return 'tg';
    return in_array($c, ['ru', 'uk', 'be', 'kk', 'uz', 'ky', 'az', ''], true) ? 'ru' : 'en';
}
function who(array $from): string {
    $n = trim(($from['first_name'] ?? '') . ' ' . ($from['last_name'] ?? ''));
    return isset($from['username']) ? ($n !== '' ? "$n (@{$from['username']})" : '@' . $from['username']) : ($n !== '' ? $n : 'без имени');
}
// участник команды: уже вошёл, или его @ указан в config.php (bot_team), или его chat_id в telegram_chats
function is_dev(array $cfg, PDO $db, int $chat, array $from): bool {
    $usr = bot_user($db, $chat);
    if ($usr && $usr['role'] === 'dev') return true;
    if (in_array($chat, array_map('intval', (array)($cfg['telegram_chats'] ?? [])), true)) return true;
    $team = array_map(fn($x) => strtolower(ltrim((string)$x, '@')), (array)($cfg['bot_team'] ?? []));
    return isset($from['username']) && in_array(strtolower($from['username']), $team, true);
}
function make_dev(array $cfg, PDO $db, string $key, int $chat, array $from): void {
    $db->prepare("INSERT INTO bot_users (chat_id, role, name, username, lang, created) VALUES (?, 'dev', ?, ?, 'ru', ?)
        ON CONFLICT(chat_id) DO UPDATE SET role = 'dev'")->execute([$chat, wt_enc(who($from), $key), wt_enc((string)($from['username'] ?? ''), $key), date('Y-m-d H:i:s')]);
    tg($cfg, 'setMyCommands', ['scope' => ['type' => 'chat', 'chat_id' => $chat], 'commands' => [
        ['command' => 'leads', 'description' => 'Открытые заявки'],
        ['command' => 'stats', 'description' => 'Статистика заявок'],
        ['command' => 'help', 'description' => 'Как отвечать клиентам'],
    ]]);
}

/* ---------- кнопки под заявками (только команда) ---------- */
if (isset($u['callback_query'])) {
    $cq = $u['callback_query'];
    $chat = (int)($cq['message']['chat']['id'] ?? 0);
    $data = (string)($cq['data'] ?? '');
    $toast = '';
    if (preg_match('/^lang:(ru|tg|en)$/', $data, $m)) {
        $db->prepare('UPDATE bot_users SET lang = ? WHERE chat_id = ?')->execute([$m[1], $chat]);
        tg($cfg, 'deleteMessage', ['chat_id' => $chat, 'message_id' => $cq['message']['message_id']]);
        $name = $cq['from']['first_name'] ?? '';
        tg($cfg, 'sendMessage', ['chat_id' => $chat, 'text' => sprintf($T[$m[1]]['hello'], $name), 'reply_markup' => $menu($m[1])]);
    } elseif (preg_match('/^(take|done):(\d+)$/', $data, $m) && is_dev($cfg, $db, $chat, $cq['from'])) {
        $l = bot_get_lead($db, $key, (int)$m[2]);
        if ($l) {
            $me = isset($cq['from']['username']) ? '@' . $cq['from']['username'] : ($cq['from']['first_name'] ?? 'команда');
            if ($m[1] === 'take') {
                $l['taken_by'] = $l['taken_by'] === $me ? '' : $me;
                $db->prepare('UPDATE leads SET taken_by = ? WHERE id = ?')->execute([$l['taken_by'], $l['id']]);
                $toast = $l['taken_by'] ? 'Заявка ваша' : 'Снято с вас';
            } else {
                $l['done'] = $l['done'] ? 0 : 1;
                $db->prepare('UPDATE leads SET done = ? WHERE id = ?')->execute([$l['done'], $l['id']]);
                $toast = $l['done'] ? 'Отмечено: обработано' : 'Вернули в работу';
            }
            tg($cfg, 'editMessageText', ['chat_id' => $chat, 'message_id' => $cq['message']['message_id'], 'text' => bot_lead_text($l), 'parse_mode' => 'HTML',
                'disable_web_page_preview' => true, 'reply_markup' => bot_lead_kb((int)$l['id'], $l['via'], $l['contact'], $l['taken_by'], (bool)$l['done'])]);
        }
    }
    tg($cfg, 'answerCallbackQuery', ['callback_query_id' => $cq['id'], 'text' => $toast]);
    exit('{}');
}

$msg = $u['message'] ?? null;
if (!$msg || empty($msg['from']) || !empty($msg['from']['is_bot'])) exit('{}');
$chat = (int)$msg['chat']['id'];
$from = $msg['from'];
$text = trim((string)($msg['text'] ?? ''));
$cmd = strtolower((string)preg_replace('/@\w+$/', '', strtok($text, ' ') ?: ''));
$private = ($msg['chat']['type'] ?? '') === 'private';

// техзадание с сайта: t.me/<бот>?start=<код> присылает клиенту его заявку и связывает чат с ней (до проверки команды, чтобы и мы могли проверить)
$arg = $cmd === '/start' ? (preg_split('/\s+/', $text)[1] ?? '') : '';
if ($private && preg_match('/^[a-f0-9]{32}$/', $arg)) {
    $q = $db->prepare('SELECT id FROM leads WHERE start_code = ?'); $q->execute([$arg]);
    $lid = (int)$q->fetchColumn();
    $l = $lid ? bot_get_lead($db, $key, $lid) : null;
    if ($l) {   // код уже использован: дальше обычное приветствие
        $db->prepare('UPDATE leads SET start_code = NULL, client_chat = ? WHERE id = ?')->execute([$chat, $lid]);
        $L = isset($T[$l['lang']]) ? $l['lang'] : 'ru';
        $usr = bot_user($db, $chat);
        if (!$usr) $db->prepare("INSERT INTO bot_users (chat_id, role, name, username, lang, created, last_lead) VALUES (?, 'client', ?, ?, ?, ?, ?)")
            ->execute([$chat, wt_enc(who($from), $key), wt_enc((string)($from['username'] ?? ''), $key), $L, date('Y-m-d H:i:s'), $lid]);
        elseif ($usr['role'] === 'client') $db->prepare('UPDATE bot_users SET lang = ?, last_lead = ? WHERE chat_id = ?')->execute([$L, $lid, $chat]);
        $brief = mb_strlen($l['text']) > 3500 ? mb_substr($l['text'], 0, 3500) . '…' : $l['text'];
        tg($cfg, 'sendMessage', ['chat_id' => $chat, 'text' => sprintf($T[$L]['brief'], $lid, $brief), 'disable_web_page_preview' => true, 'reply_markup' => $menu($L)]);
        $note = '📲 <b>' . bot_h(who($from)) . "</b> открыл бота по заявке №$lid\nОтветьте <b>реплаем</b> на это сообщение: ответ уйдёт клиенту в бот.";
        foreach (bot_team($cfg, $db) as $dev) {
            $r = tg($cfg, 'sendMessage', ['chat_id' => $dev, 'text' => $note, 'parse_mode' => 'HTML']);
            if ($r) $db->prepare('INSERT OR REPLACE INTO bot_links VALUES (?,?,?)')->execute([$dev, $r['result']['message_id'], $chat]);
        }
        exit('{}');
    }
}

/* ---------- команда ---------- */
// вход по коду из config.php (bot_team_code): /team КОД, работает и в группе
if ($cmd === '/team' && !empty($cfg['bot_team_code']) && hash_equals((string)$cfg['bot_team_code'], trim(substr($text, 5)))) {
    make_dev($cfg, $db, $key, $chat, $private ? $from : ['first_name' => (string)($msg['chat']['title'] ?? 'группа')]);
    tg($cfg, 'sendMessage', ['chat_id' => $chat, 'text' => $DEV_HELP, 'parse_mode' => 'HTML']);
    exit('{}');
}
if (is_dev($cfg, $db, $chat, $from)) {
    if ((bot_user($db, $chat)['role'] ?? '') !== 'dev') make_dev($cfg, $db, $key, $chat, $from);
    $reply = $msg['reply_to_message']['message_id'] ?? null;
    if ($reply) {
        $q = $db->prepare('SELECT client_chat FROM bot_links WHERE dev_chat = ? AND dev_msg = ?');
        $q->execute([$chat, $reply]);
        $client = $q->fetchColumn();
        if ($client) {
            $ok = tg($cfg, 'copyMessage', ['chat_id' => (int)$client, 'from_chat_id' => $chat, 'message_id' => $msg['message_id']]);
            if ($ok) tg($cfg, 'setMessageReaction', ['chat_id' => $chat, 'message_id' => $msg['message_id'], 'reaction' => [['type' => 'emoji', 'emoji' => '👍']]]);
            else tg($cfg, 'sendMessage', ['chat_id' => $chat, 'reply_to_message_id' => $msg['message_id'], 'text' => '⚠️ Не доставлено: возможно, клиент остановил бота.']);
            exit('{}');
        }
    }
    if ($cmd === '/leads') {
        $rows = $db->query('SELECT id FROM leads WHERE done = 0 ORDER BY id DESC LIMIT 5')->fetchAll(PDO::FETCH_COLUMN);
        if (!$rows) tg($cfg, 'sendMessage', ['chat_id' => $chat, 'text' => '🎉 Открытых заявок нет.']);
        foreach (array_reverse($rows) as $id) {
            $l = bot_get_lead($db, $key, (int)$id);
            tg($cfg, 'sendMessage', ['chat_id' => $chat, 'text' => bot_lead_text($l), 'parse_mode' => 'HTML', 'disable_web_page_preview' => true,
                'reply_markup' => bot_lead_kb((int)$l['id'], $l['via'], $l['contact'], $l['taken_by'], (bool)$l['done'])]);
        }
    } elseif ($cmd === '/stats') {
        $n = fn(string $sql) => (int)$db->query($sql)->fetchColumn();
        $d = fn(int $days) => date('Y-m-d H:i:s', time() - $days * 86400);
        $s = "📊 <b>Заявки</b>\n"
           . 'Сегодня: ' . $n("SELECT COUNT(*) FROM leads WHERE created >= '" . date('Y-m-d') . "'") . "\n"
           . '7 дней: ' . $n("SELECT COUNT(*) FROM leads WHERE created >= '" . $d(7) . "'") . "\n"
           . '30 дней: ' . $n("SELECT COUNT(*) FROM leads WHERE created >= '" . $d(30) . "'") . "\n"
           . 'Открытых: ' . $n('SELECT COUNT(*) FROM leads WHERE done = 0') . ' (никто не взял: ' . $n("SELECT COUNT(*) FROM leads WHERE done = 0 AND (taken_by IS NULL OR taken_by = '')") . ")\n\n"
           . '👥 Клиентов в боте: ' . $n("SELECT COUNT(*) FROM bot_users WHERE role = 'client'");
        tg($cfg, 'sendMessage', ['chat_id' => $chat, 'text' => $s, 'parse_mode' => 'HTML']);
    } else {
        tg($cfg, 'sendMessage', ['chat_id' => $chat, 'text' => $DEV_HELP, 'parse_mode' => 'HTML']);
    }
    exit('{}');
}
if (!$private) exit('{}');   // в чужих группах бот молчит

/* ---------- клиент ---------- */
$usr = bot_user($db, $chat);
if (!$usr) {
    $db->prepare("INSERT INTO bot_users (chat_id, role, name, username, lang, created) VALUES (?, 'client', ?, ?, ?, ?)")
       ->execute([$chat, wt_enc(who($from), $key), wt_enc((string)($from['username'] ?? ''), $key), guess_lang($from['language_code'] ?? ''), date('Y-m-d H:i:s')]);
    $usr = bot_user($db, $chat);
}
$L = $usr['lang'] ?: 'ru';
$t = $T[$L];
$send = fn(string $s, ?array $kb = null) => tg($cfg, 'sendMessage', ['chat_id' => $chat, 'text' => $s, 'disable_web_page_preview' => true] + ($kb ? ['reply_markup' => $kb] : []));
// кнопка меню на любом из трёх языков
$is = function (string $k) use ($T, $text): bool { foreach ($T as $x) if ($text === $x[$k]) return true; return false; };

if ($cmd === '/start' || $cmd === '/menu') { $send(sprintf($t['hello'], $from['first_name'] ?? ''), $menu($L)); exit('{}'); }
if ($cmd === '/lang' || $is('b_lang')) { $send($t['lang'], $langKb); exit('{}'); }
if ($is('b_tpl'))   { $send($t['tpl'], $url($t['tpl_btn'], "$site/#catalog")); exit('{}'); }
if ($is('b_build')) { $send($t['build'], $url($t['build_btn'], "$site/constructor.html")); exit('{}'); }
if ($is('b_price')) { $send($t['price'], $url($t['build_btn'], "$site/constructor.html")); exit('{}'); }
if ($is('b_serv'))  { $send($t['serv'], $url($t['serv_btn'], "$site/service.html")); exit('{}'); }
if ($is('b_write')) { $send($t['write']); exit('{}'); }
if ($cmd !== '' && $cmd[0] === '/') { $send($t['write'], $menu($L)); exit('{}'); }

// не больше 20 сообщений в час от одного клиента, чтобы спам не завалил команду
$hour = intdiv(time(), 3600);
$db->prepare('INSERT INTO bot_flood VALUES (?, ?, 1) ON CONFLICT(chat_id) DO UPDATE SET n = CASE WHEN hour = excluded.hour THEN n + 1 ELSE 1 END, hour = excluded.hour')->execute([$chat, $hour]);
$q = $db->prepare('SELECT n FROM bot_flood WHERE chat_id = ?'); $q->execute([$chat]);
$cnt = (int)$q->fetchColumn();
if ($cnt > 20) { if ($cnt === 21) $send($t['flood']); exit('{}'); }

$body = $text !== '' ? $text : trim((string)($msg['caption'] ?? ''));
$kind = isset($msg['photo']) ? '[фото]' : (isset($msg['voice']) ? '[голосовое]' : (isset($msg['document']) ? '[файл]' : (isset($msg['video']) ? '[видео]' : '')));
$body = trim("$kind $body") ?: '[сообщение]';
$team = bot_team($cfg, $db);
$link = fn(?array $r, int $dev) => $r && $db->prepare('INSERT OR REPLACE INTO bot_links VALUES (?,?,?)')->execute([$dev, $r['result']['message_id'], $chat]);
$media = $text === '';

$q = $db->prepare('SELECT id, created FROM leads WHERE id = ?'); $q->execute([(int)$usr['last_lead']]);
$last = $q->fetch(PDO::FETCH_ASSOC);
if (!$last || strtotime($last['created']) < time() - 12 * 3600) {
    // первое обращение за 12 часов становится заявкой: видна в /admin/ и в /leads
    $contact = isset($from['username']) ? '@' . $from['username'] : 'tg id ' . $chat;
    $db->prepare('INSERT INTO leads (created, ip, name, via, contact, type, lang, text) VALUES (?,?,?,?,?,?,?,?)')
       ->execute([date('Y-m-d H:i:s'), 'bot', wt_enc(who($from), $key), 'telegram', wt_enc($contact, $key), 'bot', $L, wt_enc($body, $key)]);
    $id = (int)$db->lastInsertId();
    $db->prepare('UPDATE bot_users SET last_lead = ? WHERE chat_id = ?')->execute([$id, $chat]);
    $sent = bot_notify_lead($cfg, $db, bot_get_lead($db, $key, $id), $chat);
    if ($sent) $db->prepare('UPDATE leads SET tg_sent = 1 WHERE id = ?')->execute([$id]);
    if ($media) foreach ($team as $dev) $link(tg($cfg, 'copyMessage', ['chat_id' => $dev, 'from_chat_id' => $chat, 'message_id' => $msg['message_id']]), $dev);
    $send($t['got']);
} else {
    // продолжение разговора: просто передаём команде с подписью, к какой заявке
    $head = '💬 <b>' . bot_h(who($from)) . '</b> · заявка №' . (int)$last['id'];
    foreach ($team as $dev) {
        $r = $media
            ? tg($cfg, 'copyMessage', ['chat_id' => $dev, 'from_chat_id' => $chat, 'message_id' => $msg['message_id'], 'parse_mode' => 'HTML', 'caption' => $head . (isset($msg['caption']) ? "\n\n" . bot_h($msg['caption']) : '')])
            : tg($cfg, 'sendMessage', ['chat_id' => $dev, 'text' => "$head\n\n" . bot_h($text), 'parse_mode' => 'HTML', 'disable_web_page_preview' => true]);
        $link($r, $dev);
    }
}
exit('{}');
