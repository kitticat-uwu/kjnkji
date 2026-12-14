/* Navoi Plaza — сайт-визитка. Без библиотек; анимации только transform/opacity/stroke, чтобы не лагало */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const desktop = matchMedia("(min-width: 961px)");
const clamp = v => Math.min(1, Math.max(0, v));

/* ---------- линейные фасады проектов (золотом по графиту) ---------- */
// блок: контур + этажи + вертикали окон. x, ширина, верх, низ, этажей, колонок окон
function block(x, w, top, floors, cols, bottom = 290) {
  const h = (bottom - top) / floors;
  let d = `<path class="ln" d="M${x} ${bottom}V${top}H${x + w}V${bottom}"/>`;
  let thin = "";
  for (let i = 1; i < floors; i++) thin += `M${x} ${top + i * h}H${x + w}`;
  for (let c = 1; c < cols; c++) thin += `M${x + c * w / cols} ${top + h}V${bottom}`;
  return d + `<path class="ln thin" d="${thin}"/>`;
}
const crownArch = (x, w, top) => `<path class="ln" d="M${x + 6} ${top}V${top - 18}Q${x + w / 2} ${top - 62} ${x + w - 6} ${top - 18}V${top}"/>`;
const ground = `<path class="ln thin" d="M0 290H400"/>`;
const ART = {
  plaza: () => block(196, 104, 74, 16, 5) + crownArch(196, 104, 74) + block(86, 110, 58, 16, 5) + crownArch(86, 110, 58) + ground,
  plaza2: () => block(40, 320, 236, 3, 8) + block(150, 100, 34, 18, 4) + `<path class="ln" d="M160 34V18H240V34M176 18V6H224V18"/>` + ground,
  rudaki: () => block(24, 108, 130, 10, 4) + block(146, 108, 104, 12, 4) + block(268, 108, 138, 10, 4)
    + `<path class="ln thin" d="M156 104l10-10h20l-10 10M196 104l10-10h20l-10 10M34 130l10-10h20l-10 10M278 138l10-10h20l-10 10"/>` + ground,
  regar: () => block(40, 320, 150, 9, 10) + `<path class="ln" d="M40 150l20-20h280l20 20"/>` + ground,
  tursunzoda: () => block(50, 140, 118, 12, 5) + block(210, 140, 160, 9, 5) + `<path class="ln" d="M50 118l70-40 70 40M210 160l70-34 70 34"/>` + ground,
};
$$(".proj").forEach(p => {
  p.querySelector(".proj__art").innerHTML = `<svg viewBox="0 -10 400 302" aria-hidden="true">${ART[p.dataset.kind]()}</svg>`;
  p.querySelectorAll(".ln").forEach(l => l.style.setProperty("--len", Math.ceil(l.getTotalLength())));
});

/* ---------- манифест: слова по одному ---------- */
const mText = $("#manifestText");
const GOLD = /^(Navoi|Group|бетон|арматуру|ключей)/;
mText.innerHTML = mText.textContent.trim().split(/\s+/).map(w => `<span${GOLD.test(w) ? ' class="gold"' : ""}>${w}</span>`).join(" ");
const words = $$("span", mText);

/* ---------- горизонтальная лента проектов ---------- */
const projects = $("#projects"), pin = $(".projects__pin"), track = $("#track"), panels = $$(".proj");
let dist = 0;
function sizeProjects() {
  if (!desktop.matches) { projects.style.height = ""; dist = 0; return; }
  dist = Math.max(0, track.scrollWidth - innerWidth);
  projects.style.height = pin.offsetHeight + dist + "px";
}

/* ---------- всё, что зависит от прокрутки, в одном кадре ---------- */
const story = $("#story"), count = $("#projCount"), hdr = $(".hdr");
let ticking = false;
function frame() {
  ticking = false;
  const vh = innerHeight;

  let r = mText.getBoundingClientRect();
  const lit = Math.floor(clamp((vh * .8 - r.top) / (r.height + vh * .25)) * words.length);
  words.forEach((w, i) => w.classList.toggle("lit", i < lit));

  r = story.getBoundingClientRect();
  story.style.setProperty("--p", clamp((vh * .6 - r.top) / r.height).toFixed(3));

  if (dist) {
    r = projects.getBoundingClientRect();
    const pr = clamp((hdr.offsetHeight - r.top) / dist);
    track.style.transform = `translate3d(${-pr * dist}px,0,0)`;
    count.textContent = `0${Math.round(pr * (panels.length - 1)) + 1} / 0${panels.length}`;
  }
  panels.forEach(p => { if (p.getBoundingClientRect().left < innerWidth * .85 && p.getBoundingClientRect().top < vh * .9) p.classList.add("seen"); });
}
const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
addEventListener("scroll", onScroll, { passive: true });
addEventListener("resize", () => { sizeProjects(); onScroll(); });
desktop.addEventListener("change", () => { sizeProjects(); onScroll(); });

/* ---------- «Как мы строим»: раскрывающиеся шаги ---------- */
$$(".cycle__list li").forEach((li, i) => {
  const b = li.querySelector("button");
  const set = open => { li.classList.toggle("open", open); b.setAttribute("aria-expanded", open); };
  if (i === 0) set(true);
  b.addEventListener("click", () => {
    const open = !li.classList.contains("open");
    $$(".cycle__list li.open").forEach(o => { o.classList.remove("open"); o.querySelector("button").setAttribute("aria-expanded", false); });
    set(open);
  });
});

/* ---------- появление блоков ---------- */
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: .15 });
$$("section h2, .about__intro, .story li, .values > div, .cycle__list li, .office__left > p, .bigtel, .call, .ftr__grid > div").forEach(el => { el.classList.add("rv"); io.observe(el); });

/* ---------- заявка на звонок ---------- */
$("#call").addEventListener("submit", e => {
  e.preventDefault();
  const f = e.target, okName = f.name.value.trim().length > 1, okPhone = f.phone.value.replace(/\D/g, "").length >= 9;
  f.name.classList.toggle("bad", !okName); f.phone.classList.toggle("bad", !okPhone);
  if (!okName || !okPhone) return (okName ? f.phone : f.name).focus();
  // shortcut: заявка никуда не уходит; для боевого сайта — fetch на сервер / Telegram-бот
  $("#callOk").hidden = false;
  f.querySelector("button").disabled = true;
});

/* ---------- меню на телефоне ---------- */
$("#burger").addEventListener("click", e => {
  const open = $("#nav").classList.toggle("open");
  e.currentTarget.setAttribute("aria-expanded", open);
});
$("#nav").addEventListener("click", e => { if (e.target.tagName === "A") { $("#nav").classList.remove("open"); $("#burger").setAttribute("aria-expanded", false); } });

sizeProjects();
document.fonts?.ready.then(() => { sizeProjects(); onScroll(); });
frame();
