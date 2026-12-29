// Phone version: straight from your private GitHub repository.
const Source = (() => {
  const API = "https://api.github.com";
  const saved = JSON.parse(localStorage.getItem("quire.github") || "null");
  const versions = {};

  function setup(problem) {
    if (document.getElementById("setup")) return;
    const form = document.createElement("form");
    form.id = "setup";
    form.innerHTML = `<h2>Connect your library</h2><p role="alert"></p>
      <label>Repository <input name="repo" required autocapitalize="off" autocorrect="off"></label>
      <label>Access token <input name="token" type="password" required autocomplete="off"></label>
      <button>Connect</button>
      <p><small>Use a fine-grained token limited to that one repository, with Contents: Read and write
      (Read-only is enough if you never add books from here).
      It is stored only on this device.</small></p>`;
    form.querySelector("[role=alert]").textContent = problem || "";
    form.elements.repo.value = saved?.repo || self.QUIRE_REPO || "";
    form.onsubmit = (e) => {
      e.preventDefault();
      localStorage.setItem("quire.github", JSON.stringify(
        { repo: form.elements.repo.value.trim(), token: form.elements.token.value.trim() }));
      location.reload();
    };
    document.body.replaceChildren(form);
  }

  const call = (path, options = {}, accept = "application/vnd.github+json") =>
    fetch(`${API}/repos/${saved.repo}/contents/${path}`, {
      cache: "no-cache", ...options,
      headers: { Authorization: `Bearer ${saved.token}`, Accept: accept },
    });

  // Files waiting for the converter, including removal requests.
  async function inbox() {
    try {
      const res = await call("inbox");
      return res.ok ? await res.json() : [];
    } catch {
      return []; // offline
    }
  }

  async function write(method, path, body) {
    const res = await call(path, { method, body: JSON.stringify(body) });
    if (res.status === 403 || res.status === 404) {
      throw new Error("Your token cannot write. Give it Contents: Read and write, or disconnect in Settings and enter a new one.");
    }
    if (!res.ok) throw new Error(`GitHub error ${res.status}`);
  }

  const base64 = (file) => new Promise((done, failed) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result.slice(reader.result.indexOf(",") + 1));
    reader.onerror = () => failed(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });

  async function request(path) {
    if (!saved) { setup(); return new Promise(() => {}); }
    const res = await call(path, {}, "application/vnd.github.raw+json");
    if (res.status === 401 || res.status === 403) {
      setup("GitHub refused the token. Check that it has not expired.");
      throw new Error("Not authorised");
    }
    if (!res.ok) throw new Error(res.status === 404 ? "Not found in the repository." : `GitHub error ${res.status}`);
    return res;
  }

  // fresh: try the network first. Otherwise a saved copy is good enough.
  async function get(path, version, fresh) {
    const key = `${location.origin}/cache/${path}?v=${version || ""}`;
    const cache = await caches.open("quire-books");
    const hit = await cache.match(key);
    if (hit && !fresh) return hit;
    try {
      const res = await request(path);
      await cache.put(key, res.clone());
      return res;
    } catch (error) {
      if (hit) return hit; // offline
      throw error;
    }
  }

  const progress = (id) => JSON.parse(localStorage.getItem(`quire.at.${id}`) || "null");
  const version = async (id) => versions[id] ||= (await (await get(`books/${id}/book.json`, "", true)).json()).version;

  return {
    editable: false,
    async books() {
      if (!saved) { setup(); return new Promise(() => {}); }
      let res;
      try { res = await get("library.json", "", true); }
      catch (error) { setup(`Could not open the library. ${error.message}`); return []; }
      const library = await res.json();
      const waiting = await inbox();
      const removing = new Set(waiting.map((f) => f.name.replace(/^remove-/, "")));
      const added = waiting.filter((f) => !f.name.startsWith("remove-")).map((f) => ({
        id: f.sha, title: f.name.replace(/^\d+--/, "").replace(/\.(pdf|epub)$/i, ""),
        status: "queued", inbox: f.name, sha: f.sha,
      }));
      return [...added, ...library.map((b) =>
        ({ ...b, removing: removing.has(b.id), progress: progress(b.id) }))];
    },
    async upload(file) {
      if (!/\.(pdf|epub)$/i.test(file.name)) throw new Error(`${file.name} is not a PDF or EPUB`);
      if (file.size > 100 * 1024 * 1024) throw new Error(`${file.name} is over GitHub's 100 MB limit`);
      const name = `${Date.now()}--${file.name.replace(/[\/\\]/g, "-")}`;
      await write("PUT", `inbox/${encodeURIComponent(name)}`,
        { message: "Add a book", content: await base64(file) });
    },
    async remove(book) {
      if (book.inbox) {
        await write("DELETE", `inbox/${encodeURIComponent(book.inbox)}`, { message: "Cancel a book", sha: book.sha });
      } else {
        await write("PUT", `inbox/remove-${book.id}`, { message: "Remove a book", content: "" });
      }
    },
    async book(id) {
      const book = await (await get(`books/${id}/book.json`, "", true)).json();
      versions[id] = book.version;
      return { ...book, progress: progress(id) };
    },
    async section(id, n) {
      return (await get(`books/${id}/s/${n}.json`, await version(id))).json();
    },
    async asset(id, name) {
      const res = await get(`books/${id}/a/${name}`, await version(id));
      return URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: "image/jpeg" }));
    },
    async download(id, report) {
      const book = await this.book(id);
      const v = await version(id);
      const pictures = new Set(["cover.jpg"]);
      for (let n = 0; n < book.sections.length; n++) {
        const data = await this.section(id, n);
        for (const page of data.pages)
          for (const found of (page.html || "").matchAll(/src="assets\/([\w-]+\.jpg)"/g)) pictures.add(found[1]);
        report(Math.round((n / book.sections.length) * 30));
      }
      let done = 0;
      for (const name of pictures) {
        await get(`books/${id}/a/${name}`, v);
        report(30 + Math.round((++done / pictures.size) * 70));
      }
    },
    saveProgress: (id, value) => localStorage.setItem(`quire.at.${id}`, JSON.stringify(value)),
    forget() { localStorage.removeItem("quire.github"); caches.delete("quire-books").then(() => location.reload()); },
  };
})();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
