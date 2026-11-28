/* InfyStrat Letters bridge for the Letter Studio.
   Runs after the Studio script. It turns section 5 into "who signs" by role, hides the parts the server now owns
   (reference, signature image, typed signature, second signatory), and adds "Submit for signature".
   The browser only proposes a letter: the server checks it again, gives the reference and prints the PDF. */
(() => {
  "use strict";
  const cfg = window.__LETTERS__ || { roles: [] };
  const $ = (id) => document.getElementById(id);
  const PH_RE = /\[([^\[\]]+)\](?!\()/;
  const REF_NOTE = "Given when you submit";

  /* Fields still holding a [placeholder], in the order they appear on the form. Only fields that are in use count:
     the recipient's statement only with the sign-back box, the department name only for "Other". The server checks the same. */
  const LABELS = [
    ["deptCustom", "Department name"], ["rName", "Recipient name"], ["rTitle", "Recipient title"], ["rOrg", "Recipient organisation"],
    ["rAddr", "Recipient address"], ["subject", "Subject"], ["salutation", "Greeting"], ["body", "Letter text"], ["closing", "Closing"],
    ["acceptText", "Recipient's statement"], ["encl", "Enclosures"], ["cc", "Copy to"], ["sName", "Who signs"], ["sOrg", "Department or company line"],
  ];
  const PH_ALL = /\[([^\[\]]+)\](?!\()/g;
  const openFields = (l) => LABELS
    .filter(([k]) => (k !== "acceptText" || l.accept) && (k !== "deptCustom" || l.dept === "Other"))
    .map(([k, label]) => ({ k, label, n: (String(l[k] || "").match(PH_ALL) || []).length }))
    .filter((f) => f.n > 0);
  window.__LETTERS_OPEN__ = openFields;

  const set = (id, value) => {
    const e = $(id);
    if (!e) return;
    if (e.type === "checkbox") e.checked = !!value;
    else e.value = value;
    e.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const toast = (msg) => {
    $("toastMsg").textContent = msg;
    $("toastBtn").hidden = true;
    $("toast").hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => ($("toast").hidden = true), 5000);
  };
  const hideField = (id) => { const e = $(id); const f = e && e.closest(".f"); if (f) f.hidden = true; };

  /* Top bar: back to the list, and submit as the main action. */
  const acts = document.querySelector(".tb-actions");
  const back = document.createElement("a");
  back.href = "/";
  back.className = "btn";
  back.textContent = "All letters";
  back.style.textDecoration = "none";
  acts.prepend(back);
  const print = $("btnPrint");
  print.classList.remove("primary");
  print.textContent = "Print draft";
  const submit = document.createElement("button");
  submit.type = "button";
  submit.className = "btn primary";
  submit.id = "btnSubmit";
  submit.textContent = "Submit for signature";
  acts.append(submit);

  /* Reference: from the register, on submit. */
  const ref = $("ref");
  ref.readOnly = true;
  const refHelp = ref.parentElement.querySelector("small");
  if (refHelp) refHelp.textContent = "The next number in the department's series is given when you submit.";
  if (ref.value !== REF_NOTE) set("ref", REF_NOTE);

  /* Section 3: who gets the signed letter. Sign emails each of them the signed PDF once it is signed (as CC on the
     envelope); the creator always gets a copy too. Type a name or email to see people Letters knows, or type any address.
     The Studio has no such field, so the bridge keeps the list (in this browser, next to the Studio's autosave). */
  const LS_COPY = "infystrat-letters-copy-to";
  const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;
  const esc = (v) => String(v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const css = document.createElement("style");
  css.textContent =
    ".ix-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-height:40px;padding:5px 6px;border:1px solid var(--field-line,#D8DFEA);border-radius:6px;background:var(--field,#fff);position:relative;cursor:text}" +
    ".ix-chips:focus-within{border-color:var(--blue,#2256A2);box-shadow:0 0 0 3px rgba(34,86,162,.18)}" +
    ".ix-chip{display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:3px 4px 3px 9px;border-radius:999px;background:#EEF2F8;color:var(--navy,#002369);font-size:12.5px;line-height:1.3}" +
    ".ix-chip b{font-weight:600}.ix-chip span{color:var(--ink-soft,#556079);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".ix-chip button{border:0;background:transparent;color:var(--ink-soft,#556079);width:20px;height:20px;border-radius:50%;cursor:pointer;font-size:15px;line-height:1;padding:0}" +
    ".ix-chip button:hover{background:#D8DFEA;color:var(--ink,#16203A)}" +
    ".ix-chips input{flex:1 1 140px;min-width:120px;border:0!important;outline:0;box-shadow:none!important;padding:4px!important;background:transparent;font:inherit}" +
    ".ix-sugg{position:absolute;left:-1px;right:-1px;top:calc(100% + 4px);z-index:30;background:#fff;border:1px solid #D8DFEA;border-radius:8px;box-shadow:0 12px 32px rgba(0,35,105,.14);padding:4px;max-height:280px;overflow:auto}" +
    ".ix-sugg button{display:flex;flex-direction:column;align-items:flex-start;width:100%;text-align:left;border:0;background:transparent;border-radius:6px;padding:7px 9px;cursor:pointer;font:inherit;color:var(--ink,#16203A)}" +
    ".ix-sugg button[aria-selected=true],.ix-sugg button:hover{background:#EEF2F8}" +
    ".ix-sugg b{font-weight:600;font-size:13px}.ix-sugg span{font-size:12px;color:var(--ink-soft,#556079)}" +
    ".ix-sugg .ix-new b{color:var(--blue,#2256A2)}";
  document.head.append(css);

  const copyField = document.createElement("div");
  copyField.className = "f full";
  copyField.innerHTML = '<label for="ixCopyInput">Send the signed letter to</label>' +
    '<div class="ix-chips" id="ixChips"><input type="text" id="ixCopyInput" placeholder="Type a name or email" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="ixSugg">' +
    '<div class="ix-sugg" id="ixSugg" role="listbox" hidden></div></div>' +
    "<small>Optional. Once it is signed, InfyStrat Sign emails each person the signed PDF. You get a copy too.</small>";
  $("rAddr").closest(".f").after(copyField);
  const chipsBox = $("ixChips"), copyInput = $("ixCopyInput"), sugg = $("ixSugg");
  let copyTo = [];
  try { copyTo = JSON.parse(localStorage.getItem(LS_COPY) || "[]").filter((c) => c && EMAIL_RE.test(c.email)); } catch (e) { copyTo = []; }
  const saveCopies = () => { try { localStorage.setItem(LS_COPY, JSON.stringify(copyTo)); } catch (e) { /* storage blocked */ } };
  const drawChips = () => {
    chipsBox.querySelectorAll(".ix-chip").forEach((n) => n.remove());
    copyTo.forEach((c, i) => {
      const chip = document.createElement("span");
      chip.className = "ix-chip";
      chip.title = c.email;
      chip.innerHTML = (c.name ? "<b>" + esc(c.name) + "</b><span>" + esc(c.email) + "</span>" : "<b>" + esc(c.email) + "</b>") +
        '<button type="button" aria-label="Remove ' + esc(c.name || c.email) + '">×</button>';
      chip.querySelector("button").addEventListener("click", (e) => { e.stopPropagation(); copyTo.splice(i, 1); saveCopies(); drawChips(); copyInput.focus(); });
      chipsBox.insertBefore(chip, copyInput);
    });
  };
  const addCopy = (email, name) => {
    email = String(email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) { toast("That is not an email address. Pick someone from the list or type a full address."); return false; }
    if (copyTo.some((c) => c.email === email)) { toast(email + " is already on the list."); return false; }
    if (copyTo.length >= 10) { toast("Send the signed letter to at most 10 people."); return false; }
    copyTo.push({ email, name: String(name || "").trim() });
    saveCopies(); drawChips(); return true;
  };
  let hits = [], active = -1, seq = 0;
  const closeSugg = () => { sugg.hidden = true; copyInput.setAttribute("aria-expanded", "false"); active = -1; };
  const drawSugg = () => {
    const q = copyInput.value.trim();
    const rows = hits.filter((h) => !copyTo.some((c) => c.email === h.email));
    const typed = EMAIL_RE.test(q.toLowerCase()) && !rows.some((h) => h.email === q.toLowerCase()) && !copyTo.some((c) => c.email === q.toLowerCase());
    const items = rows.map((h) => ({ email: h.email, name: h.name, html: "<b>" + esc(h.name || h.email) + "</b><span>" + esc(h.name ? h.email + (h.note ? " · " + h.note : "") : h.note || "") + "</span>" }));
    if (typed) items.push({ email: q.toLowerCase(), name: "", cls: "ix-new", html: "<b>Add " + esc(q) + "</b><span>Someone outside the list</span>" });
    if (!items.length) {
      if (q.length >= 2) { sugg.innerHTML = '<div style="padding:8px 9px;font-size:12px;color:#556079">No one found. Type their full email address to add them.</div>'; sugg.hidden = false; copyInput.setAttribute("aria-expanded", "true"); }
      else closeSugg();
      return;
    }
    active = Math.min(Math.max(active, 0), items.length - 1);
    sugg.innerHTML = "";
    items.forEach((it, i) => {
      const btn = document.createElement("button");
      btn.type = "button"; btn.setAttribute("role", "option"); btn.setAttribute("aria-selected", String(i === active));
      if (it.cls) btn.className = it.cls;
      btn.innerHTML = it.html;
      btn.addEventListener("mousedown", (e) => e.preventDefault());
      btn.addEventListener("click", () => { if (addCopy(it.email, it.name)) { copyInput.value = ""; hits = []; closeSugg(); copyInput.focus(); } });
      sugg.append(btn);
    });
    sugg.hidden = false; copyInput.setAttribute("aria-expanded", "true");
  };
  const search = async () => {
    const q = copyInput.value.trim(), mine = ++seq;
    if (q.length < 2) { hits = []; drawSugg(); return; }
    try {
      const res = await fetch("/studio/people?q=" + encodeURIComponent(q), { credentials: "same-origin" });
      const out = res.ok ? await res.json() : [];
      if (mine === seq) { hits = Array.isArray(out) ? out : []; drawSugg(); }
    } catch (e) { if (mine === seq) { hits = []; drawSugg(); } }
  };
  let searchT;
  copyInput.addEventListener("input", (e) => { e.stopPropagation(); clearTimeout(searchT); searchT = setTimeout(search, 150); drawSugg(); });
  copyInput.addEventListener("keydown", (e) => {
    const opts = [...sugg.querySelectorAll("button")];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!opts.length) return;
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
      opts.forEach((o, i) => o.setAttribute("aria-selected", String(i === active)));
      opts[active].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" || e.key === "," || e.key === ";" || e.key === "Tab") {
      const v = copyInput.value.trim().replace(/[,;]$/, "");
      if (!v) return;
      if (e.key !== "Tab" || !sugg.hidden) e.preventDefault();
      if (!sugg.hidden && opts[active]) { opts[active].click(); return; }
      if (addCopy(v, "")) { copyInput.value = ""; hits = []; closeSugg(); }
    } else if (e.key === "Backspace" && !copyInput.value && copyTo.length) {
      copyTo.pop(); saveCopies(); drawChips();
    } else if (e.key === "Escape") closeSugg();
  });
  copyInput.addEventListener("blur", () => setTimeout(closeSugg, 120));
  chipsBox.addEventListener("click", (e) => { if (e.target === chipsBox) copyInput.focus(); });
  $("btnNew").addEventListener("click", () => { copyTo = []; saveCopies(); drawChips(); });
  drawChips();

  /* Section 5: the signer is the person who holds the chosen role. */
  const lock = document.querySelector(".lock");
  lock.innerHTML = "<span><b>Signed through InfyStrat Sign.</b> Pick the role that signs. When you submit, the letter is printed without the watermark and goes to that person to sign, with a one-time code sent to their email. Their name and title come from the role.</span>";
  ["signer", "sContact"].forEach(hideField);
  document.querySelectorAll('input[name="sigMode"]').forEach((r) => { const f = r.closest(".f"); if (f) f.hidden = true; });
  hideField("sigFile");
  $("sigImageWrap").hidden = true;
  hideField("two");
  document.querySelectorAll("[data-two]").forEach((n) => { n.hidden = true; n.removeAttribute("data-two"); });
  ["sName", "sTitle"].forEach((id) => ($(id).readOnly = true));

  const roleField = document.createElement("div");
  roleField.className = "f full";
  const usable = cfg.roles.filter((r) => r.holderName);
  roleField.innerHTML = '<label for="ixRole">Who signs</label><select id="ixRole"></select>' +
    (usable.length < cfg.roles.length ? "<small>Roles with no one assigned are not listed. An admin assigns people under Roles.</small>" : "");
  lock.closest(".f").after(roleField);
  const pick = $("ixRole");
  pick.innerHTML = '<option value="">Choose a role</option>' +
    usable.map((r) => '<option value="' + r.code + '">' + r.title.replace(/[&<>"]/g, "") + " · " + r.holderName.replace(/[&<>"]/g, "") + "</option>").join("");

  const current = () => window.InfyStratLetter.getLetter();
  const applyRole = () => {
    const r = usable.find((x) => x.code === pick.value);
    set("sName", r ? r.holderName : "[Choose who signs]");
    set("sTitle", r ? r.title : "[Title]");
  };
  const now = current();
  const match = usable.find((r) => r.holderName === now.sName && r.title === now.sTitle);
  pick.value = match ? match.code : "";
  applyRole();
  pick.addEventListener("change", applyRole);

  /* The Studio's own controls must not bring back what the server owns. */
  if (now.sigMode !== "line") document.querySelector('input[name="sigMode"][value="line"]').click();
  if (now.two) set("two", false);
  ["btnNew", "tplWrap", "drafts"].forEach((id) => $(id).addEventListener("click", () => setTimeout(() => {
    if ($("ref").value !== REF_NOTE) set("ref", REF_NOTE);
    applyRole();
  }, 0)));

  /* Show what is left and go to the first one. Replaces the Studio's own jump, which skipped some fields. */
  const goToOpen = (list) => {
    const f = list[0];
    toast("Still to fill: " + list.map((x) => x.label + (x.n > 1 ? " (" + x.n + ")" : "")).join(", ") + ".");
    const e = f.k === "sName" ? pick : $(f.k);
    const d = e && e.closest("details"); if (d) d.open = true;
    if (!e) return;
    e.focus();
    if (e.setSelectionRange && f.k !== "sName") { PH_ALL.lastIndex = 0; const m = PH_ALL.exec(e.value); if (m) e.setSelectionRange(m.index, m.index + m[0].length); }
    e.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  $("fillChip").addEventListener("click", (ev) => {
    ev.stopImmediatePropagation();
    const list = openFields(current());
    if (list.length) goToOpen(list); else toast("All fields are filled. You can submit.");
  }, true);

  /* Submit. */
  submit.addEventListener("click", async () => {
    const letter = current();
    if (!pick.value) { toast("Choose who signs, under step 5."); pick.focus(); return; }
    const open = openFields(letter);
    if (open.length) { goToOpen(open); return; }
    if (!String(letter.subject || "").trim()) { toast("Add a subject."); $("subject").focus(); return; }
    const pending = copyInput.value.trim();
    if (pending) {
      if (!addCopy(pending, "")) { copyInput.focus(); return; }
      copyInput.value = "";
    }
    letter.copyTo = copyTo.slice();
    submit.disabled = true;
    const label = submit.textContent;
    submit.textContent = "Preparing the PDF…";
    try {
      const res = await fetch("/studio/submit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role: pick.value, letter }),
        credentials: "same-origin",
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.id) throw new Error(out.error || "The letter could not be prepared. Try again.");
      try { localStorage.removeItem("infystrat-letter-current-v2"); localStorage.removeItem(LS_COPY); } catch (e) { /* storage blocked */ }
      location.href = "/letters/" + out.id;
    } catch (e) {
      toast(e.message);
      submit.disabled = false;
      submit.textContent = label;
    }
  });
})();
