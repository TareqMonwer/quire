const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const headers = { "X-Quire": "1" };
if (!Source.editable) {
  $("add").hidden = true;
  $("disconnect").hidden = false;
  $("disconnect").onclick = () => Source.forget();
}
let shown = "";

async function refresh() {
  const books = await Source.books();
  const snapshot = JSON.stringify(books);
  if (snapshot !== shown) {
    shown = snapshot;
    $("shelf").replaceChildren(...books.map(card));
    $("empty").hidden = books.length > 0;
    if (!Source.editable) $("empty").textContent = "No books yet. Add PDFs on your Mac and they will appear here.";
  }
  const problem = Source.publishError && await Source.publishError();
  if (problem) $("message").textContent = `Not sent to your phone: ${problem}`;
  const busy = books.some((b) => b.status === "queued" || b.status === "converting");
  clearTimeout(refresh.timer);
  refresh.timer = setTimeout(refresh, busy ? 1500 : 10000);
}

function card(book) {
  const href = `read.html?book=${book.id}`;
  const status =
    book.status === "ready" ? `${book.pages} pages` :
    book.status === "failed" ? `Failed: ${book.error}` :
    book.status === "queued" ? "Waiting to convert" :
    `Converting ${book.done} of ${book.pages}. You can start reading.`;
  const cover = el("a", { href, className: "cover" });
  if (book.done) {
    const image = el("img", { alt: "" });
    Source.asset(book.id, "cover.jpg").then((url) => { image.src = url; }).catch(() => image.remove());
    cover.append(image);
  }
  const remove = el("button", { className: "link", textContent: "Remove" });
  remove.onclick = async () => {
    if (!confirm(`Remove "${book.title}" from the library? Your original file is not touched.`)) return;
    await fetch(`api/books/${book.id}`, { method: "DELETE", headers });
    refresh();
  };
  const item = el("li", {}, cover,
    el("a", { href, className: "title", textContent: book.title }),
    el("small", { textContent: status }));
  if (book.status === "converting") item.append(el("progress", { max: book.pages, value: book.done }));
  if (Source.editable) item.append(remove);
  return item;
}

async function upload(files) {
  const failures = [];
  let n = 0;
  for (const file of files) {
    $("message").textContent = `Uploading ${++n} of ${files.length}: ${file.name}`;
    const body = new FormData();
    body.append("file", file);
    try {
      const res = await fetch("api/books", { method: "POST", headers, body });
      if (!res.ok) failures.push((await res.json()).detail);
    } catch {
      failures.push(`Could not upload ${file.name}`);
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
