const $ = (id) => document.getElementById(id);
const id = new URLSearchParams(location.search).get("book");
const fonts = {
  serif: 'Charter, "Iowan Old Style", Georgia, serif',
  book: 'Palatino, "Book Antiqua", serif',
  sans: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  legible: "Verdana, Tahoma, sans-serif",
  mono: "ui-monospace, Menlo, Consolas, monospace",
};
const settings = { font: "serif", size: 19, leading: 1.7, width: 40, theme: "light",
                   ...JSON.parse(localStorage.getItem("quire") || "{}") };
let book, index = 0, loading = 0;

// Settings
function applySettings() {
  const s = document.documentElement.style;
  s.setProperty("--font", fonts[settings.font]);
  s.setProperty("--size", `${settings.size}px`);
  s.setProperty("--leading", settings.leading);
  s.setProperty("--width", `${settings.width}rem`);
  document.documentElement.dataset.theme = settings.theme;
  localStorage.setItem("quire", JSON.stringify(settings));
}
for (const input of document.querySelectorAll("[data-setting]")) {
  const key = input.dataset.setting;
  input.value = settings[key];
  input.oninput = () => {
    const at = ratio();
    settings[key] = input.value;
    applySettings();
    scrollToRatio(at);
  };
}
applySettings();

// Controls: a tap on the text shows or hides them
function setChrome(visible) {
  document.body.classList.toggle("bare", !visible);
  if (!visible) closePanels();
}
function closePanels() { $("toc").hidden = $("settings").hidden = true; }
function toggle(panel) {
  const open = $(panel).hidden;
  closePanels();
  $(panel).hidden = !open;
}
$("tocButton").onclick = () => toggle("toc");
$("settingsButton").onclick = () => toggle("settings");
document.addEventListener("click", (e) => {
  if (e.target.closest(".chrome, .panel, a, button, dialog, pre")) return;
  if (String(getSelection())) return; // selecting text is not a tap
  if (!$("toc").hidden || !$("settings").hidden) return closePanels();
  setChrome(document.body.classList.contains("bare"));
});
addEventListener("keydown", (e) => {
  if (e.target.matches("input, select") || $("viewer").open || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "ArrowRight") go(index + 1);
  if (e.key === "ArrowLeft") go(index - 1);
  if (e.key === "m") setChrome(document.body.classList.contains("bare"));
  if (e.key === "Escape") setChrome(true);
});

// Position
const ratio = () => scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
const scrollToRatio = (r) => scrollTo(0, r * (document.documentElement.scrollHeight - innerHeight));
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  if (loading) return;
  Source.saveProgress(id, { section: index, ratio: Math.min(1, ratio()) });
}
addEventListener("scroll", () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 600); });
addEventListener("pagehide", save);

// Content
function render(data) {
  const article = $("text");
  article.replaceChildren();
  let waiting = 0;
  for (const page of data.pages) {
    const holder = document.createElement("template");
    holder.innerHTML = page.html === null
      ? `<p class="pending">Page ${page.page} is still being converted…</p>`
      : page.html.replaceAll('src="assets/', 'data-asset="');
    if (page.html === null) waiting++;
    const first = holder.content.firstElementChild;
    if (first) first.dataset.page = page.page;
    stitch(article, holder.content);
    article.append(holder.content);
  }
  const images = [...article.querySelectorAll("img[data-asset]")].map(async (image) => {
    try {
      image.src = await Source.asset(id, image.dataset.asset);
    } catch {
      image.alt += " (not available offline)";
    }
  });
  return { waiting, images: Promise.all(images) };
}

// Join paragraphs, lists and code listings that the PDF split across pages.
function stitch(article, next) {
  const a = article.lastElementChild, b = next.firstElementChild;
  if (!a || !b || a.tagName !== b.tagName) return;
  if (a.tagName === "P" && !/[.!?:"”’)]\s*$/.test(a.textContent) && /^\s*[a-z]/.test(b.textContent)) {
    a.append(" ", ...b.childNodes);
  } else if (a.tagName === "PRE") {
    a.firstChild.append("\n" + b.textContent);
  } else if (a.tagName === "UL") {
    a.append(...b.childNodes);
  } else return;
  b.remove();
}

async function go(to, at = 0) {
  if (!book || to < 0 || to >= book.sections.length) return;
  save();
  const ticket = ++loading;
  let data;
  try {
    data = await Source.section(id, to);
  } catch (error) {
    if (ticket === loading) { loading = 0; $("where").textContent = `Could not load: ${error.message}`; }
    return;
  }
  if (ticket !== loading) return;
  index = to;
  const { waiting, images } = render(data);
  closePanels();
  $("where").textContent = `${data.title} · ${to + 1}/${book.sections.length}`;
  $("prev").disabled = to === 0;
  $("next").disabled = to === book.sections.length - 1;
  for (const [i, button] of [...$("toc").children].entries()) button.classList.toggle("current", i === to);
  scrollToRatio(at);
  // Pictures change the page height, so restore the position again once they arrive.
  if (at) await Promise.race([images, new Promise((done) => setTimeout(done, 4000))]);
  if (ticket !== loading) return;
  if (at) scrollToRatio(at);
  loading = 0;
  if (waiting) poll(to, waiting);
}

function poll(at, waiting) {
  setTimeout(async () => {
    if (index !== at || loading) return;
    const data = await Source.section(id, at);
    if (index !== at || loading) return;
    const left = data.pages.filter((p) => p.html === null).length;
    if (left < waiting) { const y = scrollY; render(data); scrollTo(0, y); }
    if (left) poll(at, left);
  }, 2000);
}

$("prev").onclick = () => go(index - 1);
$("next").onclick = () => go(index + 1);
$("original").onclick = () => {
  const marks = [...$("text").querySelectorAll("[data-page]")];
  const current = marks.filter((m) => m.getBoundingClientRect().top < innerHeight / 2).pop() || marks[0];
  $("viewerImage").src = Source.original(id, current ? current.dataset.page : book.sections[index].start);
  $("viewer").showModal();
};

$("original").hidden = !Source.editable;

async function start() {
  try {
    book = await Source.book(id);
  } catch (error) {
    $("text").textContent = error.message;
    return;
  }
  if (book.status === "failed") { $("text").textContent = `This book could not be converted: ${book.error}`; return; }
  if (!book.sections.length) {
    $("text").textContent = "Preparing this book…";
    return setTimeout(start, 1500);
  }
  document.title = `${book.title} · Quire`;
  $("booktitle").textContent = book.title;
  $("toc").replaceChildren(...book.sections.map((s, i) => {
    const b = document.createElement("button");
    b.textContent = s.title;
    b.className = `level${s.level}`;
    b.onclick = () => go(i);
    return b;
  }));
  go(book.progress?.section ?? 0, book.progress?.ratio ?? 0);
}
start();
