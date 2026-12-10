# WebyTj: профиль Telegram-бота (описание, короткое описание, команды) на русском, таджикском и английском.
# Запуск: двойной клик по bot\setup.cmd. Токен берётся из data\config.php, никуда кроме Telegram не уходит.
# Повторять только когда меняете тексты ниже. Сам бот (ответы, заявки) выкладывается через deploy.cmd.
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$cfg = Get-Content (Join-Path $PSScriptRoot "..\data\config.php") -Raw -Encoding UTF8
if ($cfg -notmatch "'telegram_token'\s*=>\s*'([^']+)'") { throw "Нет telegram_token в data\config.php" }
$api = "https://api.telegram.org/bot$($Matches[1])"
function Tg($method, $params) {
  $body = [Text.Encoding]::UTF8.GetBytes(($params | ConvertTo-Json -Depth 5 -Compress))
  $r = Invoke-RestMethod -Method Post -Uri "$api/$method" -ContentType "application/json; charset=utf-8" -Body $body
  if (-not $r.ok) { throw "$method : $($r.description)" }
}

# "" = язык по умолчанию (русский), остальные Telegram показывает по языку приложения клиента
$texts = [ordered]@{
  "" = @{
    desc  = "WebyTj — студия сайтов в Душанбе. Визитки, лендинги, сайты для кафе и ресторанов, интернет-магазины.`n`nЗдесь можно посмотреть шаблоны, узнать цены и отправить техзадание. Отвечает живой человек."
    short = "Студия сайтов WebyTj, Душанбе. Шаблоны, цены, техзадание."
    cmds  = @(@{ command = "start"; description = "Главное меню" }, @{ command = "lang"; description = "Сменить язык" })
  }
  "tg" = @{
    desc  = "WebyTj — студияи сохтани сайтҳо дар Душанбе. Визиткаҳо, лендингҳо, сайт барои қаҳвахона ва тарабхона, мағозаҳои интернетӣ.`n`nДар ин ҷо шаблонҳоро бинед, нархҳоро фаҳмед ва супориши техникӣ фиристед. Ба шумо одами зинда ҷавоб медиҳад."
    short = "Студияи сайтҳои WebyTj, Душанбе. Шаблонҳо, нархҳо, супориш."
    cmds  = @(@{ command = "start"; description = "Менюи асосӣ" }, @{ command = "lang"; description = "Иваз кардани забон" })
  }
  "en" = @{
    desc  = "WebyTj is a web studio in Dushanbe. Business card sites, landing pages, café and restaurant sites, online shops.`n`nBrowse templates, check prices and send us a brief here. A real person replies."
    short = "WebyTj web studio, Dushanbe. Templates, prices, briefs."
    cmds  = @(@{ command = "start"; description = "Main menu" }, @{ command = "lang"; description = "Change language" })
  }
}
foreach ($lang in $texts.Keys) {
  $t = $texts[$lang]; $lc = if ($lang) { @{ language_code = $lang } } else { @{} }
  Tg "setMyDescription"      ($lc + @{ description = $t.desc })
  Tg "setMyShortDescription" ($lc + @{ short_description = $t.short })
  Tg "setMyCommands"         ($lc + @{ commands = $t.cmds })
  Write-Host "Готово: $(if ($lang) { $lang } else { 'ru (по умолчанию)' })" -ForegroundColor Green
}
$me = Invoke-RestMethod "$api/getMe"
Write-Host "`nБот: https://t.me/$($me.result.username)  Впишите это имя в script.js → CONFIG.contacts.bot (deploy.cmd делает это сам)."
