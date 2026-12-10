# WebyTj: выкладка сайта на Cloudflare Pages, а заявок, бота и админки на Supabase.
# Запуск: двойной клик по deploy.cmd (или в PowerShell: .\deploy.ps1 -Domain weby.tj).
# Нужен Node.js LTS (https://nodejs.org). Входы в Supabase и Cloudflare открываются в браузере, пароли сюда не вводятся.
param([string]$Domain = "")
# Continue: предупреждения CLI в stderr не должны обрывать скрипт, ошибки ловим по коду выхода
$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$Ref   = "thyfvqlgkzimzcexpypv"          # проект Supabase
$Pages = "webytj"                        # проект Cloudflare Pages (адрес webytj.pages.dev)
$Root  = $PSScriptRoot
$Dist  = Join-Path $env:TEMP "webytj-dist"
Set-Location $Root

function Step($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
# npx прямо в эту консоль: вопросы CLI (вход, подтверждение) видны и на них можно ответить
function Run([string[]]$a) {
  $q = @("--yes") + $a | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }
  (Start-Process -FilePath "npx.cmd" -ArgumentList $q -NoNewWindow -Wait -PassThru).ExitCode
}
function Npx { if (Run $args) { throw "Не получилось: npx $($args -join ' ')" } }
function TryNpx { (Run $args) -eq 0 }
$env:SUPABASE_PROJECT_ID = $Ref

if (-not (Get-Command npx -ErrorAction SilentlyContinue)) { throw "Сначала установите Node.js LTS с https://nodejs.org и запустите снова." }

# ---------- 1. Supabase: вход, проект, таблицы ----------
Step "Supabase: вход (откроется браузер, если ещё не входили)"
if (-not (TryNpx supabase projects list)) { Npx supabase login }
Npx supabase link --project-ref $Ref

Step "Supabase: таблицы заявок и бота"
# новые версии CLI пишут --remote, старые --linked
if (-not (TryNpx supabase db push --linked)) { Npx supabase db push --remote }

Step "Supabase: публичный ключ для админки"
$keys = (& npx --yes supabase projects api-keys -o json) -join "`n" | ConvertFrom-Json
if ($LASTEXITCODE) { throw "Не удалось получить ключи проекта" }
$pub = ($keys | Where-Object { $_.type -eq "publishable" } | Select-Object -First 1).api_key
if (-not $pub) { $pub = ($keys | Where-Object { $_.name -eq "anon" } | Select-Object -First 1).api_key }
if (-not $pub) { throw "Не нашёл публичный ключ проекта (Settings → API Keys)." }

# ---------- 2. Сайт на Cloudflare Pages ----------
Step "Собираю сайт без серверных файлов"
if (Test-Path $Dist) { Remove-Item $Dist -Recurse -Force }
# api, data, admin (PHP) и supabase на хостинг сайта не попадают: там токен бота и ключи
robocopy $Root $Dist /E /NFL /NDL /NJH /NJS /NP /XD api data admin supabase bot .git node_modules .wrangler /XF README.md .htaccess deploy.ps1 deploy.cmd "preview-*.png" "*.php" | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Не удалось скопировать файлы сайта" }
Set-Content -Path (Join-Path $Dist "panel\env.js") -Encoding UTF8 -Value "window.WEBY_ENV = { url: `"https://$Ref.supabase.co`", key: `"$pub`" };"
# @username бота подставляется в сайт сам: ссылка в подвале и куда уходит техзадание
$cfgRaw = Get-Content (Join-Path $Root "data\config.php") -Raw -Encoding UTF8
if ($cfgRaw -match "'telegram_token'\s*=>\s*'([^']+)'") {
  try {
    $botName = (Invoke-RestMethod "https://api.telegram.org/bot$($Matches[1])/getMe").result.username
    $js = Join-Path $Dist "script.js"
    [IO.File]::WriteAllText($js, ([IO.File]::ReadAllText($js) -replace 'bot: "[^"]*"', "bot: `"$botName`""), (New-Object Text.UTF8Encoding $false))
    Write-Host "Бот на сайте: @$botName"
  } catch { Write-Host "Не узнал имя бота, на сайте останется то, что в script.js" -ForegroundColor Yellow }
}
foreach ($bad in "data", "api", "admin", "supabase", "bot") { if (Test-Path (Join-Path $Dist $bad)) { throw "В сборку попала папка $bad, остановился" } }

Step "Cloudflare: вход (откроется браузер, если ещё не входили)"
if (((& npx --yes wrangler whoami 2>&1) -join " ") -match "not authenticated") { Npx wrangler login }
$null = TryNpx wrangler pages project create $Pages --production-branch main   # уже есть: просто идём дальше
Step "Cloudflare: выкладываю сайт"
$out = (& npx --yes wrangler pages deploy $Dist --project-name $Pages --branch main --commit-dirty=true 2>&1) -join "`n"
Write-Host $out
if ($LASTEXITCODE) { throw "Cloudflare не принял сайт" }
$site = "https://$Pages.pages.dev"
if ($out -match "https://[a-z0-9]+\.([a-z0-9-]+\.pages\.dev)") { $site = "https://" + $Matches[1] }
$sites = @($site)
# свой домен идёт первым: его бот ставит в кнопки
if ($Domain) { $sites = @("https://" + ($Domain -replace "^https?://", "" -replace "/.*$", "")) + $sites }

# ---------- 3. Секреты функций ----------
Step "Supabase: секреты (токен бота и ключ шифрования не покидают этот компьютер и Supabase)"
$cfg = Get-Content (Join-Path $Root "data\config.php") -Raw -Encoding UTF8
$token = if ($cfg -match "'telegram_token'\s*=>\s*'([^']+)'") { $Matches[1] } else { throw "Нет telegram_token в data\config.php" }
$team  = if ($cfg -match "'bot_team'\s*=>\s*\[([^\]]*)\]") { ([regex]::Matches($Matches[1], "'([^']+)'") | ForEach-Object { $_.Groups[1].Value }) -join "," } else { "" }
$code  = if ($cfg -match "'bot_team_code'\s*=>\s*'([^']*)'") { $Matches[1] } else { "" }
# ключ шифрования заявок: тот же, что у PHP-версии (data\secret.key), иначе новый. Потеряете его — заявки не расшифровать
$keyFile = Join-Path $Root "data\secret.key"
if (-not (Test-Path $keyFile)) {
  $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  Set-Content -Path $keyFile -Value ([Convert]::ToBase64String($b)) -NoNewline -Encoding ASCII
  Write-Host "Создан ключ шифрования data\secret.key. Сохраните копию в надёжном месте." -ForegroundColor Yellow
}
$leadsKey = (Get-Content $keyFile -Raw).Trim()
$admins = Read-Host "Почта (или несколько через запятую), с которой будете входить в админку"
$envFile = Join-Path $env:TEMP "webytj-secrets.env"
@(
  "TELEGRAM_TOKEN=$token", "LEADS_KEY=$leadsKey", "ADMIN_EMAILS=$admins",
  "BOT_TEAM=$team", "BOT_TEAM_CODE=$code", "SITE_URL=$($sites -join ',')"
) | Set-Content -Path $envFile -Encoding ASCII
try { Npx supabase secrets set --env-file $envFile } finally { Remove-Item $envFile -Force }

# ---------- 4. Функции ----------
Step "Supabase: функции lead, bot, admin"
Npx supabase functions deploy --use-api --no-verify-jwt

# ---------- 5. Telegram: вебхук на функцию bot ----------
Step "Telegram: подключаю бота"
$h = New-Object Security.Cryptography.HMACSHA256 (,[Convert]::FromBase64String($leadsKey))
$secret = (($h.ComputeHash([Text.Encoding]::UTF8.GetBytes("tg-webhook")) | ForEach-Object { $_.ToString("x2") }) -join "").Substring(0, 48)
$body = @{ url = "https://$Ref.supabase.co/functions/v1/bot"; secret_token = $secret; allowed_updates = @("message", "callback_query"); drop_pending_updates = $true } | ConvertTo-Json
$r = Invoke-RestMethod -Method Post -Uri "https://api.telegram.org/bot$token/setWebhook" -ContentType "application/json; charset=utf-8" -Body ([Text.Encoding]::UTF8.GetBytes($body))
$me = Invoke-RestMethod "https://api.telegram.org/bot$token/getMe"
if (-not $r.ok) { throw "Telegram не принял вебхук: $($r.description)" }

Step "Готово"
Write-Host "Сайт:     $site" -ForegroundColor Green
if ($Domain) { Write-Host "Домен:    подключите $Domain в Cloudflare → Workers & Pages → $Pages → Custom domains" }
Write-Host "Админка:  $site/panel/  (пользователя создайте в Supabase → Authentication → Users → Add user)"
Write-Host "Бот:      https://t.me/$($me.result.username)  — команда пишет ему /start, затем в админке «Обновить настройки бота»"
