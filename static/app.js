(() => {
  const $ = (id) => document.getElementById(id);

  // ---------- theme
  const root = document.documentElement;
  function setTheme(t) {
    root.setAttribute("data-theme", t);
    $("theme").textContent = t === "dark" ? "Light" : "Dark";
    try { localStorage.setItem("theme", t); } catch (e) { /* storage may be unavailable */ }
  }
  let saved = null;
  try { saved = localStorage.getItem("theme"); } catch (e) { /* ignore */ }
  setTheme(saved || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"));
  $("theme").addEventListener("click", () => setTheme(root.getAttribute("data-theme") === "dark" ? "light" : "dark"));

  // ---------- small DOM helpers (all text goes through textContent, never innerHTML)
  function el(tag, text, cls) {
    const n = document.createElement(tag);
    if (text !== undefined && text !== null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  const fmt = (n) => Number(n).toLocaleString("en-US");

  // ---------- input
  function parseRepo(text) {
    let t = text.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\.git$/i, "");
    t = t.replace(/^github\.com\//i, "");
    const m = t.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/tree\/([A-Za-z0-9_./-]+))?\/?$/);
    if (!m) return null;
    return { repo: m[1] + "/" + m[2], ref: m[3] || "HEAD" };
  }

  let keyRequired = false;
  fetch("/api/health").then((r) => r.json()).then((h) => {
    keyRequired = !!h.access_key_required;
    $("keyrow").hidden = !keyRequired;
    try { $("key").value = sessionStorage.getItem("accessKey") || ""; } catch (e) { /* ignore */ }
  }).catch(() => {});

  // ---------- run
  let run = null;
  let descCells = {};
  $("form").addEventListener("submit", (e) => { e.preventDefault(); start(); });

  function showError(msg) {
    const p = $("formerr");
    p.textContent = msg;
    p.hidden = !msg;
  }

  function setStage(name) {
    let seen = false;
    document.querySelectorAll("#stages li").forEach((li) => {
      if (li.dataset.stage === name) { li.dataset.state = "active"; seen = true; }
      else li.dataset.state = seen ? "" : "done";
    });
  }

  async function start() {
    showError("");
    const parsed = parseRepo($("repo").value);
    if (!parsed) { showError("Enter a public repository as https://github.com/owner/name or owner/name."); return; }
    const headers = {};
    if (keyRequired) {
      const k = $("key").value;
      if (!k) { showError("Enter the access key."); return; }
      headers["x-access-key"] = k;
      try { sessionStorage.setItem("accessKey", k); } catch (e) { /* ignore */ }
    }
    run = { events: [], t0: performance.now(), result: null, served: null };
    $("go").disabled = true;
    $("results").hidden = true;
    $("progress").hidden = false;
    document.querySelectorAll("#stages li").forEach((li) => { li.dataset.state = ""; });
    $("status").textContent = "Starting...";
    const useAi = $("useai").checked;
    document.querySelectorAll("#stages li[data-ai]").forEach((li) => { li.hidden = !useAi; });
    $("overview").hidden = true;
    $("howbox").hidden = true;
    const url = "/api/analyze?repo=" + encodeURIComponent(parsed.repo) + "&ref=" + encodeURIComponent(parsed.ref) + (useAi ? "" : "&ai=0");
    try {
      const res = await fetch(url, { headers });
      if (!res.ok) {
        let msg = "Request failed (HTTP " + res.status + ").";
        try { msg = (await res.json()).message || msg; } catch (e) { /* ignore */ }
        throw new Error(msg);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          if (line.trim()) handle(JSON.parse(line));
        }
      }
    } catch (err) {
      showError(err.message || "Something went wrong.");
      $("status").textContent = "";
    } finally {
      $("go").disabled = false;
    }
  }

  function handle(ev) {
    run.events.push({ event: ev.event, server_t: ev.t, arrival: +((performance.now() - run.t0) / 1000).toFixed(2) });
    const s = $("status");
    switch (ev.event) {
      case "stage": setStage(ev.stage); s.textContent = ""; break;
      case "listed": s.textContent = fmt(ev.files_in_git) + " files in the git file list."; break;
      case "downloaded": s.textContent = "Archive downloaded (" + ev.zip_mb + " MB)."; break;
      case "reading_start": s.textContent = "Reading " + fmt(ev.source_files) + " source files."; break;
      case "progress": s.textContent = "Read " + fmt(ev.read) + " of " + fmt(ev.of) + " source files."; break;
      case "result": run.result = ev.result; render(ev.result); break;
      case "ai_progress": s.textContent = "Described " + fmt(ev.done) + " of " + fmt(ev.of) + " key files."; break;
      case "ai": run.ai = ev.ai; renderAI(ev.ai); break;
      case "ai_error": s.textContent = ev.message; break;
      case "error": showError(ev.message); s.textContent = ""; break;
      case "done": document.querySelectorAll("#stages li").forEach((li) => { li.dataset.state = "done"; }); s.textContent = "Done."; break;
      case "served": run.served = ev; updateDiag(); break;
      default: break;
    }
  }

  // ---------- results
  const STATUS = { 0: "not code", 1: "read", 2: "too large to read", 3: "not in archive", 4: "parse error", 5: "skipped (time budget)", 6: "symlink" };

  function stat(label, value) {
    const d = el("div");
    d.appendChild(el("dt", label));
    d.appendChild(el("dd", value));
    return d;
  }

  function bars(listEl, entries) {
    clear(listEl);
    const max = Math.max(1, ...entries.map((x) => x[1]));
    entries.forEach(([name, n]) => {
      const li = el("li");
      li.appendChild(el("span", name + "  (" + fmt(n) + ")", "mono small"));
      const track = el("div", null, "track");
      const fill = el("div", null, "fill");
      fill.style.width = Math.max(2, Math.round((n / max) * 100)) + "%";
      track.appendChild(fill);
      li.appendChild(track);
      listEl.appendChild(li);
    });
  }

  function render(r) {
    $("results").hidden = false;
    $("title").textContent = r.repo + (r.partial ? "  (partial analysis)" : "");
    $("commit").textContent = "commit " + r.commit;
    const read = (r.status_counts && r.status_counts.read) || 0;
    const stats = $("stats");
    clear(stats);
    stats.appendChild(stat("Files in git", fmt(r.paths.length)));
    stats.appendChild(stat("Source files read", fmt(read)));
    stats.appendChild(stat("Import links", fmt(r.edges.length)));
    stats.appendChild(stat("External packages", fmt(Object.keys(r.external).length)));
    stats.appendChild(stat("Languages", Object.entries(r.languages).map(([k, v]) => k + " " + fmt(v)).join(", ") || "none"));
    stats.appendChild(stat("Total time", r.timings.total_s + " s"));

    $("notesbox").hidden = !r.notes.length;
    const notes = $("notes");
    clear(notes);
    r.notes.forEach((n) => notes.appendChild(el("li", n)));

    const tb = document.querySelector("#keyfiles tbody");
    clear(tb);
    descCells = {};
    r.key_files.forEach((k) => {
      const tr = el("tr");
      tr.appendChild(el("td", k.path));
      tr.appendChild(el("td", k.reasons.join("; ")));
      const d = el("td", null);
      descCells[k.path] = d;
      tr.appendChild(d);
      tb.appendChild(tr);
    });

    bars($("external"), Object.entries(r.external).slice(0, 15));
    bars($("dirs"), r.top_dirs.slice(0, 15));

    const tm = document.querySelector("#timings tbody");
    clear(tm);
    Object.entries(r.timings).forEach(([k, v]) => {
      const tr = el("tr");
      tr.appendChild(el("td", k));
      tr.appendChild(el("td", String(v)));
      tm.appendChild(tr);
    });
    $("filter").value = "";
    renderFiles("");
    updateDiag();
  }

  function chips(parent, items) {
    if (!items || !items.length) return;
    const box = el("div", null, "chips");
    items.forEach((t) => box.appendChild(el("span", t, "chip")));
    parent.appendChild(box);
  }

  function renderAI(ai) {
    Object.entries(ai.files || {}).forEach(([path, f]) => {
      const cell = descCells[path];
      if (!cell) return;
      clear(cell);
      if (f.summary) cell.appendChild(el("p", f.summary, "desc"));
      cell.appendChild(el("span", f.role, "role"));
      chips(cell, f.key_names);
    });
    const ov = ai.overview;
    if (ov) {
      $("overview").hidden = false;
      $("purpose").textContent = ov.purpose || "";
      const comps = $("components");
      clear(comps);
      ov.components.forEach((c) => {
        const card = el("div", null, "card");
        card.appendChild(el("strong", c.name));
        if (c.description) card.appendChild(el("span", c.description));
        chips(card, c.paths);
        comps.appendChild(card);
      });
      $("starthere").hidden = !ov.start_here.length;
      const sl = $("startlist");
      clear(sl);
      ov.start_here.forEach((s) => {
        const li = el("li");
        li.appendChild(el("span", s.path, "chip"));
        if (s.reason) li.appendChild(el("span", "  " + s.reason));
        sl.appendChild(li);
      });
      const models = new Set(Object.values(ai.files || {}).map((f) => f.model));
      $("aiwho").textContent = "Written by " + ov.model + " (overview)" + (models.size ? " and " + Array.from(models).join(", ") + " (file descriptions)" : "") +
        ". Names and paths are checked against the code; the wording is written by an AI model and is not checked.";
    }
    // provenance and problems
    const tb = document.querySelector("#prov tbody");
    clear(tb);
    Object.entries((ai.provenance && ai.provenance.stages) || {}).forEach(([stage, s]) => {
      Object.entries(s.models).forEach(([model, m]) => {
        const tr = el("tr");
        [stage, model, fmt(m.requests), fmt(m.prompt_tokens) + " / " + fmt(m.completion_tokens), String(m.seconds)].forEach((t) => tr.appendChild(el("td", t)));
        tb.appendChild(tr);
      });
    });
    const notes = $("provnotes");
    clear(notes);
    Object.entries((ai.provenance && ai.provenance.stages) || {}).forEach(([stage, s]) => {
      Object.entries(s.fallbacks).forEach(([k, n]) => notes.appendChild(el("li", stage + ": " + k + " (" + n + "x)")));
    });
    (ai.errors || []).forEach((e) => notes.appendChild(el("li", "Problem: " + e)));
    $("howbox").hidden = false;
    updateDiag();
  }

  function renderFiles(q) {
    const r = run.result;
    const list = $("files");
    clear(list);
    const needle = q.trim().toLowerCase();
    let shown = 0, total = 0;
    for (let i = 0; i < r.paths.length; i++) {
      if (needle && r.paths[i].toLowerCase().indexOf(needle) < 0) continue;
      total++;
      if (shown < 200) {
        const st = r.status[i];
        list.appendChild(el("li", r.paths[i] + (st ? "   [" + STATUS[st] + "]" : "")));
        shown++;
      }
    }
    $("filecount").textContent = "Showing " + fmt(shown) + " of " + fmt(total) + " matching files.";
  }
  $("filter").addEventListener("input", (e) => { if (run && run.result) renderFiles(e.target.value); });

  // ---------- diagnostics: did progress arrive live or all at once?
  function verdict() {
    const ev = run.events.filter((e) => typeof e.server_t === "number");
    if (ev.length < 2) return "not enough events";
    const serverSpan = ev[ev.length - 1].server_t - ev[0].server_t;
    const arrivalSpan = ev[ev.length - 1].arrival - ev[0].arrival;
    if (serverSpan < 5) return "inconclusive (run shorter than 5 s)";
    return arrivalSpan < 0.3 * serverSpan ? "BUFFERED (events arrived bunched together)" : "LIVE (events arrived spread over time)";
  }
  function diagnostics() {
    const r = run.result;
    return {
      progress_delivery: verdict(),
      events: run.events,
      served: run.served,
      ai: run.ai && { provenance: run.ai.provenance, errors: run.ai.errors, timings: run.ai.timings,
        files_described: Object.keys(run.ai.files || {}).length, overview: !!run.ai.overview },
      result: r && { repo: r.repo, commit: r.commit, files_in_git: r.paths.length, edges: r.edges.length, partial: r.partial,
        status_counts: r.status_counts, notes: r.notes, timings: r.timings, meta: r.meta },
    };
  }
  function updateDiag() { if (run) $("diag").textContent = JSON.stringify(diagnostics(), null, 2); }
  $("copy").addEventListener("click", () => {
    if (!run) return;
    const text = JSON.stringify(diagnostics(), null, 2);
    navigator.clipboard.writeText(text).then(() => { $("copy").textContent = "Copied"; setTimeout(() => { $("copy").textContent = "Copy diagnostics"; }, 1500); });
  });
})();
