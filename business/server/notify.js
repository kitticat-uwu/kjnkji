// Уведомления в Telegram о новых онлайн-заказах. Нужны токен бота (от @BotFather) и chat_id.
const fmt = (n) => new Intl.NumberFormat('ru-RU').format(Math.round(Number(n) || 0));

export async function sendTelegram(token, chatId, text) {
  if (!token || !chatId) throw new Error('Не заданы токен бота и chat_id');
  const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(data.description || `Telegram ответил ${res.status}`);
}

export function orderMessage(order, currency) {
  const lines = order.items.map((i) => `• ${i.name} × ${i.qty} = ${fmt(i.qty * i.price)} ${currency}`);
  return [
    `🛒 Новый онлайн-заказ ${order.code}`,
    `${order.name}, ${order.phone}`,
    order.delivery === 'delivery' ? `Доставка: ${order.address}` : 'Самовывоз',
    '', ...lines, '',
    order.delivery_price ? `Доставка: ${fmt(order.delivery_price)} ${currency}` : null,
    `Итого: ${fmt(order.total)} ${currency}`,
    order.comment ? `Комментарий: ${order.comment}` : null,
  ].filter((x) => x !== null).join('\n');
}
