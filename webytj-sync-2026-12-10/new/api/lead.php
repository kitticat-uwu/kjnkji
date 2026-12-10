<?php
// WebyTj: приём заявки с сайта (конструктор и обслуживание): проверка, запись в базу, отправка в Telegram.
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('X-Robots-Tag: noindex');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
date_default_timezone_set('Asia/Dushanbe');

function out(int $code, array $body): void {
    http_response_code($code);
    echo json_encode($body, JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') out(405, ['ok' => false, 'error' => 'method']);
// заявку принимаем только со своего сайта (браузер всегда шлёт Origin при fetch)
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '' && parse_url($origin, PHP_URL_HOST) !== parse_url('//' . ($_SERVER['HTTP_HOST'] ?? ''), PHP_URL_HOST)) out(403, ['ok' => false, 'error' => 'origin']);
// только JSON: обычная HTML-форма с чужого сайта не сможет отправить заявку от имени посетителя
if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) out(415, ['ok' => false, 'error' => 'type']);
$raw = file_get_contents('php://input');
if ($raw === false || strlen($raw) > 20000) out(413, ['ok' => false, 'error' => 'too_big']);
$in = json_decode($raw, true);
if (!is_array($in)) out(400, ['ok' => false, 'error' => 'bad_json']);

// скрытое поле заполняют только боты: делаем вид, что всё хорошо
if (!empty($in['website'])) out(200, ['ok' => true]);

$str = fn(string $k, int $max) => mb_substr(trim((string)($in[$k] ?? '')), 0, $max);
$name = $str('name', 100);
$contact = $str('contact', 120);
$via = in_array($in['via'] ?? '', ['telegram', 'whatsapp', 'phone', 'email'], true) ? $in['via'] : '';
$type = preg_replace('/[^a-z]/', '', $str('type', 20));
$lang = in_array($in['lang'] ?? '', ['ru', 'tg', 'en'], true) ? $in['lang'] : 'ru';
$text = $str('text', 3500);
if (mb_strlen($name) < 2 || mb_strlen($contact) < 4 || $via === '' || $text === '') {
    out(422, ['ok' => false, 'error' => 'invalid']);
}

$cfg = require __DIR__ . '/../data/config.php';
require __DIR__ . '/../data/secure.php';
require __DIR__ . '/../data/bot.php';

try {
    // имя, контакт и текст заявки хранятся в базе зашифрованными, IP только отпечатком
    $key = wt_key($cfg);
    $ip = wt_ip($_SERVER['REMOTE_ADDR'] ?? '', $key);
    $db = bot_db($cfg);   // одно соединение на всё: создаёт таблицы при первом запуске

    // не больше 5 заявок с одного адреса за 10 минут
    $q = $db->prepare('SELECT COUNT(*) FROM leads WHERE ip = ? AND created > ?');
    $q->execute([$ip, date('Y-m-d H:i:s', time() - 600)]);
    if ((int)$q->fetchColumn() >= 5) out(429, ['ok' => false, 'error' => 'too_many']);

    // одноразовый код для ссылки t.me/<бот>?start=<код>: по нему бот найдёт заявку и пришлёт её клиенту
    $code = bin2hex(random_bytes(16));
    $db->prepare('INSERT INTO leads (created, ip, name, via, contact, type, lang, text, start_code) VALUES (?,?,?,?,?,?,?,?,?)')
       ->execute([date('Y-m-d H:i:s'), $ip, wt_enc($name, $key), $via, wt_enc($contact, $key), $type, $lang, wt_enc($text, $key), $code]);
    $id = (int)$db->lastInsertId();
} catch (Throwable $e) {
    error_log('lead db: ' . $e->getMessage());
    out(500, ['ok' => false, 'error' => 'db']);
}

// Telegram: заявка уходит всей команде с кнопками «Беру» / «Готово».
// Ошибка отправки не теряет заявку: она уже в базе и видна в /admin/
$sent = false;
try {
    $lead = bot_get_lead($db, $key, $id);
    if ($lead) $sent = bot_notify_lead($cfg, $db, $lead);
} catch (Throwable $e) {
    error_log('lead tg: ' . $e->getMessage());
}
if ($sent) $db->prepare('UPDATE leads SET tg_sent = 1 WHERE id = ?')->execute([$id]);

out(200, ['ok' => true, 'id' => $id, 'code' => $code]);
