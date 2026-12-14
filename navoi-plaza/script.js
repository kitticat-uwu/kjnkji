/* Navoi Plaza — макет. Данные квартир условные (по объявлению застройщика: 2 блока, 16 этажей, 67–112 м²) */
const FLOORS = 16, FIRST_LIVING = 3;
const TYPES = [
  { id: "2a", rooms: 2, area: 67.58, name: "2-комнатная евро" },
  { id: "2b", rooms: 2, area: 81.57, name: "2-комнатная" },
  { id: "3a", rooms: 3, area: 109.78, name: "3-комнатная" },
  { id: "3b", rooms: 3, area: 111.55, name: "3-комнатная угловая" },
];
// x, y, w, h, подпись. Поле 300×200
const LAYOUT = {
  "2a": [[0,0,170,120,"Кухня-гостиная"],[170,0,130,120,"Спальня"],[0,120,110,80,"Прихожая"],[110,120,80,80,"С/у"],[190,120,110,80,"Гардероб"]],
  "2b": [[0,0,150,120,"Гостиная"],[150,0,150,120,"Спальня"],[0,120,120,80,"Кухня"],[120,120,80,80,"С/у"],[200,120,100,80,"Холл"]],
  "3a": [[0,0,110,110,"Спальня"],[110,0,190,110,"Кухня-гостиная"],[0,110,110,90,"Спальня"],[110,110,90,90,"Холл"],[200,110,50,90,"С/у"],[250,110,50,90,"С/у"]],
  "3b": [[0,0,100,120,"Спальня"],[100,0,100,120,"Спальня"],[200,0,100,120,"Гостиная"],[0,120,90,80,"С/у"],[90,120,120,80,"Холл"],[210,120,90,80,"Кухня"]],
};
const OPENING = new Date("2027-01-20T10:00:00+05:00");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (s, r = document) => r.querySelector(s);
const NS = "http://www.w3.org/2000/svg";

/* статус квартиры: детерминированный, чтобы шахматка не менялась при перезагрузке */
function status(block, floor, col) {
  let h = (block.charCodeAt(0) * 73856093) ^ (floor * 19349663) ^ (col * 83492791);
  h = Math.abs(Math.sin(h) * 10000) % 1;
  const soldShare = 0.62 - floor * 0.025; // нижние этажи раскуплены сильнее
  return h < soldShare ? "sold" : h < soldShare + 0.1 ? "hold" : "free";
}
const freeOnFloor = (b, f) => TYPES.filter((_, c) => status(b, f, c) === "free").length;

let block = "A", selected = null;

/* ---------- схема башен в hero ---------- */
function buildTower() {
  const svg = $("#tower"), fh = 26, base = 530, top = base - FLOORS * fh;
  const towers = [{ b: "B", x: 222, w: 150, shade: "#cfc4b2" }, { b: "A", x: 58, w: 170, shade: "#e9e1d3" }];
  let html = `<defs><linearGradient id="glassG" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#3a4a5a"/><stop offset="1" stop-color="#1c232b"/></linearGradient></defs>
    <ellipse cx="215" cy="${base + 6}" rx="210" ry="10" fill="rgba(255,201,74,.12)"/>`;
  for (const t of towers) {
    const cx = t.x + t.w / 2;
    // корона: арка в стиле фасада
    html += `<path d="M${t.x + 10} ${top} V${top - 30} Q${cx} ${top - 78} ${t.x + t.w - 10} ${top - 30} V${top}Z" fill="${t.shade}" opacity=".95"/>
      <path d="M${t.x + 30} ${top} V${top - 24} Q${cx} ${top - 58} ${t.x + t.w - 30} ${top - 24} V${top}" fill="url(#glassG)"/>
      <rect x="${t.x}" y="${top}" width="${t.w}" height="${FLOORS * fh}" fill="${t.shade}"/>
      <text x="${cx}" y="${top - 36}" text-anchor="middle" font-family="Montserrat" font-weight="700" font-size="13" fill="#c9661a" letter-spacing="2">${t.b}</text>`;
    for (let f = 1; f <= FLOORS; f++) {
      const y = base - f * fh, cols = 5, gw = (t.w - 24) / cols;
      html += `<g class="fl" data-b="${t.b}" data-f="${f}" tabindex="${f >= FIRST_LIVING ? 0 : -1}" role="button" aria-label="Блок ${t.b}, ${f} этаж">`;
      for (let c = 0; c < cols; c++) {
        const lit = f < FIRST_LIVING || Math.abs(Math.sin(f * 12.9898 + c * 78.233 + t.b.charCodeAt(0)) * 43758.5453) % 1 < .38;
        html += `<rect class="win" x="${t.x + 12 + c * gw + 3}" y="${y + 5}" width="${gw - 6}" height="${fh - 9}" fill="${lit ? "#f6c46a" : "url(#glassG)"}" data-lit="${lit ? 1 : 0}"/>`;
      }
      // вертикальные пилоны фасада
      html += `<rect class="hit" x="${t.x}" y="${y}" width="${t.w}" height="${fh}"/></g>`;
    }
    for (let p = 0; p <= 5; p++) html += `<rect x="${t.x + 10 + p * (t.w - 24) / 5}" y="${top - 6}" width="4" height="${FLOORS * fh + 6}" fill="${t.shade}" pointer-events="none"/>`;
  }
  html += `<rect x="0" y="${base}" width="420" height="2" fill="rgba(255,255,255,.2)"/>`;
  svg.innerHTML = html;

  const hint = $("#towerHint");
  svg.querySelectorAll(".fl").forEach(g => {
    const b = g.dataset.b, f = +g.dataset.f;
    const show = () => {
      svg.querySelectorAll(".fl.on").forEach(x => x.classList.remove("on"));
      g.classList.add("on");
      hint.textContent = f < FIRST_LIVING ? `Блок ${b} · ${f} этаж · лобби` : `Блок ${b} · ${f} этаж · свободно ${freeOnFloor(b, f)} из 4`;
    };
    const go = () => {
      if (f < FIRST_LIVING) return;
      setBlock(b);
      $("#choose").scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
      const row = $(`.row[data-f="${f}"]`);
      if (row) { row.scrollIntoView({ block: "nearest" }); row.querySelector(".cell:not(.sold)")?.click(); }
    };
    g.addEventListener("mouseenter", show);
    g.addEventListener("focus", show);
    g.addEventListener("click", go);
    g.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  });

  // окна мерцают: кто-то включает свет
  if (!reduce) setInterval(() => {
    const w = svg.querySelectorAll('.win[data-lit]');
    const el = w[Math.floor(Math.random() * w.length)];
    if (!el.closest(".fl") || +el.closest(".fl").dataset.f < FIRST_LIVING) return;
    const on = el.dataset.lit === "1";
    el.dataset.lit = on ? 0 : 1;
    el.setAttribute("fill", on ? "url(#glassG)" : "#f6c46a");
  }, 700);
}

/* ---------- золотая пыль в небе ---------- */
function sky() {
  const c = $("#sky"), x = c.getContext("2d");
  let W, H, pts;
  const size = () => {
    const d = Math.min(devicePixelRatio, 2);
    W = c.width = c.offsetWidth * d; H = c.height = c.offsetHeight * d;
    pts = Array.from({ length: Math.round(W * H / 14000) }, () => ({
      x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.4 * d + .3, v: Math.random() * .25 + .05, a: Math.random() * Math.PI * 2,
    }));
  };
  const draw = () => {
    x.clearRect(0, 0, W, H);
    for (const p of pts) {
      p.y -= p.v; p.a += .02;
      if (p.y < 0) p.y = H;
      x.globalAlpha = .25 + Math.sin(p.a) * .2;
      x.fillStyle = "#ffc94a";
      x.beginPath(); x.arc(p.x, p.y, p.r, 0, 7); x.fill();
    }
    if (!reduce && !document.hidden) requestAnimationFrame(draw);
  };
  size(); draw();
  addEventListener("resize", size);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !reduce) draw(); });
}

/* ---------- планировка в SVG ---------- */
function planSVG(id, dark) {
  const ink = dark ? "#e9e1d3" : "#1d1f23", txt = dark ? "rgba(255,255,255,.6)" : "#6c6a66";
  let s = `<svg viewBox="-12 -16 324 228" aria-hidden="true"><rect x="-12" y="-16" width="324" height="228" fill="none"/>`;
  for (const [x, y, w, h, l] of LAYOUT[id]) {
    s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${ink}" stroke-width="1.2"/>
      <text x="${x + w / 2}" y="${y + h / 2 + 4}" text-anchor="middle" font-family="Montserrat" font-size="${w < 70 ? 8 : 10}" fill="${txt}">${l}</text>`;
  }
  s += `<rect x="0" y="0" width="300" height="200" fill="none" stroke="${ink}" stroke-width="4"/>`;
  for (let i = 0; i < 4; i++) s += `<rect x="${20 + i * 72}" y="-3" width="40" height="6" fill="#ee9a22"/>`; // окна
  s += `<rect x="40" y="-14" width="200" height="10" fill="none" stroke="#ee9a22" stroke-dasharray="3 3"/></svg>`;
  return s;
}

/* ---------- шахматка ---------- */
function setBlock(b) {
  block = b;
  document.querySelectorAll(".seg button").forEach(x => x.setAttribute("aria-selected", x.dataset.block === b));
  renderBoard();
}
function renderBoard() {
  const rooms = +$("#fRooms").value, onlyFree = $("#fFree").checked;
  let html = "";
  for (let f = FLOORS; f >= FIRST_LIVING; f--) {
    html += `<div class="row" data-f="${f}"><span class="row__n">${f}</span>`;
    TYPES.forEach((t, c) => {
      const st = status(block, f, c);
      const dim = (rooms && t.rooms !== rooms) || (onlyFree && st !== "free");
      const key = `${block}-${f}-${c}`;
      html += `<button class="cell ${st}${dim ? " dim" : ""}${selected === key ? " sel" : ""}" data-key="${key}" ${st === "sold" ? 'disabled aria-disabled="true"' : ""}
        aria-label="${t.name}, ${t.area} м², ${f} этаж, ${st === "free" ? "свободна" : st === "hold" ? "бронь" : "продана"}">${t.rooms}к<small>${t.area}</small></button>`;
    });
    html += "</div>";
  }
  $("#board").innerHTML = html;
}
function showFlat(key) {
  const [b, f, c] = key.split("-"), t = TYPES[c], st = status(b, +f, +c);
  selected = key;
  document.querySelectorAll(".cell.sel").forEach(x => x.classList.remove("sel"));
  $(`.cell[data-key="${key}"]`)?.classList.add("sel");
  $("#flat").innerHTML = `
    <span class="pill">${st === "free" ? "Свободна" : "Забронирована"}</span>
    <h3>${t.name}</h3>
    <div class="card__meta"><span>${t.area} м²</span><span>Блок ${b}</span><span>${f} этаж</span><span>Потолки 3,2 м</span></div>
    ${planSVG(t.id, true)}
    <p style="font-size:14px;color:rgba(255,255,255,.65);margin-bottom:22px">Цена договорная: зависит от этажа, вида из окон и формы оплаты.</p>
    <a class="btn btn--gold" href="#contacts" data-flat="${t.rooms}">Узнать цену</a>`;
  $("#flat .btn").addEventListener("click", () => { $("#leadFlat").selectedIndex = t.rooms - 1; });
}

/* ---------- карточки планировок ---------- */
function renderPlans() {
  $("#plansRow").innerHTML = TYPES.map((t, i) => `
    <article class="plan rv">${planSVG(t.id)}<b>${t.area} м²</b><span>${t.name}</span><br>
    <button data-r="${t.rooms}" data-i="${i}">Смотреть на шахматке</button></article>`).join("");
  $("#plansRow").addEventListener("click", e => {
    const btn = e.target.closest("button"); if (!btn) return;
    $("#fRooms").value = btn.dataset.r;
    renderBoard();
    $("#choose").scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
  });
}

/* ---------- калькулятор рассрочки ---------- */
const fmt = n => Math.round(n).toLocaleString("ru-RU").replace(/,/g, " ") + " сом.";
function calc() {
  const p = +$("#cPrice").value, fp = +$("#cFirst").value, tm = +$("#cTerm").value;
  $("#oPrice").textContent = fmt(p);
  $("#oFirst").textContent = `${fp}% · ${fmt(p * fp / 100)}`;
  $("#oTerm").textContent = `${tm} мес.`;
  $("#oMonth").textContent = fmt(p * (1 - fp / 100) / tm);
  document.querySelectorAll("#calc input[type=range]").forEach(r => r.style.setProperty("--p", ((r.value - r.min) / (r.max - r.min)) * 100 + "%"));
}

/* ---------- обратный отсчёт ---------- */
function tick() {
  let d = Math.max(0, OPENING - Date.now()) / 1000;
  const u = { d: Math.floor(d / 86400), h: Math.floor(d % 86400 / 3600), m: Math.floor(d % 3600 / 60), s: Math.floor(d % 60) };
  for (const k in u) $(`#count [data-u="${k}"]`).textContent = String(u[k]).padStart(2, "0");
}

/* ---------- появление, счётчики, прогресс ---------- */
function reveal() {
  document.querySelectorAll("section h2, .feat, .about__text, .board, .card, .calc, .count, .steps li, .lead, .cinfo").forEach(el => el.classList.add("rv"));
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add("in");
    if (e.target.id === "steps") { $("#barFill").style.width = "72%"; }
    io.unobserve(e.target);
  }), { threshold: .15 });
  document.querySelectorAll(".rv, #steps").forEach(el => io.observe(el));
  if (!reduce) document.querySelectorAll("[data-count]").forEach(el => {
    const to = +el.dataset.count, t0 = performance.now();
    const step = t => { const k = Math.min(1, (t - t0) / 1400); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}

/* ---------- заявка (в макете не отправляется) ---------- */
$("#lead").addEventListener("submit", e => {
  e.preventDefault();
  const f = e.target, name = f.name, phone = f.phone;
  const okName = name.value.trim().length > 1, okPhone = phone.value.replace(/\D/g, "").length >= 9;
  name.classList.toggle("bad", !okName); phone.classList.toggle("bad", !okPhone);
  if (!okName || !okPhone) return (okName ? phone : name).focus();
  $("#leadOk").hidden = false;
  f.querySelector("button").disabled = true;
});

/* ---------- меню ---------- */
$("#burger").addEventListener("click", e => {
  const open = $("#nav").classList.toggle("open");
  e.currentTarget.setAttribute("aria-expanded", open);
});
$("#nav").addEventListener("click", e => { if (e.target.tagName === "A") { $("#nav").classList.remove("open"); $("#burger").setAttribute("aria-expanded", false); } });

document.querySelectorAll(".seg button").forEach(b => b.addEventListener("click", () => setBlock(b.dataset.block)));
$("#fRooms").addEventListener("change", renderBoard);
$("#fFree").addEventListener("change", renderBoard);
$("#board").addEventListener("click", e => { const c = e.target.closest(".cell"); if (c && !c.disabled) showFlat(c.dataset.key); });
document.querySelectorAll("#calc input").forEach(i => i.addEventListener("input", calc));

buildTower(); sky(); renderBoard(); renderPlans(); calc(); tick(); setInterval(tick, 1000); reveal();
