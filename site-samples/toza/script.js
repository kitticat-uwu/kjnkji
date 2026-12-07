/* «Тоза» — лендинг услуги. Без библиотек.
   Цены, виды ворса и опции — в начале файла. */

const CUR = "с.";
const FREE_FROM = 200;   // вывоз бесплатно от этой суммы
const SHIP = 30;         // иначе стоимость вывоза и доставки
const KINDS = [          // цена за м², палитра рисунка ковра
  { id: "synth", name: "Синтетика",     price: 15, pal: ["#C4283A", "#19172E", "#F2B233", "#26318A", "#F5EFE4", "#12806E"] },
  { id: "wool",  name: "Шерсть",        price: 20, pal: ["#26318A", "#19172E", "#C4283A", "#F2B233", "#F5EFE4", "#3BB6E8"] },
  { id: "hand",  name: "Ручная работа", price: 28, pal: ["#7A1F2B", "#2A1A14", "#E39B2D", "#12806E", "#F1E3C8", "#C4283A"] },
  { id: "silk",  name: "Шёлк",          price: 40, pal: ["#12806E", "#13263A", "#F5EFE4", "#C4283A", "#F2B233", "#3BB6E8"] },
];
const OPTIONS = [        // per: m2 — за метр, rug — за ковёр, pct — надбавка в процентах
  { id: "moth",   name: "Защита от моли",          per: "m2",  price: 3 },
  { id: "smell",  name: "Убрать запах питомцев",   per: "m2",  price: 4 },
  { id: "fringe", name: "Ремонт бахромы",          per: "rug", price: 60 },
  { id: "urgent", name: "Срочно, за 24 часа",      per: "pct", price: 30 },
];
const LIMIT = { w: 6, h: 8 };  // максимальный размер ковра в калькуляторе, м

/* ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const dpr = Math.min(devicePixelRatio || 1, 2);
const money = n => Math.round(n).toLocaleString("ru-RU") + " " + CUR;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const num = n => String(+n.toFixed(1)).replace(".", ",");

/* --- генератор ковра-иката ---------------------------------------------
   Ромбы рисуются полосками со сдвигом краёв: так выглядит настоящий атлас,
   где нити красят до тканья и края узора «плывут». */
function rng(seed) { let s = seed % 2147483647 || 1; return () => (s = s * 16807 % 2147483647) / 2147483647; }

function drawRug(w, h, pal, seed = 7) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"), r = rng(seed);
  const [field, dark, a1, a2, light, a3] = pal;
  const fr = Math.round(Math.min(w * .035, h * .12));          // бахрома слева и справа
  const bx = fr, bw = w - fr * 2;
  const unit = h / 9;
  const jag = (cx, cy, a, b, color, st) => {                    // «рваный» ромб
    g.fillStyle = color;
    for (let y = -b; y < b; y += st) {
      const half = a * (1 - Math.abs(y + st / 2) / b);
      if (half <= 0) continue;
      const j1 = (r() - .5) * st * 1.8, j2 = (r() - .5) * st * 1.8;
      g.fillRect(cx - half + j1, cy + y, half * 2 - j1 + j2, st + .6);
    }
  };

  // бахрома
  g.fillStyle = light;
  for (let y = 2; y < h - 2; y += 3) {
    const l = fr * (.7 + r() * .3);
    g.fillRect(fr - l, y, l, 1.2); g.fillRect(w - fr, y, l, 1.2);
  }
  // кайма
  g.fillStyle = dark; g.fillRect(bx, 0, bw, h);
  const b1 = unit * .9;
  g.fillStyle = a2; g.fillRect(bx + b1 * .25, b1 * .25, bw - b1 * .5, h - b1 * .5);
  g.fillStyle = dark; g.fillRect(bx + b1 * .45, b1 * .45, bw - b1 * .9, h - b1 * .9);
  const st0 = Math.max(1.5, unit / 12);
  for (let x = bx + b1; x < bx + bw - b1 * .6; x += b1 * .7) {   // цепочка ромбиков по кайме
    jag(x, b1 * .45, b1 * .28, b1 * .2, a1, st0);
    jag(x, h - b1 * .45, b1 * .28, b1 * .2, a1, st0);
  }
  // поле
  const fx = bx + b1, fy = b1, fw = bw - b1 * 2, fh = h - b1 * 2;
  g.fillStyle = field; g.fillRect(fx, fy, fw, fh);
  g.save(); g.beginPath(); g.rect(fx, fy, fw, fh); g.clip();
  const rows = 2, ch = fh / rows, cw = ch * 1.15;
  const cols = Math.max(1, Math.round(fw / cw)), cwr = fw / cols;
  const st = Math.max(2, ch / 22);
  // вертикальные «облачные» полосы (абр) между ромбами
  for (let i = 0; i <= cols; i++) {
    const x = fx + i * cwr;
    g.fillStyle = a3;
    for (let y = fy; y < fy + fh; y += st) {
      const k = Math.sin((y - fy) / ch * Math.PI * 2) * .5 + .5;
      const half = cwr * (.05 + .08 * k), j = (r() - .5) * st * 2;
      g.fillRect(x - half + j, y, half * 2, st + .6);
    }
  }
  for (let i = 0; i < cols; i++) for (let k = 0; k <= rows; k++) {
    const cx = fx + (i + .5) * cwr, cy = fy + k * ch;
    jag(cx, cy, cwr * .44, ch * .5, dark, st);
    jag(cx, cy, cwr * .34, ch * .38, (i + k) % 2 ? a1 : a2, st);
    jag(cx, cy, cwr * .2, ch * .22, light, st);
    jag(cx, cy, cwr * .08, ch * .09, (i + k) % 2 ? a2 : a1, st);
    if (k < rows) {                                             // «гребешки» между рядами
      jag(cx, cy + ch * .5, cwr * .1, ch * .12, light, st);
      jag(fx + i * cwr, cy + ch * .5, cwr * .16, ch * .2, a1, st);
    }
  }
  g.restore();
  // нить и ворс
  g.globalAlpha = .07; g.fillStyle = "#000";
  for (let x = bx; x < bx + bw; x += 3) g.fillRect(x, 0, 1, h);
  g.globalAlpha = .05; g.fillStyle = "#fff";
  for (let i = 0; i < w * h / 60; i++) g.fillRect(r() * w, r() * h, 1, 1);
  g.globalAlpha = 1;
  return c;
}

// грязь: серо-бурый слой с пятнами
function drawDirt(w, h, seed = 3, alpha = 1) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"), r = rng(seed);
  g.globalAlpha = alpha;
  g.fillStyle = "rgba(96, 82, 62, .82)"; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {                               // разводы
    const x = r() * w, y = r() * h, rad = (.05 + r() * .18) * Math.max(w, h);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() > .5;
    gr.addColorStop(0, dark ? "rgba(52,40,28,.55)" : "rgba(140,128,104,.35)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  g.fillStyle = "rgba(40,30,20,.4)";
  for (let i = 0; i < w * h / 90; i++) g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  return c;
}

function rotate(c) {
  const o = document.createElement("canvas"); o.width = c.height; o.height = c.width;
  const g = o.getContext("2d"); g.translate(o.width, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0);
  return o;
}

/* --- HERO: отмыть ковёр ----------------------------------------------- */
{
  const cv = $("#washCanvas"), g = cv.getContext("2d");
  let W, H, clean, dirt, dg, bubbles = [], raf = 0, last = null, done = false, fade = 0, checkT = 0;
  const DS = 2;                                   // грязь в половинном разрешении: края мягче, подсчёт быстрее

  const setup = () => {
    const rect = cv.getBoundingClientRect();
    W = cv.width = Math.round(rect.width * dpr); H = cv.height = Math.round(rect.height * dpr);
    clean = drawRug(W, H, KINDS[0].pal, 11);
    dirt = drawDirt(Math.ceil(W / DS), Math.ceil(H / DS), 5);
    dg = dirt.getContext("2d", { willReadFrequently: true });
    done = false; fade = 0; $("#washDone").hidden = true; setPct(0);
    draw();
  };
  const draw = () => {
    g.clearRect(0, 0, W, H);
    g.drawImage(clean, 0, 0);
    g.globalAlpha = 1 - fade; g.drawImage(dirt, 0, 0, W, H); g.globalAlpha = 1;
    bubbles.forEach(b => {
      g.globalAlpha = Math.max(0, b.life);
      g.beginPath(); g.arc(b.x, b.y, b.r, 0, 7);
      g.fillStyle = "rgba(255,255,255,.55)"; g.fill();
      g.strokeStyle = "rgba(59,182,232,.9)"; g.lineWidth = 1.2 * dpr; g.stroke();
      g.beginPath(); g.arc(b.x - b.r * .35, b.y - b.r * .35, b.r * .25, 0, 7); g.fillStyle = "#fff"; g.fill();
    });
    g.globalAlpha = 1;
  };
  const loop = () => {
    raf = 0;
    bubbles.forEach(b => { b.y -= b.vy; b.x += Math.sin(b.y / 9) * .4; b.life -= .022; });
    bubbles = bubbles.filter(b => b.life > 0);
    if (done && fade < 1) fade = Math.min(1, fade + .04);
    draw();
    if (bubbles.length || (done && fade < 1)) raf = requestAnimationFrame(loop);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };

  const setPct = p => {
    $("#washPct").textContent = p; $("#washFill").style.width = p + "%";
  };
  const measure = () => {
    const d = dg.getImageData(0, 0, dirt.width, dirt.height).data;
    let cleanPx = 0;
    for (let i = 3; i < d.length; i += 16) if (d[i] < 90) cleanPx++;
    const p = Math.round(cleanPx / (d.length / 16) * 100);
    setPct(done ? 100 : p);
    if (p >= 72 && !done) { done = true; setPct(100); $("#washDone").hidden = false; kick(); }
  };

  const scrub = (x, y) => {
    const rad = Math.max(W, H) * .06;
    const pts = last ? Math.ceil(Math.hypot(x - last.x, y - last.y) / (rad / 3)) : 1;
    dg.globalCompositeOperation = "destination-out";
    for (let i = 1; i <= pts; i++) {
      const px = last ? last.x + (x - last.x) * i / pts : x, py = last ? last.y + (y - last.y) * i / pts : y;
      const sx = px / DS, sy = py / DS, sr = rad / DS;
      const gr = dg.createRadialGradient(sx, sy, 0, sx, sy, sr);
      gr.addColorStop(0, "rgba(0,0,0,.8)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      dg.fillStyle = gr; dg.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
    }
    dg.globalCompositeOperation = "source-over";
    if (!reduce && bubbles.length < 90 && Math.random() < .7)
      bubbles.push({ x: x + (Math.random() - .5) * rad, y: y + (Math.random() - .5) * rad, r: (2 + Math.random() * 7) * dpr, vy: (.3 + Math.random()) * dpr, life: 1 });
    last = { x, y };
    if (performance.now() - checkT > 200) { checkT = performance.now(); measure(); }
    kick();
  };
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr]; };
  cv.addEventListener("pointermove", e => { if (done) return; if (e.pointerType !== "mouse" && !e.pressure) return; scrub(...pos(e)); });
  cv.addEventListener("pointerdown", e => { if (!done) { last = null; scrub(...pos(e)); } });
  cv.addEventListener("pointerleave", () => { last = null; measure(); });
  cv.addEventListener("pointerup", () => { last = null; measure(); });
  $("#washAgain").addEventListener("click", setup);

  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (Math.abs(cv.getBoundingClientRect().width * dpr - W) > 40) setup(); }, 250); });
  setup();

  // подсказка: губка сама проходит волной один раз
  if (!reduce) setTimeout(() => {
    let t = 0;
    const step = () => {
      t += .025; if (t > 1 || last === "user") { last = null; measure(); return; }
      scrub(W * (.12 + .76 * t), H * (.5 + Math.sin(t * Math.PI * 2.2) * .26));
      requestAnimationFrame(step);
    };
    step();
  }, 900);
}

/* --- бегущая полоса и процесс: дорожка разворачивается ------------------ */
{
  const rug = $("#runnerRug"), sticky = $(".how__sticky"), sec = $("#how"), steps = $$("#steps li");
  const paint = () => {
    const r = rug.getBoundingClientRect();
    rug.style.backgroundImage = `url(${drawRug(Math.round(r.width * dpr), Math.round(r.height * dpr), KINDS[1].pal, 21).toDataURL("image/jpeg", .85)})`;
    rug.style.backgroundSize = "100% 100%";
  };
  paint();
  let rw = innerWidth; addEventListener("resize", () => { if (Math.abs(innerWidth - rw) > 60) { rw = innerWidth; paint(); } });
  let ticking = false;
  const update = () => {
    ticking = false;
    const r = sec.getBoundingClientRect();
    const p = clamp(-r.top / (r.height - innerHeight), 0, 1);
    sticky.style.setProperty("--p", p.toFixed(4));
    const idx = Math.min(6, Math.floor(p * 7.2));
    steps.forEach((li, i) => { li.classList.toggle("on", i <= idx); li.classList.toggle("now", i === idx); });
    $("#steps").classList.toggle("late", idx >= 4);
  };
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}

/* --- до / после -------------------------------------------------------- */
{
  const RUGS = { palas: [KINDS[0].pal, 31], silk: [KINDS[3].pal, 47], kids: [["#3BB6E8", "#26318A", "#F2B233", "#C4283A", "#FFFFFF", "#12806E"], 63] };
  const cache = {}, ba = $("#ba");
  const make = key => {
    if (cache[key]) return cache[key];
    const [pal, seed] = RUGS[key], w = 1400, h = Math.round(w / 2.2);
    const clean = drawRug(w, h, pal, seed);
    const dirty = document.createElement("canvas"); dirty.width = w; dirty.height = h;
    const g = dirty.getContext("2d");
    g.filter = "saturate(.45) brightness(.82) sepia(.25)"; g.drawImage(clean, 0, 0); g.filter = "none";
    g.globalAlpha = .62; g.drawImage(drawDirt(w / 2, h / 2, seed), 0, 0, w, h); g.globalAlpha = 1;
    if (key === "kids") {                                       // шерсть кота
      const r = rng(5); g.strokeStyle = "rgba(235,225,210,.55)"; g.lineWidth = 1.2;
      for (let i = 0; i < 500; i++) { const x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + r() * 14, y + r() * 10, x + r() * 22 - 4, y + r() * 22 - 4); g.stroke(); }
    }
    return cache[key] = [clean.toDataURL("image/jpeg", .85), dirty.toDataURL("image/jpeg", .85)];
  };
  const show = key => { const [a, b] = make(key); $("#baAfter").src = a; $("#baBefore").src = b; };
  const set = v => ba.style.setProperty("--x", v + "%");
  $("#baRange").addEventListener("input", e => set(e.target.value));
  $$(".tabs [data-rug]").forEach(b => b.addEventListener("click", () => {
    $$(".tabs [data-rug]").forEach(x => x.setAttribute("aria-selected", x === b));
    show(b.dataset.rug);
  }));
  // ленивая отрисовка и один «проезд» шторки при первом показе
  new IntersectionObserver(([en], io) => {
    if (!en.isIntersecting) return; io.disconnect(); show("palas");
    if (reduce) return;
    const t0 = performance.now();
    const go = t => { const k = Math.min(1, (t - t0) / 1400), v = 85 - 35 * (1 - Math.pow(1 - k, 3)); set(v); $("#baRange").value = v; if (k < 1) requestAnimationFrame(go); };
    requestAnimationFrame(go);
  }, { rootMargin: "200px" }).observe(ba);
}

/* --- калькулятор ------------------------------------------------------- */
const KEY = "toza-basket";
let basket = [];
try { basket = JSON.parse(localStorage.getItem(KEY)) || []; } catch { basket = []; }
basket = basket.filter(it => KINDS.some(k => k.id === it.kind));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(basket)); } catch {} };

const thumbs = {};
const thumb = kind => thumbs[kind] ||= rotate(drawRug(240, 160, KINDS.find(k => k.id === kind).pal, 9)).toDataURL("image/jpeg", .8);

function price(it) {
  const k = KINDS.find(x => x.id === it.kind), area = it.w * it.h;
  let sum = area * k.price;
  OPTIONS.forEach(o => { if (!it.opts.includes(o.id)) return; if (o.per === "m2") sum += area * o.price; if (o.per === "rug") sum += o.price; });
  if (it.opts.includes("urgent")) sum *= 1 + OPTIONS.find(o => o.id === "urgent").price / 100;
  return Math.round(sum);
}
const totals = () => {
  const wash = basket.reduce((s, it) => s + price(it), 0);
  const ship = !basket.length || wash >= FREE_FROM ? 0 : SHIP;
  return { wash, ship, total: wash + ship, area: basket.reduce((s, it) => s + it.w * it.h, 0) };
};

{
  const cur = { w: 2, h: 3, kind: "synth", opts: [] };
  const stage = $("#stage"), rugEl = $("#stageRug"), corner = $("#corner");
  let scale = 40;

  // кнопки и галочки
  $("#kinds").insertAdjacentHTML("beforeend", KINDS.map(k =>
    `<button type="button" data-kind="${k.id}" aria-pressed="${k.id === cur.kind}">${k.name}<small>${k.price} ${CUR}/м²</small></button>`).join(""));
  $("#opts").insertAdjacentHTML("beforeend", OPTIONS.map(o =>
    `<label><input type="checkbox" value="${o.id}"> ${o.name}<small>${o.per === "pct" ? "+" + o.price + "%" : "+" + o.price + " " + CUR + (o.per === "m2" ? "/м²" : " за ковёр")}</small></label>`).join(""));

  const paintRug = () => {
    const pw = Math.max(40, Math.round(cur.w * scale * dpr)), ph = Math.max(40, Math.round(cur.h * scale * dpr));
    const pal = KINDS.find(k => k.id === cur.kind).pal;
    rugEl.style.backgroundImage = `url(${rotate(drawRug(ph, pw, pal, 17)).toDataURL("image/jpeg", .85)})`;
  };
  const layout = () => {
    const r = stage.getBoundingClientRect();
    scale = Math.max(20, Math.min((r.width - 110) / LIMIT.w, (r.height - 90) / LIMIT.h));
    stage.style.setProperty("--cell", scale / 2 + "px");
  };
  const update = (repaint) => {
    rugEl.style.width = cur.w * scale + "px"; rugEl.style.height = cur.h * scale + "px";
    $("#dimW").textContent = num(cur.w) + " м"; $("#dimH").textContent = num(cur.h) + " м";
    if (document.activeElement !== $("#inW")) $("#inW").value = cur.w;
    if (document.activeElement !== $("#inH")) $("#inH").value = cur.h;
    $("#area").textContent = num(cur.w * cur.h) + " м²";
    $("#itemPrice").textContent = money(price(cur));
    if (repaint) paintRug();
  };
  const setSize = (w, h, repaint) => {
    cur.w = Math.round(clamp(w, .5, LIMIT.w) * 10) / 10; cur.h = Math.round(clamp(h, .5, LIMIT.h) * 10) / 10;
    update(repaint);
  };

  // растягивание за уголок
  let drag = false;
  corner.addEventListener("pointerdown", e => { drag = true; corner.setPointerCapture(e.pointerId); corner.classList.add("used"); rugEl.classList.add("drag"); });
  corner.addEventListener("pointermove", e => {
    if (!drag) return;
    const r = rugEl.getBoundingClientRect();
    setSize((e.clientX - r.left) / scale, (e.clientY - r.top) / scale);
  });
  const stop = () => { if (!drag) return; drag = false; rugEl.classList.remove("drag"); paintRug(); };
  corner.addEventListener("pointerup", stop); corner.addEventListener("pointercancel", stop);
  corner.addEventListener("keydown", e => {
    const d = e.shiftKey ? .5 : .1, m = { ArrowRight: [d, 0], ArrowLeft: [-d, 0], ArrowDown: [0, d], ArrowUp: [0, -d] }[e.key];
    if (!m) return; e.preventDefault(); corner.classList.add("used"); setSize(cur.w + m[0], cur.h + m[1], true);
  });
  ["inW", "inH"].forEach(id => $("#" + id).addEventListener("change", () => setSize(+$("#inW").value.replace(",", ".") || .5, +$("#inH").value.replace(",", ".") || .5, true)));

  $("#kinds").addEventListener("click", e => {
    const b = e.target.closest("[data-kind]"); if (!b) return;
    cur.kind = b.dataset.kind;
    $$("[data-kind]").forEach(x => x.setAttribute("aria-pressed", x === b));
    update(true);
  });
  $("#opts").addEventListener("change", () => { cur.opts = $$("#opts input:checked").map(i => i.value); update(); });

  $("#addRug").addEventListener("click", () => {
    basket.push({ ...cur, opts: [...cur.opts], id: Date.now() });
    save(); renderBasket();
    if (!reduce) rugEl.animate([{ transform: "none" }, { transform: "scaleY(.06)", opacity: .4 }, { transform: "none" }], { duration: 650, easing: "cubic-bezier(.6,0,.3,1)" });
  });

  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { layout(); update(true); }, 200); });
  layout(); update(true);
}

function renderBasket() {
  const list = $("#basketList"), t = totals();
  list.innerHTML = basket.map(it => {
    const k = KINDS.find(x => x.id === it.kind);
    const extra = OPTIONS.filter(o => it.opts.includes(o.id)).map(o => o.name.toLowerCase()).join(", ");
    return `<li><i style="background-image:url(${thumb(it.kind)})"></i>
      <span>${esc(k.name)} · ${num(it.w)}×${num(it.h)} м<small>${extra ? esc(extra) : "без опций"}</small></span>
      <b>${money(price(it))}</b>
      <button type="button" data-del="${it.id}" aria-label="Убрать ковёр">✕</button></li>`;
  }).join("");
  $("#basketEmpty").hidden = basket.length > 0;
  $("#basketSum").hidden = $("#basketGo").hidden = !basket.length;
  $("#basketCount").textContent = basket.length ? `· ${basket.length} шт, ${num(t.area)} м²` : "";
  $("#sumWash").textContent = money(t.wash);
  $("#sumShip").textContent = t.ship ? money(t.ship) : "бесплатно";
  $("#sumTotal").textContent = money(t.total);
  $("#orderSummary").innerHTML = basket.length
    ? `В заявке ${basket.length} ${plural(basket.length, "ковёр", "ковра", "ковров")}, ${num(t.area)} м². Итого <b>${money(t.total)}</b>${t.ship ? "" : ", вывоз бесплатно"}.`
    : "Ковры не выбраны, посчитаем на месте.";
}
const plural = (n, a, b, c) => { const m = n % 100, d = n % 10; return m > 10 && m < 20 ? c : d === 1 ? a : d > 1 && d < 5 ? b : c; };
$("#basketList").addEventListener("click", e => {
  const b = e.target.closest("[data-del]"); if (!b) return;
  basket = basket.filter(it => String(it.id) !== b.dataset.del); save(); renderBasket();
});
renderBasket();

/* --- цифры, появление, отзывы ----------------------------------------- */
{
  const io = new IntersectionObserver(ens => ens.forEach(en => {
    if (!en.isIntersecting) return; io.unobserve(en.target);
    const el = en.target;
    if (el.dataset.count !== undefined) {
      const to = +el.dataset.count, t0 = performance.now();
      if (reduce || !to) { el.textContent = to.toLocaleString("ru-RU"); return; }
      const go = t => { const k = Math.min(1, (t - t0) / 1600); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))).toLocaleString("ru-RU"); if (k < 1) requestAnimationFrame(go); };
      requestAnimationFrame(go);
    } else el.classList.add("in");
  }), { threshold: .2 });
  $$("[data-count]").forEach(el => io.observe(el));
  $$(".section-head, .review, .faq details, .trust__item, .order__intro, .form, .contacts > *").forEach(el => { el.classList.add("reveal"); io.observe(el); });

  // отзывы можно тянуть мышью
  const tr = $("#reviewsTrack"); let sx = 0, sl = 0, down = false;
  tr.addEventListener("pointerdown", e => { if (e.pointerType !== "mouse") return; down = true; sx = e.clientX; sl = tr.scrollLeft; tr.classList.add("grab"); });
  addEventListener("pointermove", e => { if (down) tr.scrollLeft = sl - (e.clientX - sx); });
  addEventListener("pointerup", () => { if (down) { down = false; tr.classList.remove("grab"); } });
}

/* --- заявка ------------------------------------------------------------ */
{
  const form = $("#form"), phone = $("#f-phone"), date = $("#f-date");
  const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  date.min = date.value = iso(tomorrow);

  // маска телефона: +992 XX XXX XX XX
  phone.addEventListener("input", () => {
    let d = phone.value.replace(/\D/g, "");
    if (d.startsWith("992")) d = d.slice(3);
    d = d.slice(0, 9);
    const p = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean);
    phone.value = d ? "+992 " + p.join(" ") : "";
  });
  phone.addEventListener("focus", () => { if (!phone.value) phone.value = "+992 "; });

  const checks = {
    "f-name": v => v.trim().length >= 2,
    "f-phone": v => v.replace(/\D/g, "").replace(/^992/, "").length === 9,
    "f-district": v => !!v,
    "f-address": v => v.trim().length >= 5,
    "f-date": v => !!v && v >= date.min,
  };
  const check = id => { const ok = checks[id]($("#" + id).value); $("#" + id).closest(".field").classList.toggle("bad", !ok); return ok; };
  Object.keys(checks).forEach(id => $("#" + id).addEventListener("blur", () => { if ($("#" + id).value) check(id); }));

  form.addEventListener("submit", e => {
    e.preventDefault();
    const bad = Object.keys(checks).filter(id => !check(id));
    const agree = $("#f-agree").checked; $(".agree").classList.toggle("bad", !agree);
    if (bad.length) { $("#" + bad[0]).focus(); return; }
    if (!agree) { $("#f-agree").focus(); return; }

    const t = totals(), f = new FormData(form);
    const order = {
      no: "Т-" + String(Math.floor(1000 + Math.random() * 9000)),
      name: f.get("name").trim(), phone: f.get("phone"), address: f.get("district") + ", " + f.get("address").trim(),
      date: f.get("date"), slot: f.get("slot"), note: f.get("note").trim(), rugs: basket, total: t.total,
    };
    // ПОДКЛЮЧЕНИЕ: здесь отправьте order в Telegram-бот, почту или CRM (fetch на ваш сервер)
    console.log("Заявка", order);

    const when = new Date(order.date + "T00:00").toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
    const rows = [
      ["Имя", order.name], ["Телефон", order.phone], ["Адрес", order.address], ["Вывоз", `${when}, ${order.slot}`],
      ["Ковры", basket.length ? `${basket.length} шт, ${num(t.area)} м²` : "посчитаем на месте"],
      ...(basket.length ? [["Вывоз и доставка", t.ship ? money(t.ship) : "бесплатно"], ["Итого", money(t.total)]] : []),
    ];
    $("#receiptNo").textContent = order.no;
    $("#receiptBody").innerHTML = `<dl>${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>`;
    $("#receipt").showModal();
    form.reset(); date.value = iso(tomorrow);
    basket = []; save(); renderBasket();
  });
}

$("#year").textContent = new Date().getFullYear();
