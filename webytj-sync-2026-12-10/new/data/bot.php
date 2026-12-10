<?php
// WebyTj: общий код Telegram-бота. Используют api/lead.php (заявки с сайта), api/bot.php (сам бот) и admin/ (подключение).
// Лежит в data/, поэтому из браузера не открывается.
declare(strict_types=1);

// вызов Telegram Bot API; при ошибке возвращает null и пишет в лог PHP (WT_TG_API: адрес-заглушка для локальной проверки)
function tg(array $cfg, string $method, array $params = []): ?array {
    if (empty($cfg['telegram_token'])) return null;
    $ch = curl_init((getenv('WT_TG_API') ?: 'https://api.telegram.org') . '/bot' . $cfg['telegram_token'] . '/' . $method);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($params, JSON_UNESCAPED_UNICODE),
        CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 8,
    ]);
    $body = curl_exec($ch);
    $err = curl_error($ch);
    curl_close($ch);
    $res = json_decode((string)$body, true);
    if (empty($res['ok'])) { error_log("tg $method: " . ($body === false ? $err : $body)); return null; }
    return $res;
}

function bot_db(array $cfg): PDO {
    $db = new PDO('sqlite:' . $cfg['db']);
    $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $db->exec('CREATE TABLE IF NOT EXISTS leads (
        id INTEGER PRIMARY KEY AUTOINCREMENT, created TEXT, ip TEXT, name TEXT, via TEXT,
        contact TEXT, type TEXT, lang TEXT, text TEXT, tg_sent INTEGER DEFAULT 0, done INTEGER DEFAULT 0)');
    // кто из команды взял заявку (колонка добавлена позже, поэтому ALTER)
    $cols = array_column($db->query('PRAGMA table_info(leads)')->fetchAll(PDO::FETCH_ASSOC), 'name');
    if (!in_array('taken_by', $cols, true)) $db->exec('ALTER TABLE leads ADD COLUMN taken_by TEXT');
    // техзадание с сайта открывает бота: одноразовый код для t.me/<бот>?start=<код> и чат клиента в боте
    if (!in_array('start_code', $cols, true)) $db->exec('ALTER TABLE leads ADD COLUMN start_code TEXT');
    if (!in_array('client_chat', $cols, true)) $db->exec('ALTER TABLE leads ADD COLUMN client_chat INTEGER');
    // люди, которые писали боту: клиенты и команда (role = dev); имя и @ хранятся зашифрованными
    $db->exec('CREATE TABLE IF NOT EXISTS bot_users (chat_id INTEGER PRIMARY KEY, role TEXT, name TEXT, username TEXT, lang TEXT, created TEXT, last_lead INTEGER DEFAULT 0)');
    // какое сообщение у разработчика относится к какому клиенту (чтобы ответ «реплаем» ушёл клиенту)
    $db->exec('CREATE TABLE IF NOT EXISTS bot_links (dev_chat INTEGER, dev_msg INTEGER, client_chat INTEGER, PRIMARY KEY (dev_chat, dev_msg))');
    return $db;
}

// кому уходят заявки: chat_id из config.php + все, кто вошёл в команду через бота
function bot_team(array $cfg, PDO $db): array {
    $ids = array_map('intval', (array)($cfg['telegram_chats'] ?? []));
    foreach ($db->query("SELECT chat_id FROM bot_users WHERE role = 'dev'") as $r) $ids[] = (int)$r['chat_id'];
    return array_values(array_unique(array_filter($ids)));
}

// секрет вебхука: Telegram присылает его в заголовке, чужие запросы к api/bot.php отбрасываются
function bot_secret(string $key): string {
    return substr(hash_hmac('sha256', 'tg-webhook', $key), 0, 48);
}

function bot_h(string $s): string { return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }

// кнопки под заявкой у команды
function bot_lead_kb(int $id, string $via, string $contact, string $taken, bool $done): array {
    $row = [];
    if (!$done) $row[] = ['text' => $taken === '' ? '🙋 Беру' : '🔁 Передать', 'callback_data' => "take:$id"];
    $row[] = ['text' => $done ? '↩️ Вернуть в работу' : '✅ Готово', 'callback_data' => "done:$id"];
    $kb = [$row];
    $u = ltrim($contact, '@ ');
    if ($via === 'telegram' && preg_match('/^[A-Za-z0-9_]{4,32}$/', $u)) $kb[] = [['text' => '💬 Написать @' . $u, 'url' => "https://t.me/$u"]];
    return ['inline_keyboard' => $kb];
}

function bot_lead_text(array $l): string {
    $types = ['vizitka' => 'визитка', 'landing' => 'лендинг', 'cafe' => 'кафе / ресторан', 'shop' => 'магазин', 'event' => 'мероприятие',
              'portfolio' => 'портфолио', 'company' => 'сайт компании', 'other' => 'другое', 'service' => 'обслуживание', 'bot' => 'сообщение в боте'];
    $langs = ['ru' => '🇷🇺 RU', 'tg' => '🇹🇯 TJ', 'en' => '🇬🇧 EN'];
    $t = $l['done'] ? '✅ ' : ($l['taken_by'] ? '🙋 ' : '🆕 ');
    $t .= '<b>Заявка №' . (int)$l['id'] . '</b> · ' . bot_h($types[$l['type']] ?? ($l['type'] ?: 'сайт')) . "\n";
    $t .= '👤 ' . bot_h($l['name']) . "\n";
    $t .= '📞 ' . bot_h($l['via']) . ': <code>' . bot_h($l['contact']) . "</code>\n";
    $t .= '🗓 ' . bot_h($l['created']) . ' · ' . ($langs[$l['lang']] ?? bot_h((string)$l['lang'])) . "\n";
    if ($l['taken_by']) $t .= '🙋 Взял: ' . bot_h($l['taken_by']) . "\n";
    if ($l['done']) $t .= "✅ Обработано\n";
    $text = mb_strlen($l['text']) > 3000 ? mb_substr($l['text'], 0, 3000) . '…' : $l['text'];
    return $t . "\n" . bot_h($text);
}

// заявка (уже расшифрованная) уходит всей команде; true, если хоть кому-то дошла
function bot_notify_lead(array $cfg, PDO $db, array $lead, ?int $clientChat = null): bool {
    $sent = false;
    foreach (bot_team($cfg, $db) as $chat) {
        $r = tg($cfg, 'sendMessage', ['chat_id' => $chat, 'text' => bot_lead_text($lead), 'parse_mode' => 'HTML',
            'disable_web_page_preview' => true, 'reply_markup' => bot_lead_kb((int)$lead['id'], $lead['via'], $lead['contact'], (string)$lead['taken_by'], (bool)$lead['done'])]);
        if ($r) {
            $sent = true;
            if ($clientChat) $db->prepare('INSERT OR REPLACE INTO bot_links VALUES (?,?,?)')->execute([$chat, $r['result']['message_id'], $clientChat]);
        }
    }
    return $sent;
}

function bot_get_lead(PDO $db, string $key, int $id): ?array {
    $q = $db->prepare('SELECT * FROM leads WHERE id = ?');
    $q->execute([$id]);
    $l = $q->fetch(PDO::FETCH_ASSOC);
    if (!$l) return null;
    foreach (['name', 'contact', 'text'] as $k) $l[$k] = wt_dec($l[$k], $key);
    $l['taken_by'] = (string)($l['taken_by'] ?? '');
    return $l;
}
