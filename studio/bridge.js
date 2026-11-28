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

  /* Section 3: the addressee's email. Sign emails them the signed letter once it is signed. The Studio itself has no
     such field, so the bridge keeps it (in this browser, next to the Studio's own autosave) and adds it on submit. */
  const LS_REMAIL = "infystrat-letters-recipient-email";
  const emailField = document.createElement("div");
  emailField.className = "f full";
  emailField.innerHTML = '<label for="ixEmail">Recipient email</label><input type="email" id="ixEmail" placeholder="Optional" autocomplete="off">' +
    "<small>Once the letter is signed, InfyStrat Sign emails them the signed PDF. You get a copy too.</small>";
  $("rAddr").closest(".f").after(emailField);
  const rEmail = $("ixEmail");
  try { rEmail.value = localStorage.getItem(LS_REMAIL) || ""; } catch (e) { /* storage blocked */ }
  rEmail.addEventListener("input", (e) => { e.stopPropagation(); try { localStorage.setItem(LS_REMAIL, rEmail.value.trim()); } catch (er) { /* storage blocked */ } });
  $("btnNew").addEventListener("click", () => { rEmail.value = ""; try { localStorage.removeItem(LS_REMAIL); } catch (e) { /* storage blocked */ } });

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

  /* Submit. */
  const TEXT = ["rName","rTitle","rOrg","rAddr","subject","salutation","body","closing","acceptText","sName","sTitle","sOrg","encl","cc"];
  submit.addEventListener("click", async () => {
    const letter = current();
    if (!pick.value) { toast("Choose who signs, under step 5."); pick.focus(); return; }
    const open = TEXT.filter((k) => (k !== "acceptText" || letter.accept) && PH_RE.test(String(letter[k] || "")));
    if (open.length) { toast("Fill in the highlighted fields first. Use the fields counter at the top to find them."); return; }
    if (!String(letter.subject || "").trim()) { toast("Add a subject."); $("subject").focus(); return; }
    letter.rEmail = rEmail.value.trim();
    if (letter.rEmail && !rEmail.checkValidity()) { toast("Check the recipient email."); rEmail.focus(); return; }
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
      try { localStorage.removeItem("infystrat-letter-current-v2"); localStorage.removeItem(LS_REMAIL); } catch (e) { /* storage blocked */ }
      location.href = "/letters/" + out.id;
    } catch (e) {
      toast(e.message);
      submit.disabled = false;
      submit.textContent = label;
    }
  });
})();
