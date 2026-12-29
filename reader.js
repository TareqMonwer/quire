const $ = (id) => document.getElementById(id);
const id = new URLSearchParams(location.search).get("book");
const fonts = {
  serif: '"Noto Serif", Charter, "Iowan Old Style", Georgia, serif',
  book: 'Palatino, "Book Antiqua", serif',
  sans: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  legible: "Verdana, Tahoma, sans-serif",
  mono: "ui-monospace, Menlo, Consolas, monospace",
};
const touch = matchMedia("(pointer: coarse)").matches;
const dark = matchMedia("(prefers-color-scheme: dark)").matches;
const settings = { font: touch ? "sans" : "serif", size: 19, leading: touch ? 1.65 : 1.7, width: 40,
                   theme: dark ? "black" : "light",
                   ...JSON.parse(localStorage.getItem("quire") || "{}") };
let book, index = 0, loading = 0, words = 0, title = "";

// A computer gets its own layout: an icon rail instead of the bars.
const web = matchMedia("(min-width: 56rem) and (pointer: fine)").matches;
if (web) {
  document.documentElement.classList.add("web");
  if (!settings.web) Object.assign(settings, { web: true, font: "serif", size: 20, leading: 1.75, width: 66 });
}

// Settings
function applySettings() {
  const s = document.documentElement.style;
  s.setProperty("--font", fonts[settings.font]);
  s.setProperty("--size", `${settings.size}px`);
  s.setProperty("--leading", settings.leading);
  s.setProperty("--width", `${settings.width}rem`);
  document.documentElement.dataset.theme = settings.theme;
  localStorage.setItem("quire", JSON.stringify(settings));
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) document.head.append(meta = Object.assign(document.createElement("meta"), { name: "theme-color" }));
  meta.content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
}
if (web) buildWeb();
for (const input of document.querySelectorAll("input[data-setting], select[data-setting]")) {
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

function buildWeb() {
  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const button = (node, label, d) => {
    node.innerHTML = icon(d);
    node.title = node.ariaLabel = label;
    return node;
  };
  const rail = (where, ...nodes) => {
    const nav = document.createElement("nav");
    nav.className = `rail ${where} chrome`;
    nav.append(...nodes);
    document.body.append(nav);
  };
  const search = button(document.createElement("button"), "Search in this book", "M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5");
  search.onclick = () => { closePanels(); $("tocButton").click(); showTab("Search"); };
  const up = button(document.createElement("button"), "Back to top", "M12 20V5M5 12l7-7 7 7");
  up.onclick = () => scrollTo({ top: 0, behavior: "smooth" });
  rail("upper",
    button($("tocButton"), "Contents", "M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1"),
    search,
    button($("bookmark"), "Bookmark this spot", "M6 4h12v16l-6-4-6 4z"));
  rail("lower", up,
    button($("original"), "Original page", "M6 3h8l4 4v14H6zM14 3v4h4"),
    button($("settingsButton"), "Reading settings", "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM10 3h4l.5 2.6 2 1.200 2.500-.9 2 3.500-2 1.700v1.800l2 1.700-2 3.500-2.500-.9-2 1.200-.5 2.600h-4l-.5-2.600-2-1.200-2.500.9-2-3.500 2-1.700v-1.800L3 9.400l2-3.500 2.500.9 2-1.200z"),
    button(document.querySelector(".top a"), "Back to library", "M6 6l12 12M18 6L6 18"));

  const group = (name, key, options) => `<fieldset><legend>${name}</legend>${options.map(([label, value, sample]) =>
    `<div><button data-setting="${key}" data-value="${value}"><span>${sample}</span></button>${label}</div>`).join("")}</fieldset>`;
  const lines = (d) => icon(`M8 7h8M8 12h8M8 17h8${d}`);
  $("settings").innerHTML =
    group("Font size", "size", [["Small", 18, "Aa"], ["Medium", 20, "Aa"], ["Large", 24, "Aa"]]) +
    group("Color mode", "theme", [["Light", "light", "Aa"], ["Sepia", "sepia", "Aa"], ["Dark", "dark", "Aa"]]) +
    group("Reader width", "width", [["Small", 40, lines("M2 9l3 3-3 3M22 9l-3 3 3 3")], ["Medium", 52, lines("")],
      ["Large", 66, lines("M5 9l-3 3 3 3M19 9l3 3-3 3")]]) +
    group("Font family", "font", [["Serif", "serif", "a"], ["Sans-Serif", "sans", "a"], ["Legible", "legible", "a"]]);
  const choices = [...$("settings").querySelectorAll("button")];
  const mark = () => {
    for (const choice of choices)
      choice.ariaPressed = String(settings[choice.dataset.setting]) === choice.dataset.value;
  };
  for (const choice of choices) {
    choice.onclick = () => {
      const at = ratio(), { setting, value } = choice.dataset;
      settings[setting] = Number(value) || value;
      applySettings();
      scrollToRatio(at);
      mark();
    };
  }
  mark();

  const chapters = document.createElement("nav");
  chapters.id = "chapnav";
  $("text").after(chapters);
}

// Previous and next chapter links under the text (computer layout)
function linkChapters() {
  if (!web) return;
  $("chapnav").replaceChildren(...[["Previous chapter", index - 1], ["Next chapter", index + 1]].map(([label, to]) => {
    const side = document.createElement("div");
    const part = book.sections[to];
    if (!part) return side;
    const small = document.createElement("small");
    small.textContent = label;
    const open = document.createElement("button");
    open.textContent = part.title;
    open.onclick = () => go(to);
    side.append(small, open);
    return side;
  }));
}

// Controls: a tap on the text shows or hides them
function setChrome(visible) {
  document.body.classList.toggle("bare", !visible);
  if (!visible) closePanels();
}
function closePanels() {
  $("toc").hidden = $("settings").hidden = true;
  $("settingsButton").ariaExpanded = "false";
}
function toggle(panel) {
  const open = $(panel).hidden;
  closePanels();
  $(panel).hidden = !open;
  $("settingsButton").ariaExpanded = String(!$("settings").hidden);
}
if (touch) setChrome(false); // open straight into the text
$("tocButton").onclick = () => {
  toggle("toc");
  if ($("toc").hidden) return;
  updateProgress();
  showTab("Contents");
  $("chapters").querySelector(".current")?.scrollIntoView({ block: "center" });
};
$("tocClose").onclick = closePanels;
$("settingsButton").onclick = () => toggle("settings");
// A row of the printed contents jumps to the page it names.
async function goToPage(page) {
  const to = book.sections.findIndex((s) => page >= s.start && page <= s.end);
  if (to < 0) return;
  await go(to);
  $("text").querySelector(`[data-page="${page}"]`)?.scrollIntoView();
}
document.addEventListener("click", (e) => {
  const row = e.target.closest("#text a[data-go]");
  if (row) {
    e.preventDefault();
    if (!String(getSelection())) goToPage(Number(row.dataset.go));
    return;
  }
  const picture = e.target.closest("#text img");
  if (picture) return enlarge(picture.src);
  const marked = e.target.closest("mark");
  if (marked) return offerRemoval(Number(marked.dataset.hl), marked);
  if (e.target.closest(".chrome, .panel, .sheet, a, button, dialog, pre, .codebox")) return;
  if (String(getSelection())) return; // selecting text is not a tap
  if (!$("toc").hidden || !$("settings").hidden) return closePanels();
  if (!web) setChrome(document.body.classList.contains("bare"));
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
  if (!book) return;
  Source.saveProgress(id, { section: index, ratio: Math.min(1, Math.max(0, ratio())), percent: percent(), at: Date.now() });
}

function percent() {
  const part = book.sections[index];
  const read = part.start - 1 + Math.min(1, Math.max(0, ratio())) * (part.end - part.start + 1);
  return Math.round((read / book.pages) * 100);
}
function updateProgress() {
  $("bookProgress").value = percent();
  $("percent").textContent = `${percent()}%`;
}
addEventListener("scroll", () => { showWhere(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 600); });

function showWhere() {
  if (!book) return;
  const minutes = Math.ceil((words * (1 - Math.min(1, Math.max(0, ratio())))) / 230);
  $("where").textContent = `${title} · ${minutes} min left`;
}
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
  decorateCode();
  words = article.textContent.split(/\s+/).length;
  paintHighlights();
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
  } else if (a.tagName === "TABLE" && a.rows[0]?.cells.length === b.rows[0]?.cells.length) {
    const rows = [...b.rows];
    if (rows[0].textContent === a.rows[0].textContent) rows.shift(); // repeated header
    a.tBodies[0].append(...rows);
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
    if (ticket === loading) {
      loading = 0;
      $(web ? "chapnav" : "where").textContent = `Could not load: ${error.message}`;
    }
    return;
  }
  if (ticket !== loading) return;
  index = to;
  const { waiting, images } = render(data);
  closePanels();
  title = data.title;
  showWhere();
  linkChapters();
  $("prev").disabled = to === 0;
  $("next").disabled = to === book.sections.length - 1;
  for (const [i, button] of [...$("chapters").children].entries()) button.classList.toggle("current", i === to);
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
  enlarge(Source.original(id, current ? current.dataset.page : book.sections[index].start));
};

// Full-screen pictures
function enlarge(src) {
  $("viewerImage").src = src;
  $("viewerImage").classList.remove("zoomed");
  $("viewer").showModal();
}
$("viewerImage").onclick = () => $("viewerImage").classList.toggle("zoomed");

// Highlights: stored on this device as character positions within a section
const hlKey = `quire.hl.${id}`;
const highlights = () => JSON.parse(localStorage.getItem(hlKey) || "[]");
const storeHighlights = (list) => localStorage.setItem(hlKey, JSON.stringify(list));
let pending = null, removing = null;

function paintHighlights() {
  for (const old of $("text").querySelectorAll("mark")) old.replaceWith(...old.childNodes);
  $("text").normalize();
  highlights().forEach((h, n) => {
    if (h.section !== index) return;
    const [start, end] = locate(h);
    const walker = document.createTreeWalker($("text"), NodeFilter.SHOW_TEXT);
    const hits = [];
    for (let node, at = 0; (node = walker.nextNode()); at += node.length) {
      const from = Math.max(0, start - at), to = Math.min(node.length, end - at);
      if (from < to) hits.push([node, from, to]);
    }
    for (const [node, from, to] of hits) {
      const range = document.createRange();
      range.setStart(node, from);
      range.setEnd(node, to);
      const mark = document.createElement("mark");
      mark.dataset.hl = n;
      range.surroundContents(mark);
    }
  });
}

// Reconverting a book can shift positions, so fall back to the nearest copy of the text.
function locate({ start, end, text }) {
  const all = $("text").textContent;
  if (all.slice(start, end).trim().slice(0, 300) === text) return [start, end];
  let best = -1;
  for (let at = all.indexOf(text); at >= 0; at = all.indexOf(text, at + 1)) {
    if (best < 0 || Math.abs(at - start) < Math.abs(best - start)) best = at;
  }
  return best < 0 ? [start, end] : [best, best + end - start];
}

function offset(node, at) {
  const range = document.createRange();
  range.selectNodeContents($("text"));
  range.setEnd(node, at);
  return range.toString().length;
}

document.addEventListener("selectionchange", () => {
  const selection = getSelection();
  if (selection.isCollapsed || !selection.rangeCount) {
    if (!removing) $("mark").hidden = true;
    return;
  }
  const range = selection.getRangeAt(0);
  if (!$("text").contains(range.commonAncestorContainer) || !range.toString().trim()) return;
  removing = null;
  pending = { section: index, start: offset(range.startContainer, range.startOffset),
              end: offset(range.endContainer, range.endOffset), text: range.toString().trim().slice(0, 300) };
  $("mark").textContent = "Highlight";
  $("mark").hidden = false;
});

function offerRemoval(n) {
  removing = n;
  $("mark").textContent = "Remove highlight";
  $("mark").hidden = false;
  setTimeout(() => { removing = null; $("mark").hidden = true; }, 4000);
}
$("mark").onpointerdown = (e) => e.preventDefault(); // keep the selection
$("mark").onclick = (e) => {
  e.stopPropagation();
  const list = highlights();
  if (removing !== null) list.splice(removing, 1);
  else if (pending) list.push(pending);
  storeHighlights(list);
  removing = pending = null;
  getSelection().removeAllRanges();
  $("mark").hidden = true;
  paintHighlights();
};

function showTab(name) {
  $("tabContents").classList.toggle("on", name === "Contents");
  $("tabHighlights").classList.toggle("on", name === "Highlights");
  $("tabSearch").classList.toggle("on", name === "Search");
  $("chapters").hidden = name !== "Contents";
  $("highlights").hidden = name !== "Highlights";
  $("find").hidden = name !== "Search";
  if (name === "Search") $("findText").focus();
  if (name !== "Highlights") return;
  const rows = highlights().sort((a, b) => a.section - b.section || a.start - b.start).map((h) => {
    const row = document.createElement("button");
    const where = document.createElement("small");
    where.textContent = book.sections[h.section]?.title || "";
    row.append(h.text, where);
    row.onclick = async () => {
      await go(h.section);
      closePanels();
      [...$("text").querySelectorAll("mark")].find((m) => h.text.startsWith(m.textContent.trim()))
        ?.scrollIntoView({ block: "center" });
    };
    return row;
  });
  const marks = bookmarks().map((b, n) => {
    const row = document.createElement("div");
    row.className = "saved";
    const open = document.createElement("button");
    open.textContent = `★ ${b.text}`;
    open.onclick = async () => { await go(b.section, b.ratio); closePanels(); };
    const remove = document.createElement("button");
    remove.textContent = "✕";
    remove.ariaLabel = "Remove bookmark";
    remove.onclick = () => {
      localStorage.setItem(bmKey, JSON.stringify(bookmarks().filter((_, i) => i !== n)));
      showTab("Highlights");
    };
    row.append(open, remove);
    return row;
  });
  rows.unshift(...marks);
  $("highlights").replaceChildren(...(rows.length ? rows : ["Select text to highlight it, or tap ☆ to bookmark a spot."]));
}

// Bookmarks
const bmKey = `quire.bm.${id}`;
const bookmarks = () => JSON.parse(localStorage.getItem(bmKey) || "[]");
$("bookmark").onclick = () => {
  if (!book) return;
  localStorage.setItem(bmKey, JSON.stringify([...bookmarks(),
    { section: index, ratio: ratio(), text: `${title} · ${percent()}%` }]));
  if (web) {
    $("bookmark").classList.add("done");
    setTimeout(() => $("bookmark").classList.remove("done"), 1200);
    return;
  }
  $("bookmark").textContent = "★";
  setTimeout(() => { $("bookmark").textContent = "☆"; }, 1200);
};

// Search inside the book
const blocksOf = (root) => [...root.querySelectorAll("p, li, pre, h2, h3, h4, td, th, dt, dd")]
  .filter((node) => !node.querySelector("p, li, pre"));
const occurrences = (text, query) => text.toLowerCase().split(query).length - 1;
let searching = 0;

$("findForm").onsubmit = async (e) => {
  e.preventDefault();
  const query = $("findText").value.trim().toLowerCase();
  const ticket = ++searching;
  const results = $("results");
  results.replaceChildren();
  const status = document.createElement("p");
  results.append(status);
  let found = 0;
  for (let n = 0; n < book.sections.length && found < 100 && ticket === searching; n++) {
    status.textContent = `Searching ${n + 1} of ${book.sections.length}… ${found} found`;
    let data;
    try { data = await Source.section(id, n); } catch { continue; }
    const holder = document.createElement("template");
    holder.innerHTML = data.pages.map((p) => (p.html || "").replaceAll('src="assets/', 'data-asset="')).join("");
    let nth = 0;
    for (const block of blocksOf(holder.content)) {
      const text = block.textContent;
      const count = occurrences(text, query);
      if (!count) continue;
      const at = text.toLowerCase().indexOf(query);
      const row = document.createElement("button");
      const where = document.createElement("small");
      where.textContent = data.title;
      row.append(`…${text.slice(Math.max(0, at - 50), at + query.length + 70)}…`, where);
      const wanted = nth;
      row.onclick = () => showMatch(n, query, wanted);
      results.append(row);
      nth += count;
      if (++found >= 100) break;
    }
  }
  if (ticket === searching) status.textContent = found ? `${found}${found >= 100 ? "+" : ""} matches` : "No matches.";
};

async function showMatch(section, query, wanted) {
  await go(section);
  closePanels();
  let seen = 0;
  for (const block of blocksOf($("text"))) {
    seen += occurrences(block.textContent, query);
    if (seen > wanted) {
      block.scrollIntoView({ block: "center" });
      block.classList.add("found");
      setTimeout(() => block.classList.remove("found"), 2500);
      return;
    }
  }
}

// Code listings: colour, copy and wrap
const TOKENS = new RegExp([
  /(?<comment>(?<![^\s])#(?![!\[{]).*|(?<![:\w])\/\/.*|\/\*[\s\S]*?\*\/)/,
  /(?<string>"(?:\\.|[^"\\\n])*"|(?<![A-Za-z])'(?:\\.|[^'\\\n])*')/,
  /(?<number>\b\d+(?:\.\d+)?\b)/,
  /(?<keyword>\b(?:abstract|and|as|async|await|break|case|catch|class|const|continue|def|default|del|do|elif|else|enum|except|export|extends|False|false|finally|fn|for|from|func|function|if|implements|import|in|interface|is|lambda|let|match|namespace|new|nil|None|not|null|or|package|pass|private|protected|public|raise|return|select|self|static|struct|switch|this|throw|True|true|try|type|using|var|void|while|with|yield|FROM|RUN|COPY|CMD|EXPOSE|WORKDIR|ENTRYPOINT|ENV|SELECT|WHERE|INSERT|UPDATE|DELETE|CREATE|TABLE|JOIN)\b)/,
].map((r) => r.source).join("|"), "g");

function decorateCode() {
  for (const pre of $("text").querySelectorAll("pre")) {
    const code = pre.querySelector("code") || pre;
    const source = code.textContent;
    const parts = [];
    let last = 0;
    for (const match of source.matchAll(TOKENS)) {
      const span = document.createElement("span");
      span.className = `t-${Object.keys(match.groups).find((k) => match.groups[k] !== undefined)}`;
      span.textContent = match[0];
      parts.push(source.slice(last, match.index), span);
      last = match.index + match[0].length;
    }
    code.replaceChildren(...parts, source.slice(last));
    const box = document.createElement("div");
    box.className = "codebox";
    const tools = document.createElement("div");
    tools.className = "codetools";
    // Labels come from CSS, so they never count as book text for highlights or search.
    const wrap = document.createElement("button");
    wrap.className = "wrap";
    wrap.ariaLabel = "Wrap long lines";
    wrap.onclick = () => box.classList.toggle("wrapped");
    const copy = document.createElement("button");
    copy.className = "copy";
    copy.ariaLabel = "Copy code";
    copy.onclick = async () => {
      await navigator.clipboard.writeText(source);
      copy.classList.add("done");
      setTimeout(() => copy.classList.remove("done"), 1500);
    };
    tools.append(wrap, copy);
    pre.replaceWith(box);
    box.append(tools, pre);
  }
}

// Swipe left or right to change chapter
let swipe = null;
$("text").addEventListener("touchstart", (e) => {
  swipe = e.touches.length === 1 && !e.target.closest("pre, table") ? e.touches[0] : null;
}, { passive: true });
$("text").addEventListener("touchend", (e) => {
  if (!swipe || String(getSelection())) return;
  const dx = e.changedTouches[0].clientX - swipe.clientX, dy = e.changedTouches[0].clientY - swipe.clientY;
  if (Math.abs(dx) > 90 && Math.abs(dx) > Math.abs(dy) * 2.5) go(index + (dx < 0 ? 1 : -1));
}, { passive: true });
$("tabSearch").onclick = () => showTab("Search");
$("tabContents").onclick = () => showTab("Contents");
$("tabHighlights").onclick = () => showTab("Highlights");

$("original").hidden = true;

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
  $("original").hidden = !Source.editable || book.format === "epub";
  document.title = `${book.title} · Quire`;
  $("booktitle").textContent = $("tocTitle").textContent = book.title;
  $("chapters").replaceChildren(...book.sections.map((s, i) => {
    const b = document.createElement("button");
    b.textContent = s.title;
    b.className = `level${s.level}`;
    b.onclick = () => go(i);
    return b;
  }));
  const asked = new URLSearchParams(location.search).get("section");
  if (asked !== null) return go(Number(asked));
  go(book.progress?.section ?? 0, book.progress?.ratio ?? 0);
}
start();
