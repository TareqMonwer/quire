const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const headers = { "X-Quire": "1" };
if (!Source.editable) {
  $("disconnect").hidden = false;
  $("disconnect").onclick = () => Source.forget();
}
let shown = "";
let all = [];

const settings = () => JSON.parse(localStorage.getItem("quire") || "{}");
const theme = settings().theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "black" : "light");
document.documentElement.dataset.theme = $("theme").value = theme;
$("theme").onchange = () => {
  document.documentElement.dataset.theme = $("theme").value;
  localStorage.setItem("quire", JSON.stringify({ ...settings(), theme: $("theme").value }));
};

function search() {
  const words = $("query").value.trim().toLowerCase();
  $("matches").replaceChildren(...all.filter((b) => words && b.title.toLowerCase().includes(words))
    .map((b) => el("li", {}, el("a", { href: `read.html?book=${b.id}`, textContent: b.title }))));
}
$("query").oninput = search;

function showSaved() {
  const rows = [];
  for (const book of all) {
    for (const [kind, label] of [["hl", "Highlight"], ["bm", "Bookmark"]]) {
      for (const item of JSON.parse(localStorage.getItem(`quire.${kind}.${book.id}`) || "[]")) {
        rows.push(el("li", {}, el("a", { href: `read.html?book=${book.id}&section=${item.section}` },
          item.text, el("small", { textContent: `${label} · ${book.title}` }))));
      }
    }
  }
  $("savedList").replaceChildren(...(rows.length ? rows : [el("li", { textContent: "Nothing saved yet." })]));
}

for (const tab of document.querySelectorAll("[data-tab]")) {
  tab.onclick = () => {
    for (const other of document.querySelectorAll("[data-tab]")) other.classList.toggle("on", other === tab);
    for (const view of document.querySelectorAll("[data-view]")) view.hidden = view.dataset.view !== tab.dataset.tab;
    if (tab.dataset.tab === "saved") showSaved();
  };
}

async function refresh() {
  const books = await Source.books();
  const snapshot = JSON.stringify(books);
  if (snapshot !== shown) {
    shown = snapshot;
    $("shelf").replaceChildren(...books.map(card));
    $("empty").hidden = books.length > 0;
    showRecent(books);
    all = books;
    search();
    if (!Source.editable) $("empty").textContent = "No books yet. Tap Add books to upload a PDF or EPUB.";
  }
  const problem = Source.publishError && await Source.publishError();
  if (problem) $("message").textContent = `Not sent to your phone: ${problem}`;
  const busy = books.some((b) => b.status === "queued" || b.status === "converting");
  clearTimeout(refresh.timer);
  // The phone asks GitHub, which limits how often; its conversions take minutes anyway.
  const pause = Source.editable ? (busy ? 1500 : 10000) : (busy ? 15000 : 60000);
  refresh.timer = setTimeout(refresh, pause);
}

function ago(time) {
  const minutes = Math.round((Date.now() - time) / 60000);
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (minutes < 60) return format.format(-minutes, "minute");
  if (minutes < 1440) return format.format(-Math.round(minutes / 60), "hour");
  return format.format(-Math.round(minutes / 1440), "day");
}

function showRecent(books) {
  const [last] = books.filter((b) => b.progress?.at).sort((a, b) => b.progress.at - a.progress.at);
  $("recent").hidden = !last;
  if (!last) return;
  const image = el("img", { alt: "" });
  Source.asset(last.id, "cover.jpg").then((url) => { image.src = url; }).catch(() => image.remove());
  const ring = el("span", { className: "ring", title: `${last.progress.percent}% read` });
  ring.style.setProperty("--done", `${last.progress.percent}%`);
  $("recent").replaceChildren(el("h2", { textContent: "Continue reading" }),
    el("a", { href: `read.html?book=${last.id}` }, image,
      el("span", {}, el("strong", { textContent: last.title }),
        el("small", { textContent: `Viewed ${ago(last.progress.at)} · ${last.progress.percent}%` })),
      ring));
}

function card(book) {
  const href = `read.html?book=${book.id}`;
  const phone = !Source.editable;
  const status =
    book.removing ? "Removing…" :
    phone && book.status === "queued" ? "Converting on GitHub. This takes a few minutes." :
    book.status === "ready" ? (book.format === "epub" ? "EPUB" : `${book.pages} pages`) :
    book.status === "failed" ? `Failed: ${book.error}` :
    book.status === "queued" ? "Waiting to convert" :
    `Converting ${book.done} of ${book.pages}. You can start reading.`;
  const open = phone && book.status !== "ready" ? {} : { href }; // nothing to read yet
  const cover = el("a", { ...open, className: "cover" });
  if (book.done) {
    const image = el("img", { alt: "" });
    Source.asset(book.id, "cover.jpg").then((url) => { image.src = url; }).catch(() => image.remove());
    cover.append(image);
  }
  const remove = el("button", { className: "link", textContent: "Remove" });
  remove.onclick = async () => {
    if (!confirm(`Remove "${book.title}" from the library? Your original file is not touched.`)) return;
    try {
      if (phone) await Source.remove(book);
      else await fetch(`api/books/${book.id}`, { method: "DELETE", headers });
    } catch (error) {
      $("message").textContent = error.message;
    }
    refresh();
  };
  const item = el("li", {}, cover,
    el("a", { ...open, className: "title", textContent: book.title }),
    el("small", { textContent: status }));
  if (book.status === "converting") item.append(el("progress", { max: book.pages, value: book.done }));
  // On the phone, only books added there can be removed there.
  if (Source.editable || ((book.origin === "phone" || book.inbox) && !book.removing)) item.append(remove);
  if (Source.download && book.status === "ready") {
    const save = el("button", { className: "link", textContent: localStorage.getItem(`quire.saved.${book.id}`) ? "Saved offline" : "Download" });
    save.onclick = async () => {
      save.disabled = true;
      try {
        await Source.download(book.id, (done) => { save.textContent = `Downloading ${done}%`; });
        localStorage.setItem(`quire.saved.${book.id}`, "1");
        save.textContent = "Saved offline";
      } catch (error) {
        save.textContent = "Download failed, tap to retry";
      }
      save.disabled = false;
    };
    item.append(save);
  }
  return item;
}

async function upload(files) {
  const failures = [];
  let n = 0;
  for (const file of files) {
    $("message").textContent = `Uploading ${++n} of ${files.length}: ${file.name}`;
    try {
      if (Source.upload) {
        await Source.upload(file);
      } else {
        const body = new FormData();
        body.append("file", file);
        const res = await fetch("api/books", { method: "POST", headers, body });
        if (!res.ok) failures.push((await res.json()).detail);
      }
    } catch (error) {
      failures.push(Source.upload ? error.message : `Could not upload ${file.name}`);
    }
    refresh();
  }
  $("message").textContent = failures.join(". ");
}

$("files").onchange = (e) => { upload([...e.target.files]); e.target.value = ""; };
if (Source.editable) {
  addEventListener("dragover", (e) => e.preventDefault());
  addEventListener("drop", (e) => { e.preventDefault(); upload([...e.dataTransfer.files]); });
}
refresh();
