// Oberfläche der Trainer-App
import * as db from "./store.js";
import { state } from "./store.js";
import { PH, drawDiagram } from "./diagram.js";
import { WHEEL_VAR, WHEEL_MOT } from "./wissen.js";
import * as pdf from "./pdf.js";
import { generateSeries, themesFor, minutesBetween, splitMinutes, WDN } from "./plan.js";
import { generate, FOCUS } from "./gen.js";

const PLACE = { grass: "Rasen", hall: "Halle" };
const ST = { eingeteilt: "ok", angemeldet: "ok", Warteliste: "wait", abgesagt: "open" };
const WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"], MO = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const V = document.getElementById("view");

const okUrl = u => /^https?:\/\//i.test(String(u || ""));   // nur Web-Links, nie javascript: o. ä.
function esc(s) { return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"); }
function dparts(iso) { const d = new Date(iso + "T12:00:00"); return { wd: WD[d.getDay()], wdl: WDL[d.getDay()], ml: MOL[d.getMonth()], d: d.getDate(), m: MO[d.getMonth()], y: d.getFullYear(), full: WD[d.getDay()] + ", " + d.getDate() + ". " + MO[d.getMonth()] + " " + d.getFullYear() }; }
const mins = t => t.blocks.reduce((a, b) => a + b.min, 0);
const ex = id => state.exercises.find(e => e.id === id);
const activePlayers = () => state.players.filter(p => p.active !== false);
const attCount = t => Object.entries(state.attendance[t.id] || {}).filter(([pid, v]) => v && activePlayers().some(p => p.id === pid)).length;
// J+S-Coach: unsichtbarer Super-Admin – in jeder Mannschaft Admin-Rechte, taucht aber in keiner Liste auf.
const isCoach = () => state.role === "coach";
const isAdmin = () => state.role === "admin" || isCoach();
const canInvite = () => isAdmin();
const ROLE_NAME = { admin: "Admin", coach: "J+S-Coach", trainer: "Trainer/in" };
const crewPeople = () => state.people.filter(p => p.role !== "coach");   // Coach zählt nicht als Leiter/in

const WDL = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"], MOL = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
function inDays(iso) { const d = Math.round((new Date(iso + "T12:00:00") - new Date(db.today() + "T12:00:00")) / 864e5); return d === 0 ? " · heute" : d === 1 ? " · morgen" : d > 1 ? ` · in ${d} Tagen` : ""; }
// Kennzahlen auf der Startseite: Kinder, Anwesenheit der Saison, Trainer beim nächsten Training
function kpis(next) {
  const kids = activePlayers().length, s = statData("season");
  const t3 = next && crewOn() ? [crewYes(next), "Trainer am " + WD[new Date(next.date + "T12:00:00").getDay()]] : [state.tournaments.filter(u => u.date >= db.today() && u.status !== "abgesagt").length, "Turniere geplant"];
  return `<div class="kpis"><div class="tile"><b>${kids}</b><span>Kinder im Kader</span></div>
    <div class="tile"><b>${s.trs.length ? Math.round(s.avg * 100) + "%" : "–"}</b><span>Anwesenheit Saison</span></div>
    <div class="tile"><b>${t3[0]}</b><span>${t3[1]}</span></div></div>`;
}
function toast(msg, bad) {
  const el = document.getElementById("toast");
  el.textContent = msg; el.className = "toast show" + (bad ? " bad" : "");
  clearTimeout(toast.t); toast.t = setTimeout(() => el.className = "toast", 2600);
}
async function act(fn, ok) {
  try { await fn(); if (ok) toast(ok); }
  catch (e) { console.error(e); toast("Speichern hat nicht geklappt: " + (e.message || e) + ". Bitte Verbindung prüfen.", true); }
  render(true);
}


/* ================= PDF ================= */
const PDF_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 11v6M9 14l3 3 3-3"/></svg>';
async function makePdf(btn, job) {
  if (btn.disabled) return;
  const txt = btn.innerHTML; btn.disabled = true; btn.innerHTML = PDF_ICON + "PDF wird erstellt …";
  try { pdf.offer(await job()); }
  catch (e) { console.error(e); toast("PDF ging nicht: " + (e.message || e), true); }
  finally { btn.disabled = false; btn.innerHTML = txt; }
}

/* ================= Navigation ================= */
const NAV = [
  ["trainings", "Planung", '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'],
  ["uebungen", "Übungen", '<circle cx="12" cy="12" r="8"/><path d="M12 4l2.5 5h-5zM6 14l3-1.5M18 14l-3-1.5M9.5 19l1-4h3l1 4"/>'],
  ["kader", "Kader", '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c.8-3.4 3.2-5 6-5s5.2 1.6 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14c2.3.2 3.9 1.6 4.5 4"/>'],
  ["turniere", "Turniere", '<path d="M7 4h10v4a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 13v4M8 20h8"/>'],
  ["wissen", "Wissen", '<path d="M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h9"/>']
];
// J+S-Coach: schlanke App – Cockpit, Anwesenheit, Kader (keine Planung, Übungen, Turniere, Wissen)
const NAV_COACH = [
  ["cockpit", "Cockpit", '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'],
  ["anwesenheit", "Anwesenheit", '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M8.5 12l2.5 2.5 4.5-5"/>'],
  NAV.find(n => n[0] === "kader")];
const COACH_TABS = ["cockpit", "anwesenheit", "kader", "hilfe"];
const homeTab = () => isCoach() ? "cockpit" : "trainings";
let route = { tab: "trainings" }, navFor = null;
function go(r) { route = r; history.pushState(r, ""); render(); window.scrollTo({ top: 0 }); }
window.addEventListener("popstate", e => { route = e.state || { tab: "trainings" }; render(); });
const navEl = document.getElementById("nav");
function buildNav() {
  const k = isCoach() ? "coach" : "all"; if (navFor === k) return; navFor = k;
  navEl.innerHTML = (isCoach() ? NAV_COACH : NAV).map(([k, l, p]) => `<button data-tab="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>${l}</button>`).join("");
}
buildNav();
navEl.addEventListener("click", e => { const b = e.target.closest("button"); if (b) go({ tab: b.dataset.tab }); });

/* ================= Rahmen ================= */
function render(keepScroll) {
  const y = window.scrollY;
  const nav = document.querySelector(".nav"), top = document.querySelector(".top");
  document.getElementById("modeBadge").textContent = state.mode === "demo" ? "Demo" : !state.user || !state.role ? "" : (isCoach() ? "J+S-Coach" : isAdmin() ? "Admin" : "Trainer");
  document.getElementById("who").textContent = state.mode === "demo" ? "nur dieses Gerät" : (state.memberName || state.user?.email || "");
  const tn = document.getElementById("teamName");
  if (state.teams?.length > 1 && state.user) {
    const opt = t => `<option value="${esc(t.id)}" ${t.id === state.team.id ? "selected" : ""}>${esc(t.name)}</option>`;
    tn.innerHTML = `<select class="teamsel" aria-label="Mannschaft wechseln">${state.teams.length <= 5 ? state.teams.map(opt).join("") : teamGroups().map(([lv, l]) => `<optgroup label="${esc(LEVEL_NAME[lv] || lv)}">${l.map(opt).join("")}</optgroup>`).join("")}</select>`;
    tn.firstChild.onchange = e => { route = { tab: isCoach() ? (COACH_TABS.includes(route.tab) && route.tab !== "hilfe" ? route.tab : "anwesenheit") : "trainings" }; history.replaceState(route, ""); db.switchTeam(e.target.value); };
  } else tn.textContent = state.team.name;
  document.querySelector(".top .club")?.classList.toggle("multi", !!(state.teams?.length > 1 && state.user));
  if (!state.user) { nav.hidden = true; top.classList.add("bare"); viewLogin(); return; }
  if (state.recovery) { nav.hidden = true; viewSetPassword(); return; }
  if (state.mode === "cloud" && !state.role) { nav.hidden = true; viewNoAccess(); return; }
  nav.hidden = false; top.classList.remove("bare");
  buildNav();
  if (isCoach() && (route.training || route.exercise || !COACH_TABS.includes(route.tab))) route = { tab: "cockpit" };
  navEl.querySelectorAll("button").forEach(b => b.dataset.tab === route.tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  const T = { trainings: "Planung", uebungen: "Übungen", kader: "Kader", turniere: "Turniere", wissen: "Wissen", hilfe: "Hilfe", cockpit: "Cockpit", anwesenheit: "Anwesenheit" };
  document.getElementById("title").textContent = route.training ? (route.training.startsWith("tpl:") ? "Vorlage" : "Training") : route.exercise ? "Übung" : T[route.tab];
  document.body.dataset.view = route.training ? "training" : route.exercise ? "exercise" : route.tab;   // für das PC-Layout
  if (route.training) viewTraining(route.training);
  else if (route.exercise) viewExercise(route.exercise);
  else ({ trainings: viewDashboard, uebungen: viewLibrary, kader: viewKader, turniere: viewTurniere, wissen: viewWissen, hilfe: viewHilfe, cockpit: viewCockpit, anwesenheit: viewAnwesenheit })[route.tab]();
  const hb = document.getElementById("helpBtn");
  if (hb) { hb.hidden = false; hb.dataset.n = state.owner && state.fbOpen ? state.fbOpen : ""; hb.setAttribute("aria-label", "Hilfe und Feedback" + (hb.dataset.n ? ` (${hb.dataset.n} neue Vorschläge)` : "")); }
  if (keepScroll) window.scrollTo({ top: y });
}

/* ================= Login ================= */
let loginMode = "in";
function viewLogin() {
  document.getElementById("title").textContent = "Anmelden";
  const tabs = [["in", "Anmelden"], ["up", "Erstes Mal hier?"]];
  V.innerHTML = `
   <section class="card pad login">
     <div class="seg" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-lm="${k}" aria-selected="${loginMode === k}">${l}</button>`).join("")}</div>
     ${loginMode === "in" ? `<h2>Willkommen zurück</h2>` : loginMode === "up" ? `<h2>Konto erstellen</h2>
       <p class="small">Nimm die E-Mail, mit der du eingeladen wurdest, und wähle ein eigenes Passwort (mind. 8 Zeichen).</p>` : `<h2>Passwort vergessen</h2>
       <p class="small">Du bekommst ein Mail mit einem Link. Darüber legst du ein neues Passwort fest.</p>`}
     <form id="auth" class="stack">
       <label class="lbl" for="em">E-Mail</label><input id="em" type="email" autocomplete="email" required placeholder="name@beispiel.ch">
       ${loginMode !== "reset" ? `<label class="lbl" for="pw">Passwort</label>
       <input id="pw" type="password" minlength="8" required autocomplete="${loginMode === "up" ? "new-password" : "current-password"}">` : ""}
       ${loginMode === "up" ? `<label class="lbl" for="pw2">Passwort wiederholen</label><input id="pw2" type="password" minlength="8" required autocomplete="new-password">` : ""}
       <button class="btn">${loginMode === "in" ? "Anmelden" : loginMode === "up" ? "Konto erstellen" : "Link senden"}</button></form>
     <p class="small" id="loginMsg" aria-live="polite"></p>
     ${loginMode === "in" ? `<button class="linkbtn" data-lm="reset">Passwort vergessen?</button>` : loginMode === "reset" ? `<button class="linkbtn" data-lm="in">‹ Zurück zum Anmelden</button>` : ""}
   </section>`;
  V.querySelectorAll("[data-lm]").forEach(b => b.onclick = () => { loginMode = b.dataset.lm; viewLogin(); });
  V.querySelector("#auth").onsubmit = async e => {
    e.preventDefault();
    const em = V.querySelector("#em").value.trim().toLowerCase(), msg = V.querySelector("#loginMsg"), btn = e.target.querySelector(".btn");
    const pw = V.querySelector("#pw")?.value, pw2 = V.querySelector("#pw2")?.value;
    if (loginMode === "up" && pw !== pw2) { msg.textContent = "Die beiden Passwörter stimmen nicht überein."; return; }
    btn.disabled = true; msg.textContent = "Einen Moment …";
    try {
      if (loginMode === "in") await db.signInPassword(em, pw);
      else if (loginMode === "up") await db.signUpPassword(em, pw);
      else { await db.resetPassword(em); msg.innerHTML = `Mail an <b>${esc(em)}</b> gesendet. Link öffnen und dort ein neues Passwort festlegen (evtl. im Spam-Ordner).`; btn.disabled = false; }
    } catch (err) { msg.textContent = err.message || String(err); btn.disabled = false; }
  };
}
function viewSetPassword() {
  document.getElementById("title").textContent = "Neues Passwort";
  V.innerHTML = `<section class="card pad login"><h2>Neues Passwort festlegen</h2>
    <form id="np" class="stack"><label class="lbl" for="np1">Neues Passwort (mind. 8 Zeichen)</label><input id="np1" type="password" minlength="8" required autocomplete="new-password">
    <label class="lbl" for="np2">Wiederholen</label><input id="np2" type="password" minlength="8" required autocomplete="new-password">
    <button class="btn">Speichern</button></form><p class="small" id="npMsg"></p></section>`;
  V.querySelector("#np").onsubmit = async e => {
    e.preventDefault(); const a = V.querySelector("#np1").value, b = V.querySelector("#np2").value, msg = V.querySelector("#npMsg");
    if (a !== b) { msg.textContent = "Die beiden Passwörter stimmen nicht überein."; return; }
    try { await db.setPassword(a); toast("Passwort gespeichert"); } catch (err) { msg.textContent = err.message; }
  };
}
function viewNoAccess() {
  document.getElementById("title").textContent = "Kein Zugriff";
  V.innerHTML = `<section class="card pad login"><h2>Noch kein Zugriff</h2>
    <p>Du bist als <b>${esc(state.user.email)}</b> angemeldet, gehörst aber noch zu keiner Mannschaft. Bitte die Trainerin oder den Trainer, dich in der App unter «Kader → Trainerteam» mit genau dieser E-Mail einzuladen. Danach hier neu laden.</p>
    <div class="btnrow"><button class="btn" data-reload>Neu laden</button><button class="btn ghost" data-out>Abmelden</button></div></section>`;
  V.querySelector("[data-reload]").onclick = () => location.reload();
  V.querySelector("[data-out]").onclick = () => db.signOut();
}

/* ================= Planung ================= */
let filt = "all", showAll = false;
function viewDashboard() {
  const td = db.today();
  const list = state.trainings.filter(t => t.date >= td).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const tours = state.tournaments.filter(u => u.date >= td && u.status !== "abgesagt").sort((a, b) => a.date.localeCompare(b.date));
  const next = list[0], nt = tours[0];
  // Als Nächstes: was zuerst kommt, steht oben (Turnier vor Training am selben Tag)
  const tourFirst = !!nt && (!next || nt.date <= next.date);
  const items = [...(filt !== "tour" ? list.map(x => ({ k: "t", date: x.date, o: x })) : []), ...(filt !== "train" ? state.tournaments.filter(u => u.date >= td).map(x => ({ k: "u", date: x.date, o: x })) : [])]
    .sort((a, b) => a.date.localeCompare(b.date) || (a.k === "u" ? 1 : -1));
  const vis = showAll ? items : items.slice(0, 12);
  const past = state.trainings.filter(t => t.date < td).sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start));
  const n = next && dparts(next.date);
  const heroHtml = next ? `<button class="hero" data-open="${next.id}">
       <span class="k">${tourFirst ? "Nächstes Training" : "Als Nächstes · Training"}${inDays(next.date)}</span><span class="d">${n.wdl}<br>${n.d}. ${n.ml}</span>
       <span class="hchips"><span>${next.start}–${next.end}</span><span>${PLACE[next.place]}</span><span>${mins(next)} Min.</span>${next.thema ? `<span>${esc(next.thema)}</span>` : ""}</span>
       <span class="go">Training öffnen <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></button>` : `<p class="card pad empty">Noch keine kommenden Trainings. Unten bei «+ Trainings planen» legst du die ganze Serie auf einmal an.</p>`;
  const tourHtml = nt ? tourCard(nt, tourFirst) : "";
  V.innerHTML = `
   ${state.mode === "demo" ? `<p class="demo-note">${state.forced ? `Vorführ-Version mit Beispieldaten: Probier alles aus, nichts davon landet in der echten Datenbank. Die Kinder-Namen sind erfunden. <a href="${location.origin + location.pathname}" class="demolink">Zur echten App mit Login →</a>` : "Demo-Modus: Die Daten bleiben nur auf diesem Gerät. Sobald die Datenbank verbunden ist, sehen alle Trainer denselben Stand."}</p>` : ""}
   ${tourFirst ? tourHtml + heroHtml : heroHtml + tourHtml}
   ${kpis(next)}
   <div class="sec-head"><h2>Termine</h2><span class="note">${list.length} Trainings · ${tours.length} Turniere</span></div>
   <div class="dtools"><button class="btn ghost pdfbtn" data-planpdf>${PDF_ICON}Trainingsplan als PDF</button></div>
   <div class="chips" role="group" aria-label="Filter">
     ${[["all", "Alles"], ["train", "Trainings"], ["tour", "Turniere"]].map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${filt === k}">${l}</button>`).join("")}</div>
   <div class="card list">${vis.map(it => it.k === "t" ? rowT(it.o) : rowU(it.o)).join("") || '<p class="empty">Nichts geplant.</p>'}</div>
   ${items.length > 12 ? `<button class="btn ghost" data-more>${showAll ? "Weniger anzeigen" : "Alle " + items.length + " Termine anzeigen"}</button>` : ""}
   ${past.length ? `<details class="card pad" ${pastOpen ? "open" : ""} data-pastbox><summary class="lbl">Vergangene Trainings (${past.length}) · Anwesenheit nachtragen</summary><div class="list">${past.map(rowT).join("")}</div></details>` : ""}
   ${isAdmin() ? planBox(td) : `<p class="small muted card pad">Die Trainingsplanung machen die Admins der Mannschaft. Du kannst alle Trainings ansehen, als PDF speichern und die Anwesenheit erfassen.</p>`}`;
  V.querySelectorAll("[data-open]").forEach(b => b.onclick = () => go({ tab: "trainings", training: b.dataset.open }));
  V.querySelectorAll("[data-tab-go],[data-u]").forEach(b => b.onclick = () => go({ tab: "turniere" }));
  V.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { filt = b.dataset.f; render(); });
  const pb = V.querySelector("[data-pastbox]"); if (pb) pb.ontoggle = () => { pastOpen = pb.open; };
  const mb = V.querySelector("[data-more]"); if (mb) mb.onclick = () => { showAll = !showAll; render(true); };
  V.querySelector("[data-planpdf]").onclick = e => makePdf(e.currentTarget, () => pdf.planPdf());
  if (isAdmin()) bindPlanBox();
  V.querySelectorAll("[data-cockpit]").forEach(b => b.onclick = () => go({ tab: "cockpit" }));
}
/* ================= Trainingsplanung in der App ================= */
let pastOpen = false;
let planMode = "serie", planArmed = null, planMsg = "", planOpen = null, planVals = null, planPending = null;
const HOL_KEY = () => "fcs-hol-" + state.team.id;
const DEF_HOL = [["2026-12-19", "2027-01-03"], ["2027-02-06", "2027-02-21"], ["", ""], ["", ""]];
function loadHol() { try { const h = JSON.parse(localStorage.getItem(HOL_KEY())); if (Array.isArray(h)) return h; } catch (e) {} return DEF_HOL; }
// bisherige Trainingszeiten als Vorschlag: häufigste Kombination pro Wochentag
function guessSlots() {
  const c = {};
  state.trainings.slice(-40).forEach(t => { const k = new Date(t.date + "T12:00:00").getDay() + "|" + t.start + "|" + t.end + "|" + t.place; c[k] = (c[k] || 0) + 1; });
  const best = {};
  Object.entries(c).sort((a, b) => b[1] - a[1]).forEach(([k]) => { const [wd, start, end, place] = k.split("|"); if (!best[wd]) best[wd] = { wd, start, end, place }; });
  const list = Object.values(best).sort((a, b) => ((+a.wd + 6) % 7) - ((+b.wd + 6) % 7));
  return list.length ? list : [{ wd: "3", start: "17:00", end: "18:15", place: "hall" }];
}
const wdSel = (name, v) => `<select name="${name}" aria-label="Wochentag"><option value="">–</option>${[1, 2, 3, 4, 5, 6, 0].map(i => `<option value="${i}" ${String(v) === String(i) ? "selected" : ""}>${WDN[i]}</option>`).join("")}</select>`;
const plSel = (name, v) => `<select name="${name}" aria-label="Ort"><option value="hall" ${v === "hall" ? "selected" : ""}>Halle</option><option value="grass" ${v === "grass" ? "selected" : ""}>Rasen</option></select>`;
function planBox(td) {
  const slots = guessSlots(), hol = loadHol(), themes = themesFor(state.team.level);
  const to = new Date(Date.now() + 120 * 864e5).toLocaleDateString("sv-SE");
  const V0 = planVals, val = (k, d) => V0 ? (V0[k] ?? "") : d, on = (k, d) => V0 ? k in V0 : d;
  const fut = state.trainings.filter(t => t.date >= td);
  const wds = [...new Set(fut.map(t => new Date(t.date + "T12:00:00").getDay()))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const tabs = [["serie", "Serie planen"], ["edit", "Zeiten ändern"], ["one", "Einzeltraining"]];
  return `<details class="card pad addbox" id="planbox" ${(planOpen ?? !fut.length) || planArmed ? "open" : ""}><summary class="lbl">+ Trainings planen</summary>
    <div class="seg" role="tablist" style="margin-top:10px">${tabs.map(([k, l]) => `<button role="tab" data-pm="${k}" aria-selected="${planMode === k}">${l}</button>`).join("")}</div>
    ${planMode === "serie" ? `<form id="pserie" class="stack planf">
      <p class="small muted">Legt alle Trainings im Zeitraum an, nach J+S-Aufbau, mit wechselnden Themen und abwechselnden Übungen. Einzelne Übungen kannst du danach im Training tauschen.</p>
      <span class="lbl">Zeitraum</span><div class="frow"><input type="date" name="from" value="${val("from", td)}" required aria-label="Von"><input type="date" name="to" value="${val("to", to)}" required aria-label="Bis"></div>
      <span class="lbl">Trainingstage</span>
      ${[0, 1, 2].map(i => { const sl = slots[i] || {}; return `<div class="frow slot">${wdSel("wd" + i, val("wd" + i, sl.wd ?? ""))}<input type="time" name="s${i}" value="${val("s" + i, sl.start || "17:00")}" aria-label="Beginn"><input type="time" name="e${i}" value="${val("e" + i, sl.end || "18:15")}" aria-label="Ende">${plSel("p" + i, val("p" + i, sl.place || "hall"))}</div>`; }).join("")}
      <span class="lbl">Ferien / trainingsfrei</span>
      ${hol.map((h, i) => `<div class="frow"><input type="date" name="ha${i}" value="${val("ha" + i, h[0] || "")}" aria-label="Ferien von"><input type="date" name="hb${i}" value="${val("hb" + i, h[1] || "")}" aria-label="Ferien bis"></div>`).join("")}
      <label class="chk"><input type="checkbox" name="skipT" ${on("skipT", true) ? "checked" : ""}> Kein Training an Tagen mit Turnier (eingeteilt/angemeldet)</label>
      <span class="lbl">Bestehende Trainings im Zeitraum</span>
      <label class="chk"><input type="radio" name="mode" value="keep" ${val("mode", "keep") !== "replace" ? "checked" : ""}> behalten, nur Lücken füllen</label>
      <label class="chk"><input type="radio" name="mode" value="replace" ${val("mode", "keep") === "replace" ? "checked" : ""}> ersetzen (Trainings mit erfasster Anwesenheit bleiben)</label>
      <details class="more"><summary>Themen (${themes.length})</summary>${themes.map((t, i) => `<label class="chk"><input type="checkbox" name="th${i}" ${on("th" + i, true) ? "checked" : ""}> ${esc(t.name)}</label>`).join("")}</details>
      <button class="btn">${planArmed ? esc(planArmed) : "Vorschau"}</button>
    </form>` : ""}
    ${planMode === "edit" ? (fut.length ? `<form id="pedit" class="stack planf">
      <p class="small muted">Ändert Zeit und Ort aller kommenden Trainings an einem Wochentag, z. B. wenn die Halle neu erst um 17.30 frei ist.</p>
      <div class="frow"><select name="wd" aria-label="Wochentag">${wds.map(i => `<option value="${i}">alle ${WDN[i]}e</option>`).join("")}</select><input type="date" name="from" value="${td}" aria-label="ab Datum"></div>
      <div class="frow"><input type="time" name="s" aria-label="Neuer Beginn"><input type="time" name="e" aria-label="Neues Ende"><select name="p" aria-label="Ort"><option value="">Ort unverändert</option><option value="hall">Halle</option><option value="grass">Rasen</option></select></div>
      <p class="small muted">Leere Zeitfelder bleiben unverändert. Die Minuten der Übungen werden an die neue Dauer angepasst.</p>
      <div class="btnrow"><button class="btn" data-pe="upd">Ändern</button><button class="btn ghost danger" data-pe="del">${planArmed === "del" ? "Wirklich löschen? Nochmals tippen" : "Diese Trainings löschen"}</button></div>
    </form>` : `<p class="small muted" style="margin-top:10px">Keine kommenden Trainings.</p>`) : ""}
    ${planMode === "one" ? `<form class="inline" id="addt" style="margin-top:10px">
       <input id="tdate" type="date" required aria-label="Datum" min="${td}">
       <select id="ttpl" aria-label="Vorlage">${state.templates.map(t => `<option value="${t.id}">${esc(t.title)} (${t.start}–${t.end})</option>`).join("")}</select>
       <button class="btn">Anlegen</button></form>` : ""}
    ${planMsg ? `<p class="small planmsg">${planMsg}</p>` : ""}
  </details>`;
}
function readSerie(f) {
  const slots = [0, 1, 2].map(i => ({ wd: f["wd" + i].value, start: f["s" + i].value, end: f["e" + i].value, place: f["p" + i].value }))
    .filter(x => x.wd !== "" && x.start && x.end && minutesBetween(x.start, x.end) >= 30);
  const holidays = [...f.querySelectorAll("[name^=ha]")].map((x, i) => [x.value, f["hb" + i].value]);
  const all = themesFor(state.team.level), themes = all.filter((t, i) => f["th" + i]?.checked);
  return { from: f.from.value, to: f.to.value, slots, holidays, themes: themes.length ? themes : all, skipT: f.skipT.checked, replace: f.mode.value === "replace" };
}
function planSerie(o) {
  const hasAtt = id => Object.values(state.attendance[id] || {}).some(Boolean);
  const inRange = state.trainings.filter(t => t.date >= o.from && t.date <= o.to && t.date >= db.today());
  const remove = o.replace ? inRange.filter(t => !hasAtt(t.id)) : [];
  const keep = state.trainings.filter(t => !remove.includes(t));
  const skip = new Set(o.skipT ? state.tournaments.filter(u => ["eingeteilt", "angemeldet"].includes(u.status)).map(u => u.date) : []);
  const rows = generateSeries({ from: o.from, to: o.to, slots: o.slots, holidays: o.holidays, skip, themes: o.themes, exercises: state.exercises, level: state.team.level })
    .filter(r => r.date >= db.today() && !keep.some(t => t.date === r.date && t.start === r.start_time));
  return { rows, remove };
}
function bindPlanBox() {
  const pb = V.querySelector("#planbox"); if (pb) pb.ontoggle = () => { planOpen = pb.open; };
  V.querySelectorAll("[data-pm]").forEach(b => b.onclick = () => { planMode = b.dataset.pm; planArmed = null; planPending = null; planMsg = ""; render(true); });
  const fs = V.querySelector("#pserie");
  if (fs) {
    fs.oninput = () => { planVals = Object.fromEntries(new FormData(fs)); if (planArmed) { planArmed = null; planPending = null; fs.querySelector("button.btn").textContent = "Vorschau"; } };
    fs.onsubmit = e => {
      e.preventDefault();
      const o = readSerie(fs);
      if (!o.slots.length) { toast("Bitte mindestens einen Trainingstag mit Zeiten angeben", true); return; }
      if (o.to < o.from) { toast("«Bis» liegt vor «Von»", true); return; }
      try { localStorage.setItem(HOL_KEY(), JSON.stringify(o.holidays)); } catch (x) {}
      planVals = Object.fromEntries(new FormData(fs));
      const p = planArmed && planPending ? planPending : planSerie(o);
      if (!planArmed) {
        planPending = p;
        if (!p.rows.length) { planMsg = "Keine neuen Trainings: Im Zeitraum ist schon alles geplant (oder nur Ferien/Turniertage)."; render(true); return; }
        const d = r => r.date.split("-").reverse().slice(0, 2).join(".");
        planArmed = `${p.rows.length} Trainings anlegen${p.remove.length ? `, ${p.remove.length} ersetzen` : ""} – bestätigen`;
        planMsg = `Vorschau: ${p.rows.length} Trainings vom ${d(p.rows[0])} bis ${d(p.rows[p.rows.length - 1])}. Themen im Wechsel: ${[...new Set(p.rows.map(r => r.thema))].map(esc).join(" · ")}.`;
        render(true); return;
      }
      planArmed = null; planPending = null; planVals = null;
      act(async () => { if (p.remove.length) await db.deleteTrainings(p.remove.map(t => t.id)); await db.addTrainings(p.rows); planMsg = `${p.rows.length} Trainings angelegt.`; }, p.rows.length + " Trainings angelegt");
    };
  }
  const fe = V.querySelector("#pedit");
  if (fe) fe.onsubmit = e => {
    e.preventDefault();
    const kind = e.submitter?.dataset.pe || "upd", wd = +fe.wd.value, from = fe.from.value;
    const hasAtt = id => Object.values(state.attendance[id] || {}).some(Boolean);
    const list = state.trainings.filter(t => t.date >= from && t.date >= db.today() && new Date(t.date + "T12:00:00").getDay() === wd);
    if (!list.length) { toast("Keine passenden Trainings", true); return; }
    if (kind === "del") {
      if (planArmed !== "del") { planArmed = "del"; render(true); return; }
      planArmed = null;
      const del = list.filter(t => !hasAtt(t.id));
      act(() => db.deleteTrainings(del.map(t => t.id)), `${del.length} Trainings gelöscht` + (del.length < list.length ? ` (${list.length - del.length} mit Anwesenheit behalten)` : ""));
      return;
    }
    const s = fe.s.value, en = fe.e.value, pl = fe.p.value;
    act(async () => {
      for (const t of list) {
        const start = s || t.start, end = en || t.end, patch = { start_time: start, end_time: end, place: pl || t.place };
        if (minutesBetween(start, end) !== minutesBetween(t.start, t.end)) { const m = splitMinutes(minutesBetween(start, end)); if (t.blocks.length === 7) patch.blocks = t.blocks.map((b, i) => ({ ...b, min: m[i] })); }
        await db.updateTraining(t.id, patch);
      }
    }, `${list.length} Trainings geändert`);
  };
  const ft = V.querySelector("#addt");
  if (ft) ft.onsubmit = e => { e.preventDefault(); act(() => db.addTraining(V.querySelector("#tdate").value, V.querySelector("#ttpl").value), "Training angelegt"); };
}


/* ================= Trainer-Einsatz ================= */
const AV = { yes: ["✓", "dabei", "ok"], maybe: ["?", "unsicher", "wait"], no: ["✗", "abwesend", "bad"] };
const crewOn = () => crewPeople().some(p => p.default_days?.length) || Object.keys(state.avail || {}).length > 0;
// Wer ist bei diesem Termin dabei? Ausdrückliche Angabe vor Einsatztag
function crew(ev) {
  const wd = new Date(ev.date + "T12:00:00").getDay(), av = (state.avail || {})[ev.id] || {};
  return crewPeople().map(p => { const o = p.user_id ? av[p.user_id] : null, planned = (p.default_days || []).includes(wd);
    return { p, planned, st: o?.status || (planned ? "yes" : null), note: o?.note || "", own: !!o }; });
}
const crewYes = ev => crew(ev).filter(c => c.st === "yes").length;
function crewChip(ev) {
  if (!crewOn() || ev.date < db.today() || ev.status === "abgesagt") return "";
  const n = crewYes(ev), min = state.team.minTrainers ?? 2;
  return `<span class="crew ${n < min ? "low" : ""}" title="Trainer dabei">👥 ${n}${n < min ? ` · ${n === 0 ? "kein Trainer" : n === 1 ? "nur 1 Trainer" : "nur " + n + " Trainer"}!` : ""}</span>`;
}
function crewSection(ev) {
  const list = crew(ev), n = list.filter(c => c.st === "yes").length, min = state.team.minTrainers ?? 2, me = state.user?.id;
  if (!crewPeople().length) return "";
  return `<section class="card pad stack crewbox">
    <div class="sec-head"><h3>Trainer-Einsatz</h3><span class="pill ${n < min ? "bad" : "ok"}">${n} dabei${n < min ? " · zu wenig" : ""}</span></div>
    <div class="crewlist">${list.map(c => { const mine = c.p.user_id && c.p.user_id === me, edit = c.p.user_id && (mine || isAdmin());
      return `<div class="crewrow">
        <span class="crewst ${c.st ? AV[c.st][2] : "none"}">${c.st ? AV[c.st][0] : "–"}</span>
        <span class="mid"><b>${esc(c.p.display_name || c.p.email)}${mine ? " (ich)" : ""}</b>
          <span>${c.st ? AV[c.st][1] : "nicht eingeteilt"}${c.planned ? " · Einsatztag" : ""}${c.note ? " · «" + esc(c.note) + "»" : ""}${c.p.pending ? " · noch nicht angemeldet" : ""}</span></span>
        ${edit ? `<span class="avbtns">${["yes", "maybe", "no"].map(k => `<button data-av="${k}" data-ev="${ev.id}" data-u="${c.p.user_id}" aria-pressed="${c.st === k}" title="${AV[k][1]}">${AV[k][0]}</button>`).join("")}${c.own ? `<button data-av="" data-ev="${ev.id}" data-u="${c.p.user_id}" title="zurück zum Einsatztag">↺</button>` : ""}</span>` : ""}
      </div>${mine && c.st && c.st !== "yes" || mine && c.own ? `<input class="crewnote" data-avnote="${ev.id}" data-u="${c.p.user_id}" value="${esc(c.note)}" placeholder="Notiz, z. B. komme 15 Min. später">` : ""}`; }).join("")}</div>
  </section>`;
}
function bindCrew() {
  V.querySelectorAll("[data-av]").forEach(b => b.onclick = () => act(() => db.setAvail(b.dataset.ev, b.dataset.u, b.dataset.av || null), b.dataset.av ? "Eingetragen: " + AV[b.dataset.av][1] : "Zurück zum Einsatztag"));
  V.querySelectorAll("[data-avnote]").forEach(i => i.onchange = () => { const cur = (state.avail[i.dataset.avnote] || {})[i.dataset.u];
    const ev = state.trainings.find(t => t.id === i.dataset.avnote) || state.tournaments.find(u => u.id === i.dataset.avnote);
    const st = cur?.status || (crew(ev).find(c => c.p.user_id === i.dataset.u)?.st) || "yes";
    act(() => db.setAvail(i.dataset.avnote, i.dataset.u, st, i.value.trim()), "Notiz gespeichert"); });
}

function rowT(t) {
  const d = dparts(t.date), c = attCount(t), n = activePlayers().length, clash = state.tournaments.filter(u => u.date === t.date && u.status !== "abgesagt");
  return `<button class="row" data-open="${t.id}">
    <span class="date"><span class="dw">${d.wd}</span><br><span class="dd">${d.d}</span><br><span class="dm">${d.m}</span></span>
    <span class="mid"><b>Training · ${esc(t.thema)}</b><span>${t.start}–${t.end} · <span class="tag ${t.place === "grass" ? "rasen" : "halle"}">${PLACE[t.place]}</span> · ${mins(t)}'</span>${clash.length ? `<span class="warnline">Gleicher Tag: ${esc(clash[0].name)} (${clash[0].status})</span>` : ""}${crewChip(t)}</span>
    <span class="pill ${c ? "ok" : "open"}">${c ? c + "/" + n : "offen"}</span></button>`;
}
const TROPHY = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>`;
// Nächstes Turnier auf der Startseite: Datum, Ort, Zeit, Status, Trainer
function tourCard(u, first) {
  const d = dparts(u.date), c = crewOn() ? crew(u).filter(x => x.st === "yes").map(x => x.p.display_name || x.p.email) : [];
  const min = state.team.minTrainers ?? 2;
  return `<button class="tourcard${first ? " first" : ""}" data-tab-go="turniere">
    <span class="tc-date"><span>${d.wd}</span><b>${d.d}</b><span>${d.m}</span></span>
    <span class="tc-mid"><span class="tc-k">${TROPHY}${first ? "Als Nächstes · Turnier" : "Nächstes Turnier"}${inDays(u.date)}</span>
      <b class="tc-t">${esc(u.place || u.name)}</b>
      <span class="tc-m">${[u.time, u.cat, u.org ? "Veranstalter: " + u.org : ""].filter(Boolean).map(esc).join(" · ")}</span>
      <span class="tc-chips"><span class="tc-st ${ST[u.status] || "open"}">${esc(u.status)}</span>${crewOn() ? `<span class="${c.length < min ? "tc-low" : ""}">👥 ${c.length ? c.map(esc).join(", ") : "noch kein Trainer"}</span>` : ""}</span>${first ? `<span class="go">Turnier öffnen <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>` : ""}</span></button>`;
}
function rowU(u) {
  const d = dparts(u.date);
  return `<button class="row turn" data-u="${u.id}">
    <span class="date tour"><span class="dw">${d.wd}</span><br><span class="dd">${d.d}</span><br><span class="dm">${d.m}</span></span>
    <span class="mid"><b><i class="ticon">${TROPHY}</i>${/^turnier/i.test(u.name) ? "" : "Turnier · "}${esc(u.name)}</b><span>${u.time ? esc(u.time) + " · " : ""}${esc(u.place)}</span>${crewChip(u)}</span>
    <span class="pill ${ST[u.status] || "open"}">${esc(u.status)}</span></button>`;
}

/* ================= Training ================= */
function videoBlock(e) {
  const own = state.links.filter(l => l.exercise_id === e.id);
  const vids = (e.videos || []);
  return `<div class="videos" data-vfor="${e.id}">
    ${vids.length || own.length ? `<span class="lbl">Videos:</span>` : ""}
    ${vids.filter(v => okUrl(v.url)).map(v => `<a class="vlink" href="${esc(v.url)}" target="_blank" rel="noopener"><span class="play" aria-hidden="true">▶</span>${esc(v.title)}</a>`).join("")}
    ${own.filter(l => okUrl(l.url)).map(l => `<span class="vrow"><a class="vlink own" href="${esc(l.url)}" target="_blank" rel="noopener"><span class="play" aria-hidden="true">▶</span>${esc(l.title)}</a><button class="linkbtn" data-dellink="${l.id}">Entfernen</button></span>`).join("")}
    <details class="addvid"><summary>+ Video-Link hinzufügen</summary>
      <form class="inline" data-addlink="${e.id}" style="margin-top:8px">
        <input name="title" placeholder="Titel, z. B. Finte vorgezeigt" required aria-label="Titel">
        <input name="url" type="url" placeholder="https://youtube.com/…" required aria-label="Link">
        <button class="btn">Speichern</button></form></details></div>`;
}
function bindVideos() {
  V.querySelectorAll("[data-addlink]").forEach(f => f.onsubmit = e => {
    e.preventDefault();
    act(() => db.addLink(f.dataset.addlink, f.title.value.trim(), f.url.value.trim()), "Video-Link gespeichert");
  });
  V.querySelectorAll("[data-dellink]").forEach(b => b.onclick = () => {
    if (b.dataset.armed) act(() => db.deleteLink(b.dataset.dellink), "Entfernt");
    else { b.dataset.armed = 1; b.textContent = "Sicher?"; }
  });
}
function exCard(e, idx, t, surface, preview) {
  if (!e) return `<p class="card pad empty">Übung nicht gefunden.</p>`;
  // Tauschen: alle Übungen der Phase dieses Blocks (passender Untergrund zuerst), die aktuelle ist ausgewählt
  const bph = t ? (t.blocks[idx]?.ph || e.ph) : e.ph;
  const swapList = !t ? [] : state.exercises.filter(x => x.ph === bph || x.id === e.id)
    .sort((x, y) => (x.place !== t.place && !x.both) - (y.place !== t.place && !y.both) || x.name.localeCompare(y.name, "de"));
  const swapOpts = swapList.map(o => `<option value="${o.id}" ${o.id === e.id ? "selected" : ""}>${esc(o.name)} · ${o.both ? "Halle/Rasen" : PLACE[o.place]}</option>`).join("");
  return `<article class="card ex">${PHOTO_OK(e.photo) ? `<img class="exphoto" src="${e.photo}" alt="Foto zur Übung ${esc(e.name)}">` : e.d ? drawDiagram(surface ? { ...e.d, s: surface } : e.d) : ""}
    <div class="body">
      <div class="tr"><h3>${esc(e.name)}</h3>${e.page ? `<span class="pg">${/^\d/.test(e.page) ? "S. " : ""}${esc(e.page)}</span>` : ""}</div>
      ${e.org ? `<p><span class="lbl">Organisation:</span> ${esc(e.org)}</p>` : ""}
      ${e.ablauf ? `<p><span class="lbl">Ablauf:</span> ${esc(e.ablauf)}</p>` : ""}
      ${e.offen ? `<div class="fahr">${[["Offen starten", e.offen], ["Üben", e.ueben], ["Wetteifern", e.wett]].filter(([, v]) => v).map(([k, v]) => `<div><b>${k}</b>${esc(v)}</div>`).join("")}</div>` : ""}
      ${e.own ? `<p class="own">${esc(e.own)}</p>` : ""}
      ${e.coach?.length ? `<div><span class="lbl">Coaching:</span><ul>${e.coach.map(c => `<li>${esc(c)}</li>`).join("")}</ul></div>` : ""}
      ${e.var ? `<p class="var"><span class="lbl">Rad der Variation:</span> ${esc(e.var)}</p>` : ""}
      ${preview ? "" : videoBlock(e)}
      ${t && isAdmin() ? `<div class="swap"><label for="sw${idx}" class="muted">Übung tauschen:</label>
        <select id="sw${idx}" data-swap="${idx}" data-cur="${e.id}">${swapOpts}</select></div>` : ""}
    </div></article>`;
}
const attOpen = {};
let editT = null;
/* Anwesenheit (Kinder + Leiter/innen) – für Trainings und Turniere gleich */
const ST_LABEL = { "": "nicht da", da: "anwesend", un: "unentschuldigt gefehlt" };
// Abmeldungen eines Kindes über eine Liste von Anlässen zählen
function unCount(p, evs) { return evs.filter(e => (state.absence[e.id] || {})[p.id] === "unentschuldigt" && !(state.attendance[e.id] || {})[p.id]).length; }
const unMode = {};   // pro Anlass: Modus «unentschuldigt markieren» (Ausnahme)
function attSection(id) {
  const a = state.attendance[id] || {}, ap = activePlayers(), c = attCount({ id }), n = ap.length;
  const L = crewPeople().filter(p => p.user_id), la = state.leaders[id] || {}, lc = L.filter(p => la[p.user_id]).length;
  const chip = (attr, key, on, label) => `<button ${attr}="${key}" data-ev="${id}" aria-pressed="${!!on}"><span class="dot">${on ? "✓" : ""}</span><span>${esc(label)}</span></button>`;
  const ab = state.absence[id] || {};
  const kid = p => { const st = a[p.id] ? "da" : ab[p.id] === "unentschuldigt" ? "un" : "";
    return `<button data-att="${p.id}" data-ev="${id}" data-ks="${st}" aria-pressed="${st === "da"}" aria-label="${esc(p.name)}: ${ST_LABEL[st]}"><span class="dot">${{ da: "✓", un: "!" }[st] || ""}</span><span>${esc(p.name)}</span></button>`; };
  const nu = ap.filter(p => !a[p.id] && ab[p.id] === "unentschuldigt").length, um = !!unMode[id];
  return `<section class="card pad stack">
     <div class="sec-head"><h3>Anwesenheit</h3><span class="pill ${c ? "ok" : "open"}">${c}/${n} da${nu ? ` · ${nu} unentsch.` : ""}${L.length ? ` · ${lc} Leiter` : ""}</span></div>
     <div class="attbar"><i style="width:${n ? c / n * 100 : 0}%"></i></div>
     ${n ? `<details class="more" data-attd="${id}" ${(attOpen[id] ?? !c) ? "open" : ""}><summary>${c ? "Liste" : "Jetzt erfassen"}</summary>
       ${um ? `<p class="small atthint unhint"><b>! Unentschuldigt markieren:</b> Tippe die Kinder an, die ohne Abmeldung gefehlt haben.</p>` : ""}
       <div class="att${um ? " unmode" : ""}">${ap.slice().sort((x, y) => x.name.localeCompare(y.name, "de")).map(kid).join("")}</div>
       <div class="btnrow">${um ? `<button class="btn" data-unmode="${id}">Fertig</button>` : `<button class="btn ghost" data-all="${id}">Alle anwesend</button><button class="btn ghost" data-none="${id}">Zurücksetzen</button>
         <button class="btn ghost unbtn" data-unmode="${id}">! Unentschuldigt …</button>`}</div>
       ${L.length && !lc && crewOn() ? (() => { const evo = state.trainings.find(t => t.id === id) || state.tournaments.find(u => u.id === id); const k = evo ? crew(evo).filter(c => c.st === "yes" && c.p.user_id).length : 0;
         return k ? `<button class="btn ghost small" data-leadplan="${id}">Eingeplante Trainer (${k}) als anwesend übernehmen</button>` : ""; })() : ""}
       ${L.length ? `<p class="lbl attl">Leiter/innen</p><div class="att">${L.map(p => chip("data-lead", p.user_id, la[p.user_id], p.display_name || p.email)).join("")}</div>` : ""}</details>`
      : `<p class="small muted">Noch keine Kinder im Kader. Trage sie unter «Kader» ein.</p>`}
   </section>`;
}
function bindAtt() {
  bindCrew();
  V.querySelectorAll("[data-leadplan]").forEach(b => b.onclick = () => { const ev = b.dataset.leadplan; attOpen[ev] = true;
    const evo = state.trainings.find(t => t.id === ev) || state.tournaments.find(u => u.id === ev);
    act(async () => { for (const c of crew(evo).filter(c => c.st === "yes" && c.p.user_id)) await db.setLeader(ev, c.p.user_id, true); }, "Eingeplante Trainer übernommen"); });
  V.querySelectorAll("[data-attd]").forEach(d => d.ontoggle = () => { attOpen[d.dataset.attd] = d.open; });
  V.querySelectorAll("[data-att]").forEach(b => b.onclick = () => { const ev = b.dataset.ev, p = b.dataset.att; attOpen[ev] = true;
    const st = b.dataset.ks || "", nx = unMode[ev] ? (st === "un" ? "" : "un") : (st === "da" ? "" : "da");   // normal: da ↔ leer; Ausnahme-Modus: unentschuldigt ↔ leer
    act(() => db.setAttendance(ev, p, nx === "da", nx === "un" ? "unentschuldigt" : null)); });
  V.querySelectorAll("[data-unmode]").forEach(b => b.onclick = () => { const ev = b.dataset.unmode; attOpen[ev] = true; unMode[ev] = !unMode[ev]; render(); });
  V.querySelectorAll("[data-lead]").forEach(b => b.onclick = () => { const ev = b.dataset.ev, u = b.dataset.lead; attOpen[ev] = true; act(() => db.setLeader(ev, u, !(state.leaders[ev] || {})[u])); });
  V.querySelectorAll("[data-all]").forEach(b => b.onclick = () => { attOpen[b.dataset.all] = true; act(() => db.setAllAttendance(b.dataset.all, true), "Alle anwesend"); });
  V.querySelectorAll("[data-none]").forEach(b => b.onclick = () => { attOpen[b.dataset.none] = true; act(() => db.setAllAttendance(b.dataset.none, false)); });
}
function viewTraining(id) {
  const isTpl = id.startsWith("tpl:");
  const t = isTpl ? state.templates.find(x => x.id === id.slice(4)) : state.trainings.find(x => x.id === id);
  if (!t) { route = { tab: "trainings" }; return render(); }
  const d = isTpl ? { full: "Vorlage" } : dparts(t.date), total = mins(t), a = state.attendance[t.id] || {}, ap = activePlayers(), c = attCount(t), n = ap.length;
  const used = [...new Set(t.blocks.map(b => b.ph))];
  V.innerHTML = `
   <div class="sec-head"><button class="back" data-back>‹ ${isTpl ? "Trainingsvorlagen" : "Planung"}</button><span class="btnrow tight">${isTpl || !isAdmin() ? "" : `<button class="btn ghost pdfbtn" data-tredit>${editT === t.id ? "Schliessen" : "Bearbeiten"}</button>`}<button class="btn ghost pdfbtn" data-trpdf>${PDF_ICON}Als PDF</button></span></div>
   ${!isTpl && editT === t.id ? `<form class="card pad stack planf" id="tredit">
     <div class="frow"><input type="date" name="date" value="${t.date}" required aria-label="Datum"><input type="time" name="s" value="${t.start}" required aria-label="Beginn"><input type="time" name="e" value="${t.end}" required aria-label="Ende">${plSel("p", t.place)}</div>
     <label class="lbl">Thema<input name="thema" value="${esc(t.thema)}"></label>
     <label class="lbl">Ziel<textarea name="ziel" rows="2">${esc(t.ziel)}</textarea></label>
     <label class="lbl">Fragen<textarea name="fragen" rows="2">${esc(t.fragen)}</textarea></label>
     <label class="lbl">Material<textarea name="material" rows="2">${esc(t.material)}</textarea></label>
     <span class="lbl">Minuten pro Block</span>
     <div class="minrow">${t.blocks.map((b, i) => `<label><span>${PH[b.ph].t.replace("Hauptteil · ", "").replace("Fussball spielen lernen", "Lernen").replace("Fussball spielen", "Spielen").replace("Vielseitigkeit erleben", "Vielseitigk.")}</span><input type="number" min="0" max="60" name="m${i}" value="${b.min}"></label>`).join("")}</div>
     <p class="small muted">Wird die Zeit geändert und die Minuten nicht, passt die App die Minuten automatisch an.</p>
     <button class="btn">Speichern</button></form>` : ""}
   <section class="dhead">
     <h2>${isTpl ? esc(t.title) : d.full}</h2>
     <div><span class="tag ${t.place === "grass" ? "rasen" : "halle"}">${PLACE[t.place]}</span> <span class="muted small">${t.start}–${t.end} · ${total} Min.</span></div>
     <dl class="card pad facts"><dt>Thema</dt><dd>${esc(t.thema)}</dd><dt>Ziel</dt><dd>${esc(t.ziel)}</dd><dt>Fragen</dt><dd>${esc(t.fragen)}</dd><dt>Material</dt><dd>${esc(t.material)}</dd></dl>
     <div class="tl" aria-label="Zeitablauf ${total} Minuten">${t.blocks.map(b => `<div style="flex:${b.min};background:var(${PH[b.ph].c})" title="${PH[b.ph].t}">${b.min}'</div>`).join("")}</div>
     <div class="legend">${used.map(p => `<span><i style="background:var(${PH[p].c})"></i>${PH[p].t.replace("Hauptteil · ", "")}</span>`).join("")}</div>
   </section>
   ${isTpl ? `<p class="small muted card pad">Vorlage: So sieht ein Training aus, das du mit dieser Vorlage anlegst. Änderungen an einem einzelnen Training gelten nur für diesen Tag.</p>` : `
   ${crewSection(t)}
   ${attSection(t.id)}
   <section class="card pad stack"><label for="note" class="lbl">Notiz zum Training</label>
     <textarea id="note" rows="2" placeholder="z. B. Halle B statt A, Bälle mitnehmen">${esc(t.note || "")}</textarea></section>`}
   ${t.blocks.map((b, i) => `<section class="phase" style="--pc:var(${PH[b.ph].c})"><div class="phase-h">${PH[b.ph].t}<span class="min">${b.min} Min.</span></div>${exCard(ex(b.ex), i, isTpl ? null : t, t.place === "hall" ? "hall" : "grass")}</section>`).join("")}
   ${isTpl || !isAdmin() ? "" : `<button class="btn ghost danger" data-deltr>Training absagen und löschen</button>`}`;
  V.querySelector("[data-back]").onclick = () => history.length > 1 ? history.back() : go({ tab: isTpl ? "uebungen" : "trainings" });
  const eb = V.querySelector("[data-tredit]"); if (eb) eb.onclick = () => { editT = editT === t.id ? null : t.id; render(true); };
  const ef = V.querySelector("#tredit");
  if (ef) ef.onsubmit = e => {
    e.preventDefault();
    const start = ef.s.value, end = ef.e.value, dur = minutesBetween(start, end);
    if (dur < 20) { toast("Ende muss nach dem Beginn liegen", true); return; }
    let blocks = t.blocks.map((b, i) => ({ ...b, min: Math.max(0, +ef["m" + i].value || 0) }));
    const minsChanged = blocks.some((b, i) => b.min !== t.blocks[i].min);
    if (!minsChanged && dur !== mins(t) && blocks.length === 7) { const m = splitMinutes(dur); blocks = blocks.map((b, i) => ({ ...b, min: m[i] })); }
    editT = null;
    act(() => db.updateTraining(t.id, { date: ef.date.value, start_time: start, end_time: end, place: ef.p.value, thema: ef.thema.value.trim(), ziel: ef.ziel.value.trim(), fragen: ef.fragen.value.trim(), material: ef.material.value.trim(), blocks }), "Training gespeichert");
  };
  V.querySelector("[data-trpdf]").onclick = e => makePdf(e.currentTarget, () => pdf.trainingPdf(t, isTpl));
  bindVideos();
  if (isTpl) return;
  bindAtt();
  V.querySelectorAll("[data-swap]").forEach(s => s.onchange = () => s.value && s.value !== s.dataset.cur && act(() => db.swapExercise(t.id, +s.dataset.swap, s.value), "Übung getauscht"));
  const note = V.querySelector("#note"); note.onchange = () => act(() => db.saveNote(t.id, note.value), "Notiz gespeichert");
  const del = V.querySelector("[data-deltr]"); if (!del) return;
  del.onclick = () => {
    if (del.dataset.armed) { act(() => db.deleteTraining(t.id), "Training gelöscht").then(() => go({ tab: "trainings" })); }
    else { del.dataset.armed = 1; del.textContent = "Wirklich löschen? Nochmals tippen"; setTimeout(() => { delete del.dataset.armed; del.textContent = "Training absagen und löschen"; }, 4000); }
  };
}

/* ================= Übungen ================= */
let q = "", fph = "all", fpl = "all", libMode = "ex";
function viewTemplates() {
  const groups = [[{ G: "Vorlagen G-Junioren", F: "Vorlagen F-Junioren", EW: "Vorlagen E-Juniorinnen und J+S-Manual" }[state.team.level] || "Eigene Planung (J+S-Manual)", state.templates.filter(t => !t.id.startsWith("tpl-sfv"))], ["SFV-Trainingskarten Kat. E", state.templates.filter(t => t.id.startsWith("tpl-sfv"))]];
  return groups.filter(g => g[1].length).map(([g, list]) => `<div class="sec-head"><h3>${esc(g)}</h3><span class="note">${list.length}</span></div>
    <div class="card list">${list.map(tp => `<button class="row" data-tpl="${tp.id}" style="grid-template-columns:minmax(0,1fr) auto">
      <span class="mid"><b>${esc(tp.title)}</b><span>${esc(tp.thema)} · ${mins(tp)}' · ${tp.blocks.length} Übungen</span></span><span class="chev">›</span></button>`).join("")}</div>`).join("")
    + `<p class="small muted">Eine Vorlage ist ein komplettes Training. Unter «Planung → + Training hinzufügen» legst du mit einer Vorlage ein Training an einem bestimmten Tag an.</p>`;
}
function viewLibrary() {
  // Generator und Übungs-Editor nur für Admins
  if (libMode === "gen" && !isAdmin()) libMode = "ex";
  const modeBar = `<div class="seg" role="tablist" aria-label="Ansicht">${[["ex", "Übungen"], ...(isAdmin() ? [["gen", "Generator"]] : []), ["tpl", "Vorlagen"]].map(([k, l]) => `<button role="tab" data-mode="${k}" aria-selected="${libMode === k}">${l}</button>`).join("")}</div>`;
  if (libMode === "gen") return viewGenerator(modeBar);
  if (libMode === "tpl") {
    V.innerHTML = modeBar + viewTemplates();
    V.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { libMode = b.dataset.mode; render(); });
    V.querySelectorAll("[data-tpl]").forEach(b => b.onclick = () => go({ tab: "uebungen", training: "tpl:" + b.dataset.tpl }));
    return;
  }
  const items = state.exercises.filter(e => (fph === "all" || e.ph === fph) && true && (!q || (e.name + " " + (e.org || "") + " " + (e.ablauf || e.offen || "")).toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => Object.keys(PH).indexOf(a.ph) - Object.keys(PH).indexOf(b.ph));
  V.innerHTML = modeBar + `
   <div class="sec-head"><h2>Übungen</h2><span class="note">${state.exercises.length} Lernbausteine</span></div>
   <input class="search" id="q" type="search" placeholder="Übung suchen, z. B. Tigerball" value="${esc(q)}" aria-label="Übung suchen">
   <div class="chips" role="group" aria-label="Phase">${[["all", "Alle Phasen"], ["auf", "Auffangen"], ["ein", "Einleitung"], ["sp", "Spielen"], ["le", "Lernen"], ["vi", "Vielseitigkeit"], ["aus", "Ausklang"]].map(([k, l]) => `<button class="chip" data-ph="${k}" aria-pressed="${fph === k}">${l}</button>`).join("")}</div>
   <div class="card list">${items.map(e => `<button class="row" data-ex="${e.id}" style="grid-template-columns:8px minmax(0,1fr) auto">
      <span class="phbar" style="background:var(${PH[e.ph].c})"></span>
      <span class="mid"><b>${esc(e.name)}</b><span>${PH[e.ph].t.replace("Hauptteil · ", "")}${e.page ? " · " + (/^\d/.test(e.page) ? "S. " : "") + esc(e.page) : ""}${(e.videos || []).length || state.links.some(l => l.exercise_id === e.id) ? " · ▶ Video" : ""}</span></span><span class="chev">›</span></button>`).join("") || '<p class="empty">Keine Übung passt zum Filter.</p>'}</div>`;
  const qi = V.querySelector("#q"); qi.oninput = () => { q = qi.value; const p = qi.selectionStart; render(); const n2 = V.querySelector("#q"); n2.focus(); n2.setSelectionRange(p, p); };
  V.querySelectorAll("[data-ph]").forEach(b => b.onclick = () => { fph = b.dataset.ph; render(true); });
  V.querySelectorAll("[data-pl]").forEach(b => b.onclick = () => { fpl = b.dataset.pl; render(true); });
  V.querySelectorAll("[data-ex]").forEach(b => b.onclick = () => go({ tab: "uebungen", exercise: b.dataset.ex }));
  V.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { libMode = b.dataset.mode; render(); });
}
function viewExercise(id) {
  const e = ex(id); const td = db.today();
  if (!e) { route = { tab: "uebungen" }; return render(); }
  const usedIn = state.trainings.filter(t => t.date >= td && t.blocks.some(b => b.ex === id));
  V.innerHTML = `<button class="back" data-back>‹ Übungen</button>
   <div class="phase-h" style="--pc:var(${PH[e.ph].c})">${PH[e.ph].t}<span class="min">${PLACE[e.place]}</span></div>
   ${exCard(e)}
   ${e.team_id && e.team_id === state.team.id && String(e.id).startsWith("own-") ? `<div class="btnrow"><span class="pill ok">Eigene Übung</span>${isAdmin() ? `<button class="btn ghost" data-editex>Bearbeiten</button><button class="btn ghost danger" data-delex>Eigene Übung löschen</button>` : ""}</div>` : ""}
   <p class="small muted">${usedIn.length ? "Eingeplant: " + usedIn.slice(0, 6).map(t => dparts(t.date).wd + " " + dparts(t.date).d + ". " + dparts(t.date).m).join(", ") + (usedIn.length > 6 ? " …" : "") : "In keinem kommenden Training eingeplant."}</p>`;
  V.querySelector("[data-back]").onclick = () => history.length > 1 ? history.back() : go({ tab: "uebungen" });
  bindVideos();
  const ee = V.querySelector("[data-editex]");
  if (ee) ee.onclick = () => { edEx = edFrom(e); edHist = []; edPend = null; genTab = "edit"; libMode = "gen"; go({ tab: "uebungen" }); };
  const de = V.querySelector("[data-delex]");
  if (de) de.onclick = () => {
    if (usedIn.length) { toast("Diese Übung ist noch in Trainings eingeplant – zuerst dort tauschen", true); return; }
    if (de.dataset.armed) act(async () => { await db.deleteOwnExercise(e.id); route = { tab: "uebungen" }; history.replaceState(route, ""); }, "Übung gelöscht");
    else { de.dataset.armed = 1; de.textContent = "Wirklich löschen? Nochmals tippen"; }
  };
}


/* ================= Übungsgenerator ================= */
let genOpts = null, genSeed = 1, genRes = null, genSeen = [];
function viewGenerator(modeBar) {
  const o = genOpts ||= { phase: "le", place: state.trainings.find(t => t.date >= db.today())?.place || "hall", n: activePlayers().length || 12,
    balls: activePlayers().length || 12, goals: "mini2", cones: true, hoops: true, mats: false, bibs: true, focus: "", diff: "" };
  const opt = (v, cur, l) => `<option value="${v}" ${String(v) === String(cur) ? "selected" : ""}>${l}</option>`;
  const chk = (k, l) => `<label class="chk"><input type="checkbox" name="${k}" ${o[k] ? "checked" : ""}> ${l}</label>`;
  if (genTab === "edit" && edOn()) return viewEditor(modeBar);
  V.innerHTML = modeBar + genTabs() + `
   <div class="sec-head"><h2>Übungsgenerator</h2><span class="note">aus ${state.exercises.length} Übungen</span></div>
   <form class="card pad stack planf" id="genf">
     <p class="small muted">Beschreibe deine Situation. Die App sucht die passendste Übung aus der Bibliothek und passt sie an: Feldgrösse, Teams, Bälle, Tore, Material und Schwierigkeit nach dem Rad der Variation.</p>
     <div class="frow">
       <label class="lbl">Phase<select name="phase">${Object.entries({ auf: "Auffangen", ein: "Einleitung", sp: "Fussball spielen", le: "Fussball spielen lernen", vi: "Vielseitigkeit", aus: "Ausklang" }).map(([k, l]) => opt(k, o.phase, l)).join("")}</select></label>
       <label class="lbl">Ort<select name="place">${opt("hall", o.place, "Halle")}${opt("grass", o.place, "Rasen")}</select></label></div>
     <div class="frow">
       <label class="lbl">Kinder<input type="number" name="n" min="2" max="40" value="${o.n}"></label>
       <label class="lbl">Bälle<input type="number" name="balls" min="0" max="40" value="${o.balls}"></label>
       <label class="lbl">Tore<select name="goals">${opt("", o.goals, "keine")}${opt("mini2", o.goals, "2 Minitore")}${opt("mini4", o.goals, "4 Minitore")}${opt("big", o.goals, "2 grosse Tore")}</select></label></div>
     <div class="frow">
       <label class="lbl">Schwerpunkt<select name="focus">${opt("", o.focus, "egal")}${Object.entries(FOCUS).map(([k, [l]]) => opt(k, o.focus, l)).join("")}</select></label>
       <label class="lbl">Schwierigkeit<select name="diff">${opt("easy", o.diff, "leichter")}${opt("", o.diff, "normal")}${opt("hard", o.diff, "schwerer")}</select></label></div>
     <span class="lbl">Material vorhanden</span>
     <div class="frow chkrow">${chk("cones", "Kegel/Hütchen")}${chk("hoops", "Reifen")}${chk("mats", "Matten/Bank")}${chk("bibs", "Leibchen")}</div>
     <div class="btnrow"><button class="btn" data-g="new">Übung erzeugen</button>${genRes ? `<button class="btn ghost" data-g="again">Andere Variante</button>` : ""}</div>
   </form>
   ${genRes ? `<div class="phase-h" style="--pc:var(${PH[genRes.ph].c})">${PH[genRes.ph].t}<span class="min">${PLACE[genRes.place]} · ${genRes.gen.minutes}</span></div>
     ${exCard(genRes, 0, null, genRes.place, true)}
     <p class="small muted">Basis: ${esc(genRes.gen.baseName)}${genRes.gen.page ? ` (J+S-Manual S. ${esc(genRes.gen.page)})` : ""}. Bitte vor dem Einsatz kurz prüfen.</p>
     <div class="btnrow"><button class="btn" data-gsave>Als eigene Übung speichern</button>${edOn() ? `<button class="btn ghost" data-gedit>Im Editor anpassen</button>` : ""}<button class="btn ghost" data-gbase="${genRes.gen.base}">Originalübung ansehen</button></div>`
    : `<p class="small muted card pad">Noch keine Übung erzeugt.</p>`}`;
  V.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { libMode = b.dataset.mode; render(); });
  const f = V.querySelector("#genf");
  const read = () => { const g = k => f[k].value; genOpts = { phase: g("phase"), place: g("place"), n: +g("n") || 12, balls: +g("balls") || 0, goals: g("goals"),
    focus: g("focus"), diff: g("diff"), cones: f.cones.checked, hoops: f.hoops.checked, mats: f.mats.checked, bibs: f.bibs.checked }; };
  f.onsubmit = e => {
    e.preventDefault(); read();
    const again = e.submitter?.dataset.g === "again";
    genSeed = again ? genSeed + 1 : 1 + Math.floor(Math.random() * 1000);
    if (!again) genSeen = [];
    genRes = generate(state.exercises, { ...genOpts, level: state.team.level, exclude: genSeen }, genSeed);
    if (genRes) { genSeen.push(genRes.gen.base); if (genSeen.length >= 5) genSeen = genSeen.slice(-3); }
    if (!genRes) toast("Keine Übung dieser Phase in der Bibliothek", true);
    render(true);
  };
  const sv = V.querySelector("[data-gsave]");
  if (sv) sv.onclick = () => { const g = genRes; act(async () => { const id = await db.addOwnExercise(g); genRes = null; libMode = "ex"; go({ tab: "uebungen", exercise: id }); }, "Als eigene Übung gespeichert"); };
  const gb = V.querySelector("[data-gbase]"); if (gb) gb.onclick = () => go({ tab: "uebungen", exercise: gb.dataset.gbase });
  const ge = V.querySelector("[data-gedit]"); if (ge) ge.onclick = () => { edEx = edFrom(genRes, true); genTab = "edit"; render(); };
  bindGenTabs();
}

/* ================= Übungs-Editor ================= */
// Eigene Übungen erfassen und ändern: Texte plus Skizze per Fingertipp
let genTab = "gen", edEx = null, edTool = "A", edPend = null, edHist = [];
// Übungs-Editor: nur für Admins (06.11.2026)
const edOn = () => isAdmin();
const genTabs = () => !edOn() ? "" : `<div class="chips" role="group" aria-label="Generator oder Editor">${[["gen", "Übung erzeugen"], ["edit", "Eigene Übung erfassen"]].map(([k, l]) => `<button class="chip" data-gt="${k}" aria-pressed="${genTab === k}">${l}</button>`).join("")}</div>`;
function bindGenTabs() { V.querySelectorAll("[data-gt]").forEach(b => b.onclick = () => { genTab = b.dataset.gt; render(); }); }
const ED_TOOLS = [
  ["A", "Team Rot", "dot a"], ["B", "Team Blau", "dot b"], ["J", "Joker", "dot j"], ["c", "Hütchen", "cone"],
  ["ball", "Ball", "ball"], ["hoop", "Reifen", "hoop"], ["bench", "Bänkli", "bench"], ["m", "Minitor", "mini"], ["G", "Grosses Tor", "goal"],
  ["run", "Laufweg", "arr"], ["pass", "Pass", "arr dash"], ["drib", "Dribbling", "arr wave"], ["shot", "Schuss", "arr shot"],
  ["del", "Löschen", "erase"]];
const ED_ARROWS = ["run", "pass", "drib", "shot"];
function edFrom(e, fromGen) {
  const name = (e?.name || "").replace(/ – angepasst$/, "");
  return { id: !fromGen && e?.id && String(e.id).startsWith("own-") ? e.id : null, name, ph: e?.ph || "sp", place: e?.place || "hall", both: !!e?.both,
    org: e?.org || "", ablauf: e?.ablauf || [e?.offen, e?.ueben].filter(Boolean).join(" "), wett: e?.wett || "", coach: (e?.coach || []).join("\n"), var: e?.var || "",
    items: JSON.parse(JSON.stringify(e?.d?.items || [])), full: !!e?.d?.full, photo: PHOTO_OK(e?.photo) ? e.photo : "", photo_ar: e?.photo_ar || 0 };
}
let edDrag = null;
// Bänkli & Co.: Mittelpunkt und Enden der Längsachse (berücksichtigt die Drehung it[6])
function boxAxis(it) { const cx = it[1] + it[3] / 2, cy = it[2] + it[4] / 2, long = Math.max(it[3], it[4]) / 2;
  const ang = ((+it[6] || 0) + (it[4] > it[3] ? 90 : 0)) * Math.PI / 180, dx = Math.cos(ang) * long, dy = Math.sin(ang) * long;
  return { cx, cy, a: [cx - dx, cy - dy], b: [cx + dx, cy + dy] }; }
function segDist(p, a, b) { const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L));
  return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy); }
const PHOTO_OK = s => typeof s === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
function edSketch() {
  const extra = edDrag && edDrag.to ? [[edTool, edDrag.from[0], edDrag.from[1], edDrag.to[0], edDrag.to[1]]] : [];
  const d = { s: edEx.place === "hall" ? "hall" : "grass", full: edEx.full, items: edEx.items.concat(extra) };
  let svg = drawDiagram(d);
  const st = edDrag?.from || edPend;   // Startpunkt eines Pfeils deutlich markieren
  if (st) svg = svg.replace("</svg>", `<circle cx="${st[0]}" cy="${st[1]}" r="2.8" fill="none" stroke="#D2161E" stroke-width=".9"/><circle cx="${st[0]}" cy="${st[1]}" r=".9" fill="#D2161E"/></svg>`);
  return svg;
}
function viewEditor(modeBar) {
  edEx ||= edFrom(null);
  const x = edEx, opt = (v, cur, l) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`;
  const ta = (k, l, rows, ph) => `<label class="lbl">${l}<textarea name="${k}" rows="${rows}" placeholder="${ph}">${esc(x[k])}</textarea></label>`;
  V.innerHTML = modeBar + genTabs() + `
   <div class="sec-head"><h2>${x.id ? "Eigene Übung bearbeiten" : "Eigene Übung erfassen"}</h2><span class="note">nur für ${esc(state.team.name)}</span></div>
   <form class="card pad stack planf" id="edf">
     <label class="lbl">Name<input name="name" required maxlength="80" value="${esc(x.name)}" placeholder="z. B. Fische fangen"></label>
     <div class="frow">
       <label class="lbl">Phase<select name="ph">${Object.entries({ auf: "Auffangen", ein: "Einleitung", sp: "Fussball spielen", le: "Fussball spielen lernen", vi: "Vielseitigkeit", aus: "Ausklang" }).map(([k, l]) => opt(k, x.ph, l)).join("")}</select></label>
       <label class="lbl">Ort<select name="where">${opt("hall", x.both ? "" : x.place, "Halle")}${opt("grass", x.both ? "" : x.place, "Rasen")}${opt("both", x.both ? "both" : "", "Halle und Rasen")}</select></label></div>
     <div class="edphoto"><span class="lbl">Skizze ${x.photo ? "– ersetzt durch Foto" : "oder Foto"}</span>
       <label class="btn ghost small">${x.photo ? "Anderes Foto" : "📷 Foto statt Skizze"}<input type="file" accept="image/*" id="edpic" hidden></label>
       ${x.photo ? `<button type="button" class="btn ghost small" data-ed="nophoto">Foto entfernen</button>` : ""}</div>
     ${x.photo ? `<img class="exphoto" src="${x.photo}" alt="Foto zur Übung">` : `
     <div class="edtools" role="toolbar" aria-label="Werkzeuge">${ED_TOOLS.map(([k, l, c]) => `<button type="button" class="edtool" data-tool="${k}" aria-pressed="${edTool === k}"><i class="ic ${c}" aria-hidden="true"></i>${l}</button>`).join("")}</div>
     <div class="edfield${ED_ARROWS.includes(edTool) ? " draw" : ""}" id="edfield" aria-label="Spielfeld: tippen, um das gewählte Element zu setzen">${edSketch()}</div>
     <p class="small muted" id="edhint">${edHint()}</p>
     <div class="btnrow"><button type="button" class="btn ghost small" data-ed="undo" ${edHist.length ? "" : "disabled"}>Rückgängig</button>
       <button type="button" class="btn ghost small" data-ed="clear">Skizze leeren</button>
       <label class="chk small"><input type="checkbox" name="full" ${x.full ? "checked" : ""}> Mittellinie und Strafräume</label></div>`}
     ${ta("org", "Organisation", 2, "Feld, Material, Gruppen")}
     ${ta("ablauf", "Ablauf", 4, "Was passiert, Schritt für Schritt")}
     ${ta("wett", "Ziel / Wettkampf", 2, "Wer gewinnt? Was zählt?")}
     ${ta("coach", "Coaching (ein Punkt pro Zeile)", 3, "Kopf hoch\nBeidfüssig")}
     ${ta("var", "Variationen", 2, "leichter, schwerer, andere Regeln")}
     <div class="btnrow"><button class="btn">${x.id ? "Änderungen speichern" : "Übung speichern"}</button><button type="button" class="btn ghost" data-ed="new">Neu beginnen</button></div>
   </form>
   <p class="small muted">Eigene Übungen sieht nur deine Mannschaft. Die Freigabe an andere Mannschaften läuft weiterhin über die Verwaltung.</p>`;
  bindGenTabs();
  V.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { libMode = b.dataset.mode; render(); });
  const f = V.querySelector("#edf"), fld = V.querySelector("#edfield");
  const read = () => { ["name", "org", "ablauf", "wett", "coach", "var"].forEach(k => x[k] = f[k].value); x.ph = f.ph.value;
    x.both = f.where.value === "both"; x.place = x.both ? (x.place === "hall" ? "hall" : "grass") : f.where.value; if (f.full) x.full = f.full.checked; };
  const pic = V.querySelector("#edpic");
  pic.onchange = async () => { const file = pic.files[0]; if (!file) return; read();
    try { const r = await shrinkPhoto(file); x.photo = r.src; x.photo_ar = r.ar; render(); } catch { toast("Foto konnte nicht gelesen werden", true); } };
  if (!fld) { V.querySelector('[data-ed="nophoto"]').onclick = () => { read(); x.photo = ""; x.photo_ar = 0; render(); };
    V.querySelectorAll('[data-ed="new"]').forEach(b => b.onclick = () => { edEx = edFrom(null); edHist = []; edPend = null; render(); });
    f.oninput = () => read(); f.onsubmit = e => { e.preventDefault(); read(); saveEd(); }; return; }
  if (V.querySelector('[data-ed="nophoto"]')) V.querySelector('[data-ed="nophoto"]').onclick = () => { read(); x.photo = ""; render(); };
  const redraw = () => { fld.innerHTML = edSketch(); V.querySelector("#edhint").textContent = edHint(); const u = V.querySelector('[data-ed="undo"]'); u.disabled = !edHist.length; };
  f.oninput = () => { const pl = x.place, fu = x.full; read(); if (pl !== x.place || fu !== x.full) redraw(); };
  V.querySelectorAll("[data-tool]").forEach(b => b.onclick = () => { edTool = b.dataset.tool; edPend = null;
    V.querySelectorAll("[data-tool]").forEach(o => o.setAttribute("aria-pressed", o === b)); fld.classList.toggle("draw", ED_ARROWS.includes(edTool)); redraw(); });
  const pos = ev => { const svg = fld.querySelector("svg"), r = svg.getBoundingClientRect(), cl = (v, a, b) => Math.min(b, Math.max(a, v)), q = v => Math.round(v * 2) / 2;
    return [q(cl((ev.clientX - r.left) / r.width * 110 - 5, 0, 100)), q(cl((ev.clientY - r.top) / r.height * 74 - 5, 0, 64))]; };
  // Pfeile: ziehen (Finger/Maus gedrückt halten) oder zweimal tippen (Start, Ziel)
  fld.onpointerdown = ev => { if (!ED_ARROWS.includes(edTool)) return; ev.preventDefault(); fld.setPointerCapture?.(ev.pointerId); edDrag = { from: edPend || pos(ev), to: null, moved: false }; redraw(); };
  fld.onpointermove = ev => { if (!edDrag) return; const p = pos(ev); if (Math.hypot(p[0] - edDrag.from[0], p[1] - edDrag.from[1]) > 2) { edDrag.to = p; edDrag.moved = true; fld.innerHTML = edSketch(); } };
  fld.onpointerup = ev => {
    if (!edDrag) return; const dr = edDrag; edDrag = null;
    if (dr.moved && dr.to) { edHist.push(JSON.stringify(x.items)); x.items.push([edTool, dr.from[0], dr.from[1], dr.to[0], dr.to[1]]); edPend = null; }
    else if (edPend) { const p = pos(ev); if (Math.hypot(edPend[0] - p[0], edPend[1] - p[1]) > 2) { edHist.push(JSON.stringify(x.items)); x.items.push([edTool, edPend[0], edPend[1], p[0], p[1]]); } edPend = null; }
    else edPend = dr.from;
    redraw();
  };
  fld.onpointercancel = () => { edDrag = null; redraw(); };
  fld.onclick = ev => {
    if (!fld.querySelector("svg") || ED_ARROWS.includes(edTool)) return;
    const [px, py] = pos(ev);
    const push = it => { edHist.push(JSON.stringify(x.items)); if (edHist.length > 40) edHist.shift(); x.items.push(it); };
    if (edTool === "del") {
      let best = -1, bd = 5;
      x.items.forEach((it, i) => { const pts = ED_ARROWS.includes(it[0]) ? [[it[1], it[2]], [it[3], it[4]], [(it[1] + it[3]) / 2, (it[2] + it[4]) / 2]] : ["bench", "mat", "box"].includes(it[0]) ? (({ cx, cy, a, b }) => [[cx, cy], a, b])(boxAxis(it)) : typeof it[1] === "number" ? [[it[1], it[2] ?? 32]] : it[0] === "G" ? [[it[1] === "L" ? 0 : 100, 32]] : [];
        pts.forEach(([a, b]) => { const dd = Math.hypot(a - px, b - py); if (dd < bd) { bd = dd; best = i; } }); });
      if (best >= 0) { edHist.push(JSON.stringify(x.items)); x.items.splice(best, 1); }
    } else if (edTool === "ball") {
      const pl = x.items.find(it => ["A", "B", "J"].includes(it[0]) && Math.hypot(it[1] - px, it[2] - py) < 3.5);
      if (pl) { edHist.push(JSON.stringify(x.items)); pl[3] = pl[3] ? 0 : 1; } else push(["ball", px, py]);
    } else if (edTool === "bench") {   // Bänkli (ca. 4 m): Tippen setzt es quer, jedes Tippen aufs Bänkli dreht es um 45° (auch schräg)
      const bk = x.items.find(it => it[0] === "bench" && (({ a, b }) => segDist([px, py], a, b))(boxAxis(it)) < 2.5);
      if (bk) { edHist.push(JSON.stringify(x.items)); while (bk.length < 6) bk.push(null); bk[6] = ((+bk[6] || 0) + 45) % 180; }
      else push(["bench", Math.max(0, Math.min(86, px - 7)), Math.max(0, Math.min(62, py - 1)), 14, 2.2]);
    } else if (edTool === "G") push(["G", px < 50 ? "L" : "R"]);
    else if (edTool === "m") push(["m", px, py, px < 50 ? 1 : 0]);
    else if (["A", "B", "J"].includes(edTool)) push([edTool, px, py, 0]);
    else push([edTool, px, py]);
    redraw();
  };
  V.querySelectorAll("[data-ed]").forEach(b => b.onclick = () => {
    const k = b.dataset.ed;
    if (k === "undo" && edHist.length) { x.items = JSON.parse(edHist.pop()); edPend = null; redraw(); }
    if (k === "clear" && x.items.length) { edHist.push(JSON.stringify(x.items)); x.items = []; edPend = null; redraw(); }
    if (k === "new") { edEx = edFrom(null); edHist = []; edPend = null; render(); }
  });
  f.onsubmit = e => { e.preventDefault(); read(); saveEd(); };
  function saveEd() {
    if (!x.name.trim()) { toast("Bitte einen Namen eingeben", true); return; }
    const g = { ...x, coach: x.coach.split("\n").map(c => c.trim()).filter(Boolean), d: x.items.length ? { s: x.place === "hall" ? "hall" : "grass", ...(x.full ? { full: true } : {}), items: x.items } : null };
    act(async () => { const id = await db.saveOwnExercise(g); edEx = null; edHist = []; edPend = null; genTab = "gen"; libMode = "ex"; go({ tab: "uebungen", exercise: id }); }, x.id ? "Übung gespeichert" : "Eigene Übung gespeichert");
  }
}
// Foto verkleinern (max. 1000 px, JPEG) – wird direkt in der Übung gespeichert
function shrinkPhoto(file) {
  return new Promise((ok, no) => { const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const k = Math.min(1, 1000 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k);
      const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(im, 0, 0, w, h); URL.revokeObjectURL(url);
      ok({ src: c.toDataURL("image/jpeg", 0.72), ar: +(w / h).toFixed(3) }); };
    im.onerror = () => { URL.revokeObjectURL(url); no(); }; im.src = url; });
}
function edHint() {
  if (edTool === "del") return "Tippe auf ein Element, um es zu entfernen.";
  if (ED_ARROWS.includes(edTool)) return edPend ? "Start gesetzt (roter Ring). Jetzt auf das Ziel tippen." : "Pfeil vom Start zum Ziel ziehen, oder zuerst auf den Start und dann auf das Ziel tippen.";
  if (edTool === "ball") return "Tippe ins Feld für einen Ball. Auf ein Kind tippen gibt ihm einen Ball (nochmals tippen nimmt ihn weg).";
  if (edTool === "bench") return "Tippe ins Feld für ein Bänkli. Jedes Tippen auf ein Bänkli dreht es um 45° (quer, schräg, hochkant).";
  if (edTool === "G") return "Tippe links oder rechts, um ein grosses Tor zu setzen.";
  return "Tippe ins Feld, um das Element zu setzen.";
}

/* ================= Kader ================= */
let shareFor = null;
const APP_URL = location.origin + location.pathname;
function inviteText(p, teamName = state.team.name) {
  const name = (p.display_name || "").split(" ")[0];
  return `Hallo${name ? " " + name : ""}! Du hast jetzt Zugriff auf die Trainer-App der ${teamName} (FC Seuzach).\n\n` +
    `1. Öffne ${APP_URL}\n2. Tippe auf «Erstes Mal hier?»\n3. Gib deine E-Mail ${p.email} ein, wähle ein eigenes Passwort und tippe auf «Konto erstellen»\n\n` +
    `Tipp: Danach im Browser-Menü «Zum Startbildschirm hinzufügen», dann hast du die App wie eine normale App auf dem Handy.`;
}
function shareBox(p, teamName) {
  const t = inviteText(p, teamName), enc = encodeURIComponent(t);
  return `<div class="sharebox"><p class="small lbl">Einladung für ${esc(p.display_name || p.email)}</p>
    <textarea readonly rows="7" id="invtext">${esc(t)}</textarea>
    <div class="btnrow" style="margin-top:6px">
      <a class="btn" href="https://wa.me/?text=${enc}" target="_blank" rel="noopener">Per WhatsApp</a>
      <a class="btn ghost" href="mailto:${esc(p.email)}?subject=${encodeURIComponent("Zugang Trainer-App " + (teamName || state.team.name))}&body=${enc}">Per E-Mail</a>
      <button class="btn ghost" data-copy>Text kopieren</button></div></div>`;
}
let editP = null, openP = null, kaderMode = "kader", statRange = "season";
function statData(range) {
  const td = db.today();
  const start = { season: td.slice(0, 4) + (td.slice(5, 7) >= "07" ? "-08-01" : "-01-01"), d30: new Date(Date.now() - 30 * 864e5).toLocaleDateString("sv-SE"), hall: "2026-10-21" }[range]
    || (+td.slice(5, 7) >= 7 ? td.slice(0, 4) : String(+td.slice(0, 4) - 1)) + "-08-01";
  const trs = state.trainings.filter(t => t.date <= td && t.date >= start && Object.keys(state.attendance[t.id] || {}).length).sort((a, b) => a.date.localeCompare(b.date));
  const kids = state.players.filter(p => p.active !== false);
  const elig = (p, t) => !p.created_at || p.created_at.slice(0, 10) <= t.date || (state.attendance[t.id] || {})[p.id] !== undefined;
  const per = trs.map(t => { const a = state.attendance[t.id] || {}; const e = kids.filter(p => elig(p, t)); return { t, da: e.filter(p => a[p.id]).length, of: e.length }; });
  const byKid = kids.map(p => { const mine = trs.filter(t => elig(p, t)); const da = mine.filter(t => (state.attendance[t.id] || {})[p.id]).length; return { p, da, of: mine.length, pct: mine.length ? da / mine.length : 0 }; })
    .sort((a, b) => b.pct - a.pct || a.p.name.localeCompare(b.p.name, "de"));
  const wd = {}; per.forEach(x => { const k = WD[new Date(x.t.date + "T12:00:00").getDay()]; (wd[k] ||= []).push(x.of ? x.da / x.of : 0); });
  const tot = per.reduce((s, x) => s + x.da, 0), totOf = per.reduce((s, x) => s + x.of, 0);
  return { start, trs, per, byKid, wd, avg: totOf ? tot / totOf : 0, avgKids: per.length ? tot / per.length : 0 };
}
function viewStats() {
  const s = statData(statRange), pct = v => Math.round(v * 100) + "%";
  const lvl = v => v >= .8 ? "ok" : v >= .6 ? "wait" : "bad";
  const W = 340, H = 120, bw = s.per.length ? Math.max(4, Math.min(22, (W - 30) / s.per.length - 3)) : 10, maxN = Math.max(1, ...s.per.map(x => x.of));
  const chart = s.per.length ? `<svg class="statchart" viewBox="0 0 ${W} ${H + 26}" role="img" aria-label="Anwesende Kinder pro Training">
    ${[0, .5, 1].map(f => `<line x1="24" x2="${W}" y1="${H - f * H + 4}" y2="${H - f * H + 4}" class="grid"/><text x="20" y="${H - f * H + 8}" text-anchor="end" class="axis">${Math.round(f * maxN)}</text>`).join("")}
    ${s.per.map((x, i) => { const h = x.da / maxN * H, xx = 28 + i * (bw + 3); return `<rect x="${xx}" y="${H - h + 4}" width="${bw}" height="${h}" rx="2" class="bar ${lvl(x.of ? x.da / x.of : 0)}"><title>${dparts(x.t.date).full}: ${x.da}/${x.of}</title></rect>${i % Math.ceil(s.per.length / 6) === 0 ? `<text x="${xx + bw / 2}" y="${H + 20}" text-anchor="middle" class="axis">${dparts(x.t.date).d}.${dparts(x.t.date).m}</text>` : ""}`; }).join("")}
  </svg>` : `<p class="empty">Noch keine erfassten Trainings in diesem Zeitraum.</p>`;
  return `<div class="chips" role="group" aria-label="Zeitraum">${[["season", "Ganze Saison"], ["hall", "Hallensaison"], ["d30", "Letzte 30 Tage"]].map(([k, l]) => `<button class="chip" data-sr="${k}" aria-pressed="${statRange === k}">${l}</button>`).join("")}</div>
   <div class="tiles">
     <div class="tile"><b>${s.trs.length}</b><span>Trainings erfasst</span></div>
     <div class="tile"><b>${pct(s.avg)}</b><span>Ø Anwesenheit</span></div>
     <div class="tile"><b>${s.avgKids.toFixed(1)}</b><span>Ø Kinder pro Training</span></div>
   </div>
   <section class="card pad stack"><h3>Kinder pro Training</h3>${chart}
     <div class="legend"><span><i class="lg ok"></i>ab 80 %</span><span><i class="lg wait"></i>60–79 %</span><span><i class="lg bad"></i>unter 60 %</span></div>
     ${Object.keys(s.wd).length ? `<p class="small muted">Nach Wochentag: ${Object.entries(s.wd).map(([k, v]) => `${k} ${pct(v.reduce((a, b) => a + b, 0) / v.length)}`).join(" · ")}</p>` : ""}</section>
   <section class="card pad stack"><h3>Pro Kind</h3>
     <div class="kidstats">${s.byKid.map(k => `<div class="ks"><span class="kn">${esc(k.p.name)}</span>
       <span class="kbar"><i class="${lvl(k.pct)}" style="width:${k.of ? k.pct * 100 : 0}%"></i></span>
       <span class="kv">${k.of ? `${k.da}/${k.of} · ${pct(k.pct)}` : "–"}</span></div>`).join("")}</div>
      ${(() => { const rows = s.byKid.map(k => ({ p: k.p, un: unCount(k.p, s.trs), miss: k.of - k.da })).filter(r => r.un).sort((x, y) => y.un - x.un);
        return rows.length ? `<h3 style="margin-top:8px">Unentschuldigt gefehlt</h3><div class="kidstats">${rows.map(r => `<div class="ks abs"><span class="kn">${esc(r.p.name)}</span>
          <span class="kv"><span class="pill warn">${r.un}× unentschuldigt</span> <span class="small muted">von ${r.miss}× gefehlt</span></span></div>`).join("")}</div>` : ""; })()}
     <p class="small muted">Gezählt werden nur Trainings mit erfasster Anwesenheit, und für jedes Kind erst ab seinem Eintritt ins Kader.</p></section>`;
}
const tel = n => n ? `<a href="tel:${esc(n.replace(/[^+\d]/g, ""))}">${esc(n)}</a>` : "";
const mail = e => e ? `<a href="mailto:${esc(e)}">${esc(e)}</a>` : "";
function playerInfo(p) {
  const bd = p.birth_date ? p.birth_date.split("-").reverse().join(".") : "";
  const g = [[p.guardian1_name, p.guardian1_phone, p.guardian1_email], [p.guardian2_name, p.guardian2_phone, p.guardian2_email]]
    .filter(x => x[0]).filter((x, i, arr) => i === 0 || (x.join() !== arr[0].join() && x[0] !== arr[0][0]));
  const facts = [["Geboren", bd], ["Position", p.position], ["Starker Fuss", p.foot], ["Rückennummer", p.jersey ?? ""],
    ["Adresse", [p.street, [p.zip, p.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")]].filter(f => f[1] !== "" && f[1] != null);
  if (!facts.length && !g.length) return "";
  return `<div class="pinfo">${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""}
    ${g.map(([n, t, e]) => `<div class="guard"><b>${esc(n)}</b>${t ? `<span>📞 ${tel(t)}</span>` : ""}${e ? `<span>✉ ${mail(e)}</span>` : ""}</div>`).join("")}</div>`;
}
function importBox() {
  return `<details class="card pad addbox"><summary class="lbl">+ Clubcorner-Spielerliste importieren</summary>
    <div class="stack" style="margin-top:10px"><p class="small">CSV-Export der Spielerliste aus Clubcorner wählen. Bestehende Kinder (gleiche Passnummer) werden aktualisiert, neue hinzugefügt.</p>
    <input type="file" id="ccfile" accept=".csv,text/csv" aria-label="Clubcorner-CSV"><p class="small" id="ccmsg" aria-live="polite"></p></div></details>`;
}
const ORT_KEY = "fcs-nds-ort";
function ndsOrt() { try { return { ...db.NDS_ORT_DEFAULT, ...JSON.parse(localStorage.getItem(ORT_KEY) || "{}") }; } catch (e) { return { ...db.NDS_ORT_DEFAULT }; } }
let ndsP = null;
function ndsBox() {
  const td = db.today(), from = td.slice(0, 4) + (td.slice(5, 7) >= "07" ? "-08-01" : "-01-01"), ort = ndsOrt();
  const r = db.ndsExport(from, td, ort);
  const noNr = crewPeople().filter(p => p.user_id && !p.nds_id).map(p => p.display_name || p.email);
  return `<section class="card pad stack"><div class="sec-head"><h3>NDS-Export</h3><span class="note">J+S-Anwesenheit</span></div>
    <p class="small">Erstellt die CSV-Dateien genau nach den NDS-Vorlagen. Trainings gehen als «Training» (mit Zeit, Dauer, Ort), Turniere als «Wettkampf» (ohne Zeit, Dauer, Ort) hinaus.</p>
    <form class="stack" id="ndsx">
      <span class="lbl">Zeitraum</span>
      <div class="frow"><input id="nfrom" type="date" value="${from}" aria-label="Von"><input id="nto" type="date" value="${td}" aria-label="Bis"></div>
      <span class="lbl">Ort bei Trainings (Halle · Rasen)</span>
      <div class="frow"><input id="ohall" value="${esc(ort.hall)}" aria-label="Ort Halle" placeholder="Ort Halle"><input id="ograss" value="${esc(ort.grass)}" aria-label="Ort Rasen" placeholder="Ort Rasen"></div>
      <span class="lbl">Immer in dieser Reihenfolge exportieren und in der NDS importieren</span>
      <ol class="ndssteps">
        <li><button class="btn" data-kind="akt">1 · Aktivitäten (CSV)</button><span class="small muted">NDS: Kurs → «Aktivitäten» importieren. Ersetzt alle Trainings und Wettkämpfe im Kurs.</span></li>
        <li><button class="btn" data-kind="awk">2 · Anwesenheiten (CSV)</button><span class="small muted">Erst danach. NDS: «Anwesenheitskontrolle» → «Aktionen» → «Anwesenheitskontrolle importieren».</span></li>
      </ol>
      <p class="small muted">Beide Male denselben Zeitraum ab Kursbeginn wählen. Sind die Aktivitäten schon in der NDS und unverändert, genügt Schritt 2.</p>
    </form>
    <p class="small muted">Aktuell seit ${from.split("-").reverse().join(".")}: ${r.trainings} Trainings und ${r.tournaments} Turniere mit Anwesenheit, ${r.kidRows} Kinder- und ${r.leaderRows} Leiter-Zeilen.${r.missing.length ? ` Kinder ohne NDS-Nr. (fehlen im Export): ${r.missing.map(esc).join(", ")}.` : ""}${noNr.length ? ` Trainer ohne NDS-Nr.: ${noNr.map(esc).join(", ")} (unten im Trainerteam eintragen).` : ""}</p>
    <details class="more" ${ndsP ? "open" : ""}><summary>NDS-Personennummern übernehmen</summary>
      <div class="stack" style="margin-top:8px">
        <p class="small muted">In der NDS im Kurs die Teilnehmerliste markieren und kopieren (Personennummer, Name, Vorname, Geburtsdatum …) und hier einfügen. Die App ordnet die Kinder über Name und Geburtsdatum zu.</p>
        <textarea id="ndsp" rows="4" placeholder="100201273  Abbiati  Liam  11.12.2016 …">${esc(ndsP?.text || "")}</textarea>
        <button class="btn ghost" id="ndspchk" type="button">Prüfen</button>
        ${ndsP?.res ? `<div class="small ndsres">
          <p><b>${ndsP.res.matched.length} zugeordnet</b>${ndsP.res.matched.filter(m => m.changed).length ? ` (${ndsP.res.matched.filter(m => m.changed).length} neu)` : ""}: ${ndsP.res.matched.map(m => esc(m.p.name) + " → " + m.nr).join(", ") || "–"}</p>
          ${ndsP.res.missingInNds.length ? `<p class="warnline">Nicht in der NDS gefunden: ${ndsP.res.missingInNds.map(p => esc(p.name)).join(", ")}. Diese Kinder fehlen im Export, bis sie im NDS-Kurs sind.</p>` : ""}
          ${ndsP.res.extraInNds.length ? `<p class="muted">In der NDS, aber nicht im App-Kader: ${ndsP.res.extraInNds.map(e => esc((e.first || "") + " " + (e.last || e.mid))).join(", ")}.</p>` : ""}
          ${ndsP.res.matched.length ? `<button class="btn" id="ndspgo" type="button">Nummern übernehmen</button>` : ""}</div>` : ""}
      </div></details>
    <details class="more"><summary>So geht der Import in der NDS</summary><ol class="small ndsol">
      <li>Die Aktivitäten (Trainings, Wettkämpfe) müssen im J+S-Kurs vorhanden sein, ebenso alle Kinder und Leiter/innen.</li>
      <li><b>Zuerst</b> «Aktivitäten (CSV)» in der NDS unter Aktivitäten importieren. Dieser Import ersetzt alle Aktivitäten im Kurs <b>samt Anwesenheiten</b>. Deshalb müssen in der App alle Trainings und Turniere ab Kursbeginn stehen.</li>
      <li>Danach «Anwesenheiten (CSV)» importieren: Kurs öffnen → Reiter «Anwesenheitskontrolle» → «Aktionen» → «Anwesenheitskontrolle importieren». <b>Achtung:</b> Der Import überschreibt alle Anwesenheiten im Kurs. Darum immer den ganzen Zeitraum ab Kursbeginn exportieren, nie nur die neuen Trainings.</li></ol></details></section>`;
}
let ndsEd = null;
function viewKader() {
  const td = db.today();
  const past = state.trainings.filter(t => t.date <= td && Object.keys(state.attendance[t.id] || {}).length);
  const ap = activePlayers().slice().sort((a, b) => a.name.localeCompare(b.name, "de")), inactive = state.players.filter(p => p.active === false);
  const seg = `<div class="seg" role="tablist" aria-label="Ansicht">${[["kader", "Kader & Team"], ["stats", "Statistik"]].map(([k, l]) => `<button role="tab" data-km="${k}" aria-selected="${kaderMode === k}">${l}</button>`).join("")}</div>`;
  if (kaderMode === "stats") {
    V.innerHTML = (isCoach() ? teamPick() : "") + seg + viewStats();
    V.querySelectorAll("[data-km]").forEach(b => b.onclick = () => { kaderMode = b.dataset.km; render(); });
    bindTeamPick();
    V.querySelectorAll("[data-sr]").forEach(b => b.onclick = () => { statRange = b.dataset.sr; render(true); });
    return;
  }
  V.innerHTML = (isCoach() ? teamPick() : "") + seg + `
   <div class="sec-head"><h2>Kader ${esc(state.team.name)}</h2><span class="note">${ap.length} Kinder</span></div>
   <div class="card list">${ap.map(p => {
     const da = past.filter(t => state.attendance[t.id][p.id]).length, un = unCount(p, past);
     const open = openP === p.id;
     return `<button class="row prow" data-open-p="${p.id}" aria-expanded="${open}" style="grid-template-columns:38px minmax(0,1fr) auto">
       <span class="avatar">${esc(p.name[0] || "?")}</span>
       <span class="mid"><b>${esc(p.name)}</b><span>${[p.year ? "Jg. " + p.year : "", past.length ? da + "/" + past.length + " Trainings" : "", un ? un + "× unentsch." : "", p.nds_id ? "NDS " + esc(p.nds_id) : "ohne NDS-Nr."].filter(Boolean).join(" · ")}</span></span>
       <span class="chev">${open ? "⌄" : "›"}</span></button>
       ${open ? `<div class="pdetail">${playerInfo(p) || `<p class="small muted pad">Keine weiteren Angaben. Importiere die Clubcorner-Liste, um Eltern-Kontakte zu ergänzen.</p>`}
         <div class="btnrow pad" style="margin-top:0;padding-top:0"><button class="btn ghost" data-edit="${p.id}">${editP === p.id ? "Bearbeiten schliessen" : "Bearbeiten"}</button></div></div>` : ""}
       ${open && editP === p.id ? `<form class="inline editp" data-save="${p.id}">
         <input name="name" value="${esc(p.name)}" required aria-label="Name"><input name="year" type="number" min="2010" max="2023" value="${p.year || ""}" aria-label="Jahrgang" placeholder="Jahrgang">
         <input name="nds" value="${esc(p.nds_id || "")}" inputmode="numeric" placeholder="NDS-Personennummer" aria-label="NDS-Personennummer">
         <input name="pass" value="${esc(p.pass_nr || "")}" inputmode="numeric" placeholder="Passnummer (Clubcorner)" aria-label="Clubcorner-Passnummer">
         <button class="btn">Speichern</button><button type="button" class="btn ghost" data-off="${p.id}">Austragen</button></form>` : ""}`; }).join("") || '<p class="empty">Noch keine Kinder eingetragen. Füge das erste unten hinzu.</p>'}</div>
   <form class="inline card pad" id="addp"><input id="pn" placeholder="Vorname (Nachname-Initial)" required aria-label="Name" autocomplete="off">
     <input id="py" type="number" min="2010" max="2023" placeholder="Jahrgang" aria-label="Jahrgang">
     <input id="pnds" inputmode="numeric" placeholder="Passnummer (Clubcorner)" aria-label="Clubcorner-Passnummer"><button class="btn">Kind hinzufügen</button></form>
   <p class="small muted">Tipp zum Datenschutz: Vorname und Initial reichen, zum Beispiel «Luca M.».</p>
   ${inactive.length ? `<details class="card pad"><summary class="lbl">Ausgetragene Kinder (${inactive.length})</summary><div class="list">${inactive.map(p => `<div class="row static" style="grid-template-columns:minmax(0,1fr) auto"><span class="mid"><b>${esc(p.name)}</b></span><button class="linkbtn" data-on="${p.id}">Wieder aufnehmen</button></div>`).join("")}</div></details>` : ""}
   ${isAdmin() ? importBox() + ndsBox() : ""}
   <div class="sec-head"><h2>Trainerteam</h2><span class="note">${state.people.length} Personen</span></div>
   <div class="card list">${state.people.map((p, i) => `<div class="row static" style="grid-template-columns:minmax(0,1fr) auto">
      <span class="mid"><b>${esc(p.display_name || p.email)}</b><span>${esc(p.email)} · ${ROLE_NAME[p.role] || "Trainer/in"}</span>
        ${p.user_id ? `<span>NDS-Nr.: ${p.nds_id ? esc(p.nds_id) : "<i>fehlt</i>"}${isAdmin() || p.user_id === state.user?.id ? ` · <button class="linkbtn" data-ndsed="${i}">${ndsEd === i ? "Schliessen" : "Eintragen"}</button>` : ""}</span>` : ""}
        ${(() => { const can = isAdmin() || (p.user_id && p.user_id === state.user?.id), D = [1, 2, 3, 4, 5, 6, 0], dn = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
          return `<span class="days" aria-label="Einsatztage">Einsatz: ${D.map(d => `<button class="day" ${can ? "" : "disabled"} data-pday="${i}" data-d="${d}" aria-pressed="${(p.default_days || []).includes(d)}">${dn[d]}</button>`).join("")}</span>`; })()}
        ${ndsEd === i ? `<form class="inline" data-ndsf="${i}" style="margin-top:6px"><input name="nr" inputmode="numeric" value="${esc(p.nds_id || "")}" placeholder="NDS-Personennummer" aria-label="NDS-Personennummer"><button class="btn">Speichern</button></form>` : ""}</span>
      <span class="stackr"><span class="pill ${p.pending ? "wait" : "ok"}">${p.pending ? "eingeladen" : "aktiv"}</span>
      ${canInvite() && p.pending ? `<button class="linkbtn" data-share="${i}">${shareFor === p.email ? "Schliessen" : "Einladung senden"}</button>` : ""}
      ${isAdmin() && p.email !== state.user?.email ? `<button class="linkbtn" data-rm="${i}">Entfernen</button>` : ""}</span></div>
      ${shareFor === p.email ? shareBox(p) : ""}`).join("")}</div>
   <section class="card pad stack planf">
     <h3>Einsatz und Abwesenheiten</h3>
     <p class="small muted">Einsatztage oben bei jeder Person antippen (z. B. Mi und Sa). An diesen Tagen gilt man als «dabei». Abweichungen trägt jede/r im Training oder Turnier selbst ein, oder hier für einen ganzen Zeitraum.</p>
     ${state.user?.id && state.people.some(p => p.user_id === state.user.id) ? `<form class="stack" id="absf"><span class="lbl">Ich bin abwesend</span>
       <div class="frow"><input type="date" name="from" required aria-label="von"><input type="date" name="to" required aria-label="bis"></div>
       <input name="note" placeholder="Grund (optional), z. B. Ferien"><button class="btn ghost">Abwesenheit eintragen</button></form>` : ""}
     ${isAdmin() ? `<form class="stack" id="minf"><span class="lbl">Warnung, wenn weniger Trainer dabei sind als</span>
       <div class="frow"><input type="number" name="n" min="0" max="10" value="${state.team.minTrainers ?? 2}" aria-label="Mindestanzahl Trainer"><button class="btn ghost">Speichern</button></div></form>` : ""}
   </section>
   ${canInvite() ? `<form class="inline card pad" id="inv">
      <input id="ie" type="email" required placeholder="E-Mail der Trainerin / des Trainers" aria-label="E-Mail">
      <input id="iname" placeholder="Name" aria-label="Name">
      <select id="irole" aria-label="Rolle"><option value="trainer">Trainer/in</option>${isAdmin() ? `<option value="admin">Admin (darf einladen)</option>` : ""}</select>
      <button class="btn">Einladen</button></form>
      <p class="small muted">«Einladen» schaltet die E-Mail frei. Danach schickst du der Person die Einladungsnachricht (per WhatsApp, E-Mail oder kopiert). Sie öffnet die App, tippt auf «Erstes Mal hier?» und erstellt mit genau dieser E-Mail ein Konto mit eigenem Passwort.</p>` : ""}
   ${state.mode === "cloud" ? `<details class="card pad addbox"><summary class="lbl">Mein Passwort festlegen / ändern</summary>
      <form class="inline" id="mypw" style="margin-top:10px"><input id="mypw1" type="password" minlength="8" required placeholder="Neues Passwort (mind. 8 Zeichen)" autocomplete="new-password" aria-label="Neues Passwort"><button class="btn">Speichern</button></form></details>
      <button class="btn ghost" data-out>Abmelden (${esc(state.user.email)})</button>` : `<button class="btn ghost" data-reset>Demo-Daten zurücksetzen</button>`}`;
  V.querySelectorAll("[data-km]").forEach(b => b.onclick = () => { kaderMode = b.dataset.km; render(); });
  bindTeamPick();
  V.querySelectorAll("[data-cockpit]").forEach(b => b.onclick = () => go({ tab: "cockpit" }));
  V.querySelector("#addp").onsubmit = e => { e.preventDefault(); const n = V.querySelector("#pn").value.trim(); if (n) act(() => db.addPlayer(n, +V.querySelector("#py").value || null, V.querySelector("#pnds").value), n + " hinzugefügt"); };
  V.querySelectorAll("[data-open-p]").forEach(b => b.onclick = () => { const id = b.dataset.openP; openP = openP === id ? null : id; if (openP !== id) editP = null; render(true); });
  V.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => { editP = editP === b.dataset.edit ? null : b.dataset.edit; render(true); });
  V.querySelectorAll("[data-save]").forEach(f => f.onsubmit = e => { e.preventDefault(); const id = f.dataset.save; editP = null;
    act(() => db.updatePlayer(id, { name: f.name.value.trim(), year: +f.year.value || null, nds_id: f.nds.value.trim() || null, ...(f.pass ? { pass_nr: f.pass.value.trim() || null } : {}) }), "Gespeichert"); });
  const cc = V.querySelector("#ccfile");
  if (cc) cc.onchange = async () => {
    const f = cc.files[0]; if (!f) return; const msg = V.querySelector("#ccmsg");
    try {
      const list = db.parseClubcorner(await f.arrayBuffer());
      msg.textContent = `${list.length} Kinder gefunden, importiere …`;
      const r = await db.importPlayers(list);
      toast(`${r.added} neu, ${r.updated} aktualisiert`); render(true);
    } catch (e) { console.error(e); msg.textContent = e.message || String(e); }
  };
  const pc = V.querySelector("#ndspchk");
  if (pc) pc.onclick = () => { const text = V.querySelector("#ndsp").value; const list = db.parseNdsPersons(text);
    if (!list.length) { toast("Keine NDS-Personen erkannt – braucht Personennummer, Name, Vorname und Geburtsdatum", true); return; }
    ndsP = { text, res: db.matchNdsPersons(list) }; render(true); };
  const pg = V.querySelector("#ndspgo");
  if (pg) pg.onclick = () => { const res = ndsP.res; ndsP = null; act(async () => { const k = await db.applyNdsPersons(res); toast(`${k} NDS-Nummern übernommen`); }); };
  const nx = V.querySelector("#ndsx");
  if (nx) nx.onsubmit = e => {
    e.preventDefault();
    const kind = e.submitter?.dataset.kind || "awk", f = V.querySelector("#nfrom").value, t = V.querySelector("#nto").value;
    const ort = { hall: V.querySelector("#ohall").value.trim(), grass: V.querySelector("#ograss").value.trim() };
    if (!ort.hall || !ort.grass) { toast("Bitte beide Orte ausfüllen – bei Trainings Pflicht", true); return; }
    try { localStorage.setItem(ORT_KEY, JSON.stringify(ort)); } catch (x) {}
    const r = kind === "akt" ? db.ndsActivities(f, t, ort) : db.ndsExport(f, t, ort);
    if (kind === "awk" && !r.rows) { toast("Keine erfassten Anwesenheiten im gewählten Zeitraum", true); return; }
    if (kind === "akt" && !r.trainings && !r.tournaments) { toast("Keine Trainings oder Turniere im gewählten Zeitraum", true); return; }
    const url = URL.createObjectURL(new Blob([r.csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `${kind === "akt" ? "aktivitaeten" : "anwesenheitskontrolle"}_${f}_${t}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(kind === "akt" ? `${r.trainings} Trainings, ${r.tournaments} Wettkämpfe exportiert` : `${r.trainings} Trainings, ${r.tournaments} Turniere · ${r.rows} Zeilen exportiert`);
  };
  V.querySelectorAll("[data-off]").forEach(b => b.onclick = () => { editP = null; act(() => db.setPlayerActive(b.dataset.off, false), "Ausgetragen"); });
  V.querySelectorAll("[data-on]").forEach(b => b.onclick = () => act(() => db.setPlayerActive(b.dataset.on, true), "Wieder aufgenommen"));
  const inv = V.querySelector("#inv");
  if (inv) inv.onsubmit = e => { e.preventDefault(); const em = V.querySelector("#ie").value.trim().toLowerCase(); shareFor = em;
    act(() => db.inviteTrainer(em, V.querySelector("#iname").value.trim(), V.querySelector("#irole").value), "Freigeschaltet – jetzt Einladung senden"); };
  V.querySelectorAll("[data-pday]").forEach(b => b.onclick = () => { const p = state.people[+b.dataset.pday], d = +b.dataset.d, cur = p.default_days || [];
    act(() => db.setMemberDays(p, cur.includes(d) ? cur.filter(x => x !== d) : [...cur, d].sort()), "Einsatztage gespeichert"); });
  const af = V.querySelector("#absf");
  if (af) af.onsubmit = e => { e.preventDefault(); if (af.to.value < af.from.value) { toast("«bis» liegt vor «von»", true); return; }
    act(async () => { const k = await db.setAbsence(state.user.id, af.from.value, af.to.value, af.note.value.trim()); toast(k ? `Abwesend bei ${k} Terminen eingetragen` : "Keine Termine in diesem Zeitraum"); }); };
  const mf = V.querySelector("#minf");
  if (mf) mf.onsubmit = e => { e.preventDefault(); act(() => db.setMinTrainers(Math.max(0, +mf.n.value || 0)), "Gespeichert"); };
  V.querySelectorAll("[data-ndsed]").forEach(b => b.onclick = () => { ndsEd = ndsEd === +b.dataset.ndsed ? null : +b.dataset.ndsed; render(true); });
  V.querySelectorAll("[data-ndsf]").forEach(f => f.onsubmit = e => { e.preventDefault(); const p = state.people[+f.dataset.ndsf]; ndsEd = null; act(() => db.setMemberNds(p.user_id, f.nr.value), "NDS-Nr. gespeichert"); });
  V.querySelectorAll("[data-share]").forEach(b => b.onclick = () => { const p = state.people[+b.dataset.share]; shareFor = shareFor === p.email ? null : p.email; render(true); });
  const cp = V.querySelector("[data-copy]");
  if (cp) cp.onclick = async () => { const ta = V.querySelector("#invtext");
    try { await navigator.clipboard.writeText(ta.value); toast("Text kopiert"); } catch (e) { ta.select(); toast("Text markiert – jetzt kopieren"); } };
  V.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => {
    if (b.dataset.armed) act(() => db.removeMember(state.people[+b.dataset.rm]), "Entfernt");
    else { b.dataset.armed = 1; b.textContent = "Sicher? Nochmals tippen"; }
  });
  const mp = V.querySelector("#mypw");
  if (mp) mp.onsubmit = e => { e.preventDefault(); act(() => db.setPassword(V.querySelector("#mypw1").value), "Passwort gespeichert"); };
  const out = V.querySelector("[data-out]"); if (out) out.onclick = () => db.signOut();
  const rs = V.querySelector("[data-reset]"); if (rs) rs.onclick = () => { db.resetDemo(); toast("Demo zurückgesetzt"); };
}

/* ================= Turniere ================= */
let tOpen = null, tEdit = null, tImp = null;
function tourRow(u) {
  const d = dparts(u.date), c = attCount(u), open = tOpen === u.id;
  return `<div class="row turn static">
      <span class="date tour"><span class="dw">${d.wd}</span><br><span class="dd">${d.d}</span><br><span class="dm">${d.m} ${String(d.y).slice(2)}</span></span>
      <span class="mid"><b>${esc(u.name)}</b><span>${u.time ? esc(u.time) + " · " : ""}${esc(u.place)}</span>${u.org || u.cat ? `<span>${[u.org && "Veranstalter: " + esc(u.org), esc(u.cat || "")].filter(Boolean).join(" · ")}</span>` : ""}
        ${crewChip(u)}${u.status !== "abgesagt" ? `<button class="linkbtn tattbtn" data-topen="${u.id}">${open ? "Schliessen" : c ? `Trainer & Anwesenheit: ${c} Kinder` : "Trainer & Anwesenheit"}</button>` : ""}</span>
      <span class="stackr">${isAdmin() ? `<select class="stsel" data-st="${u.id}" aria-label="Status">${["eingeteilt", "angemeldet", "Warteliste", "abgesagt"].map(s => `<option ${s === u.status ? "selected" : ""}>${s}</option>`).join("")}</select>
        <button class="linkbtn" data-tedit="${u.id}">${tEdit === u.id ? "Schliessen" : "Bearbeiten"}</button>
        <button class="linkbtn" data-del="${u.id}">Löschen</button>` : `<span class="pill ${ST[u.status] || "open"}">${esc(u.status)}</span>`}</span></div>
      ${tEdit === u.id ? `<form class="planf stack tatt" data-tsave="${u.id}">
        <input name="name" value="${esc(u.name)}" required aria-label="Name">
        <div class="frow"><input type="date" name="date" value="${u.date}" required aria-label="Datum"><input name="time" value="${esc(u.time || "")}" placeholder="Zeit" aria-label="Zeit"></div>
        <div class="frow"><input name="place" value="${esc(u.place || "")}" placeholder="Ort" aria-label="Ort"><input name="org" value="${esc(u.org || "")}" placeholder="Veranstalter" aria-label="Veranstalter"></div>
        <input name="cat" value="${esc(u.cat || "")}" placeholder="Kategorie / Stärkeklasse" aria-label="Kategorie">
        <button class="btn">Speichern</button></form>` : ""}
      ${open ? `<div class="tatt">${crewSection(u)}${attSection(u.id)}</div>` : ""}`;
}
function viewTurniere() {
  const td = db.today();
  const all = state.tournaments.slice().sort((a, b) => a.date.localeCompare(b.date));
  const list = all.filter(u => u.date >= td), past = all.filter(u => u.date < td).reverse();
  const cnt = s => list.filter(u => u.status === s).length;
  V.innerHTML = `
   <div class="sec-head"><h2>Turniere</h2><span class="note">${cnt("eingeteilt") + cnt("angemeldet")} fix · ${cnt("Warteliste")} Warteliste</span></div>
   <div class="card list">${list.map(tourRow).join("") || '<p class="empty">Keine kommenden Turniere.</p>'}</div>
   ${past.length ? `<details class="card pad" ${past.some(u => u.id === tOpen) ? "open" : ""}><summary class="lbl">Vergangene Turniere (${past.length}) · Anwesenheit nachtragen</summary><div class="list">${past.map(tourRow).join("")}</div></details>` : ""}
   ${isAdmin() ? `<details class="card pad" ${tImp ? "open" : ""}><summary class="lbl">Turniere einlesen (Excel / CSV)</summary>
     <div class="planf stack">
       <p class="small muted">In Excel die Zeilen mit Kopfzeile markieren (z. B. Datum, Zeit, Turnier, Ort, Veranstalter, Status), kopieren und hier einfügen. Oder eine CSV-Datei wählen. Bereits erfasste Turniere (gleiches Datum und Name) werden übersprungen.</p>
       <textarea id="timp" rows="5" placeholder="Hier einfügen …">${esc(tImp?.text || "")}</textarea>
       <input type="file" id="tfile" accept=".csv,.txt,text/csv" aria-label="CSV-Datei">
       ${tImp?.list ? (tImp.list.length ? `<div class="card list impprev">${tImp.list.map(u => `<div class="row static" style="grid-template-columns:auto minmax(0,1fr)"><span class="small"><b>${u.date.split("-").reverse().join(".")}</b>${u.time ? "<br>" + esc(u.time) : ""}</span><span class="mid"><b>${esc(u.name)}</b><span>${esc(u.place || "Ort offen")}${u.org ? " · " + esc(u.org) : ""} · ${esc(u.status)}</span></span></div>`).join("")}</div>
         <button class="btn" id="timpgo">${tImp.list.length} Turniere übernehmen</button>` : `<p class="small" style="color:var(--red-ink)">Keine Turniere erkannt. Braucht mindestens eine Spalte mit Datum und eine mit dem Namen.</p>`) : ""}
       <button class="btn ghost" id="timpchk">Prüfen</button></div></details>
   <form class="inline card pad" id="addu"><input id="un" placeholder="Name des Turniers" required aria-label="Name"><input id="ud" type="date" required aria-label="Datum">
     <input id="ut" placeholder="Zeit, z. B. 10:00–12:00" aria-label="Zeit"><input id="uo" placeholder="Ort" aria-label="Ort">
     <select id="us" aria-label="Status"><option>angemeldet</option><option>eingeteilt</option><option>Warteliste</option></select><button class="btn">Turnier anlegen</button></form>` : ""}`;
  if (!isAdmin()) { V.querySelectorAll("[data-topen]").forEach(b => b.onclick = () => { tOpen = tOpen === b.dataset.topen ? null : b.dataset.topen; render(true); }); bindAtt(); return; }
  V.querySelector("#addu").onsubmit = e => { e.preventDefault(); act(() => db.addTournament({ name: V.querySelector("#un").value.trim(), date: V.querySelector("#ud").value, time: V.querySelector("#ut").value.trim(), place: V.querySelector("#uo").value.trim() || "Ort offen", status: V.querySelector("#us").value }), "Turnier angelegt"); };
  V.querySelectorAll("[data-st]").forEach(s => s.onchange = () => act(() => db.setTournamentStatus(s.dataset.st, s.value), "Status gespeichert"));
  V.querySelectorAll("[data-tedit]").forEach(b => b.onclick = () => { tEdit = tEdit === b.dataset.tedit ? null : b.dataset.tedit; render(true); });
  V.querySelectorAll("[data-tsave]").forEach(f => f.onsubmit = e => { e.preventDefault(); const id = f.dataset.tsave; tEdit = null;
    act(() => db.updateTournament(id, { name: f.name.value.trim(), date: f.date.value, time: f.time.value.trim(), place: f.place.value.trim(), org: f.org.value.trim(), cat: f.cat.value.trim() }), "Turnier gespeichert"); });
  const chk = () => { const text = V.querySelector("#timp").value; tImp = { text, list: db.parseTournaments(text) }; render(true); };
  V.querySelector("#timpchk").onclick = chk;
  V.querySelector("#tfile").onchange = async e => { const f = e.target.files[0]; if (!f) return; const buf = await f.arrayBuffer();
    let text = new TextDecoder("utf-8").decode(buf); if (text.includes("\uFFFD")) text = new TextDecoder("windows-1252").decode(buf);
    V.querySelector("#timp").value = text.replace(/^\uFEFF/, ""); chk(); };
  const go = V.querySelector("#timpgo");
  if (go) go.onclick = () => { const list = tImp.list; tImp = null; act(async () => { const r = await db.importTournaments(list); toast(`${r.added} Turniere übernommen${r.skipped ? `, ${r.skipped} schon vorhanden` : ""}`); }); };
  V.querySelectorAll("[data-topen]").forEach(b => b.onclick = () => { tOpen = tOpen === b.dataset.topen ? null : b.dataset.topen; render(true); });
  bindAtt();
  V.querySelectorAll("[data-del]").forEach(b => b.onclick = () => {
    if (b.dataset.armed) act(() => db.deleteTournament(b.dataset.del), "Gelöscht");
    else { b.dataset.armed = 1; b.textContent = "Sicher? Nochmals tippen"; }
  });
}

/* ================= Wissen ================= */
let dq = "";
function docsSection() {
  if (state.mode === "demo") return `<section class="card pad stack"><h3>Dokumente</h3><p class="small muted">Die Dokumenten-Ablage mit den Kurs-PDFs gibt es nur in der echten App mit Login.</p></section>`;
  const docs = state.documents.filter(d => !dq || (d.title + " " + d.category).toLowerCase().includes(dq.toLowerCase()));
  const cats = [...new Set(state.documents.map(d => d.category))];
  const groups = [...new Set(docs.map(d => d.category))];
  const mb = b => b ? (b / 1048576 >= 1 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB") : "";
  return `<section class="card pad stack" id="docs">
    <div class="sec-head"><h3>Dokumente</h3><span class="note">${state.documents.length} PDFs</span></div>
    ${state.documents.length > 5 ? `<input class="search" id="dq" type="search" placeholder="Dokument suchen" value="${esc(dq)}" aria-label="Dokument suchen">` : ""}
    ${groups.map(g => `<div class="docgroup"><div class="doccat">${esc(g)}</div>
      ${docs.filter(d => d.category === g).map(d => `<div class="docrow">
        <a class="doclink" href="${esc(state.docUrls[d.file_path] || "#")}" target="_blank" rel="noopener">
          <span class="pdf" aria-hidden="true">PDF</span><span class="dt"><b>${esc(d.title)}</b><span>${mb(d.size_bytes)}</span></span></a>
        ${isAdmin() ? `<button class="linkbtn" data-deldoc="${d.id}">Löschen</button>` : ""}</div>`).join("")}</div>`).join("")
      || `<p class="small muted">${state.documents.length ? "Kein Dokument passt zur Suche." : "Noch keine Dokumente. " + (isAdmin() ? "Lade das erste unten hoch." : "Der Admin kann hier PDFs ablegen.")}</p>`}
    ${isAdmin() ? `<details class="addbox" ${state.documents.length ? "" : "open"}><summary class="lbl">+ PDFs hochladen</summary>
      <form id="upl" class="stack" style="margin-top:10px">
        <input id="ufile" type="file" accept="application/pdf" multiple required aria-label="PDF-Dateien">
        <input id="ucat" list="ucats" placeholder="Kategorie, z. B. J+S-Manuals" value="${esc(cats[0] || "J+S-Manuals")}" aria-label="Kategorie" required>
        <datalist id="ucats">${[...new Set([...cats, "J+S-Manuals", "Übungssammlungen", "Verein & Organisation", "Turniere & Spielbetrieb"])].map(c => `<option value="${esc(c)}">`).join("")}</datalist>
        <p class="small muted">Mehrere Dateien auf einmal möglich. Der Titel wird aus dem Dateinamen gebildet, max. 50 MB pro Datei.</p>
        <button class="btn">Hochladen</button><p class="small" id="uplmsg" aria-live="polite"></p></form></details>` : ""}
  </section>`;
}
function bindDocs() {
  const dqi = V.querySelector("#dq");
  if (dqi) dqi.oninput = () => { dq = dqi.value; const p = dqi.selectionStart; render(true); const n = V.querySelector("#dq"); n.focus(); n.setSelectionRange(p, p); };
  V.querySelectorAll("[data-deldoc]").forEach(b => b.onclick = () => {
    if (b.dataset.armed) act(() => db.deleteDocument(state.documents.find(d => d.id === b.dataset.deldoc)), "Dokument gelöscht");
    else { b.dataset.armed = 1; b.textContent = "Sicher? Nochmals tippen"; }
  });
  const f = V.querySelector("#upl");
  if (f) f.onsubmit = async e => {
    e.preventDefault();
    const files = [...V.querySelector("#ufile").files], cat = V.querySelector("#ucat").value.trim() || "Allgemein", msg = V.querySelector("#uplmsg"), btn = f.querySelector(".btn");
    btn.disabled = true; let ok = 0;
    for (const [i, file] of files.entries()) {
      msg.textContent = `Lade ${i + 1} von ${files.length}: ${file.name} …`;
      const title = file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
      try { await db.uploadDocument(file, title, cat); ok++; }
      catch (err) { console.error(err); toast(file.name + ": " + (err.message || err), true); }
    }
    toast(ok + " von " + files.length + " hochgeladen"); render(true);
  };
}
function rulesSection() {
  if (state.team.level === "F") return `<details class="card pad rules"><summary><h3>Turnierregeln Kat. F <span class="muted small">BRACK.CH play more football</span></h3></summary>
    <div class="rgrid">
      <div class="rbox"><b>Kleinfeld 3 vs. 3</b><ul>
        <li>Feld ca. 25 × 20 m, Mini-Tore mind. 1.2 × 0.8 m (2 m vor der Linie), keine Torhüter</li>
        <li>Anspiel, Abstoss und Eckball von der Mitte der Torlinie, flach als Pass oder Dribbling</li>
        <li>Ball im Aus: sofort mit Ersatzball aus der Zone weiter. Wer zuletzt berührt hat, holt den Ball (Team kurz in Unterzahl)</li>
        <li>Kein Penalty, Freistösse indirekt, Gegner 5 Kinderschritte weg</li>
        <li>Nach einem Tor mit dem Ball aus dem Tor weiter, Wechsel idealerweise nach jedem Tor</li></ul></div>
      <div class="rbox"><b>Grossfeld 4 vs. 4</b><ul>
        <li>Feld ca. 30 × 25 m, 5-m-Tore, Strafraum 8 m (ganze Breite)</li>
        <li>Mit Torhüter/in, wird jede Spielrunde gewechselt</li>
        <li>Anspiel in der Mitte, Abstoss aus der Hand im Strafraum. Legt die Torhüterin den Ball hin: führen und passen</li>
        <li>Eckball von der Fahne (kein direktes Tor), Penalty 2 Kinderschritte hinter der Strafraumlinie</li>
        <li>Wechsel nach Zeit (alle 2, 4 oder 6 Min.), alle spielen gleich lang</li></ul></div>
      <div class="rbox"><b>Turnier</b><ul>
        <li>6–12 Teams zu optimal 5–6 Kindern, 5–7 Spielrunden nach Rotation, ca. 120 Min.</li>
        <li>Spieldauer 12 Min., Pause 3 Min., nach 3–4 Runden 5–10 Min.</li>
        <li>Ball Grösse 4 (290 g)</li></ul></div>
      <div class="rbox"><b>Für alle</b><ul>
        <li>Kein Offside, keine Strafen, keine Rangliste</li>
        <li>Kinder regeln das Spiel selbst. Strittig: Schere-Stein-Papier</li>
        <li>Schienbeinschoner Pflicht, keine Stollenschuhe, Spielerkarte (clubcorner)</li>
        <li>Shakehands nach jedem Spiel, Trainer in der Coachingzone, Eltern in der Zuschauerzone</li></ul></div>
    </div><p class="small muted">Zusammenfassung der Ausführungsbestimmungen Kat. F (football.ch). Massgebend ist das Original-Dokument.</p></details>`;
  if (state.team.level === "G") return `<details class="card pad rules"><summary><h3>Turnierregeln Kat. G <span class="muted small">BRACK.CH play more football</span></h3></summary>
    <div class="rgrid">
      <div class="rbox"><b>Spiel 2 vs. 2</b><ul>
        <li>Kleinfeld ca. 20 × 15 m, Mini-Tore (mind. 1.2 × 0.8 m), ersatzweise Stangen, Pylonen oder umgekippte 5-m-Tore</li>
        <li>Keine Torspieler/innen</li>
        <li>Anspiel, Abstoss und Eckball neben dem Tor von der Torlinie, flach als Pass oder Dribbling</li>
        <li>Ball im Aus: mit dem nächsten Ersatzball weiter, Einwurf mit dem Fuss (Pass oder Dribbling)</li>
        <li>Nach einem Tor mit dem Ball aus dem Tor weiter, das Team mit dem Tor geht in die eigene Hälfte zurück</li></ul></div>
      <div class="rbox"><b>Fair und einfach</b><ul>
        <li>Kein Penalty, Freistösse indirekt, Gegner 5 Kinderschritte weg</li>
        <li>Kein Abseits, keine Strafen, keine Rangliste</li>
        <li>Kinder regeln das Spiel selbst. Strittig: Schere-Stein-Papier</li>
        <li>Wechsel idealerweise nach jedem Tor</li></ul></div>
      <div class="rbox"><b>Turnier</b><ul>
        <li>Teams zu 3–4 Kindern, 6–8 Spielrunden nach Rotation, ca. 120 Min.</li>
        <li>Pause 3 Min. zwischen den Runden, 5–10 Min. nach 3–4 Runden</li>
        <li>Vielseitigkeitsposten (3 vs. 3) im Wechsel mit dem Spiel, z. B. Hütchen belegen, Würfelstafette, Fangis</li>
        <li>Ball Grösse 3 oder 4 (290 g)</li></ul></div>
      <div class="rbox"><b>Für alle</b><ul>
        <li>Schienbeinschoner Pflicht, keine Stollenschuhe</li>
        <li>Shakehands nach jedem Spiel</li>
        <li>Trainer und Wechselkinder in der Coachingzone, Eltern in der Zuschauerzone</li></ul></div>
    </div><p class="small muted">Zusammenfassung der Ausführungsbestimmungen Kat. G (football.ch). Massgebend ist das Original-Dokument.</p></details>`;
  return `<details class="card pad rules"><summary><h3>Turnierregeln Kat. E${state.team.level === "EW" ? " / FF-12 (Juniorinnen)" : ""} <span class="muted small">BRACK.CH play more football</span></h3></summary>
    <div class="rgrid">
      <div class="rbox"><b>Kleinfeld 3 vs. 3</b><ul>
        <li>Feld 25–30 × 20–25 m, Mini-Tore</li><li>Spieldauer 8–10 Min.</li>
        <li>Anspiel, Abstoss, Eckball und Einwurf flach mit dem Fuss, als Pass oder Dribbling</li>
        <li>Ball im Aus: sofort mit Ersatzball weiter. Wer zuletzt berührt hat, holt den Ball (Team kurz in Unterzahl)</li>
        <li>Kein Penalty, Freistösse indirekt, Gegner 5 Kinderschritte weg</li>
        <li>Wechsel idealerweise nach jedem Tor</li></ul></div>
      <div class="rbox"><b>Grossfeld 6 vs. 6</b><ul>
        <li>Feld 43–48 × 25–30 m, 5-m-Tore, Strafraum 10 m</li><li>Spieldauer 15 Min., mit Torspieler/in</li>
        <li>Mind. 2 verschiedene Torspieler/innen pro Turnier, Rückpass nicht in die Hände</li>
        <li>Abstoss als Abwurf aus den Händen. Legt die Torspielerin den Ball auf den Boden: führen und passen</li>
        <li>Penalty 2 Kinderschritte vor der Strafraumlinie, Freistösse indirekt</li>
        <li>Jedes Kind in den ersten 2 Runden insgesamt mind. 15 Min. im 6 vs. 6</li></ul></div>
      <div class="rbox"><b>Turnier</b><ul>
        <li>4 Teams, 6 Spielrunden nach Rotation, ca. 120 Min.</li>
        <li>Pause 3 Min. zwischen den Runden, 5–10 Min. nach 3 Runden</li>
        <li>Teamgrösse optimal 8–9 Kinder, Ball Grösse 4</li></ul></div>
      <div class="rbox"><b>Für alle</b><ul>
        <li>Kein Abseits, keine Strafen, keine Ranglisten</li>
        <li>Kinder regeln das Spiel selbst. Strittig: Schere-Stein-Papier</li>
        <li>Schienbeinschoner Pflicht, keine Stollenschuhe</li>
        <li>Shakehands nach jedem Spiel, Trainer in der Coachingzone, Eltern in der Zuschauerzone</li></ul></div>
    </div><p class="small muted">Zusammenfassung der Ausführungsbestimmungen Kat. E / FF12. Massgebend ist das Original-Dokument.</p></details>`;
}

/* Merkpunkte S. 52 als Bild-Kacheln */
const MERK = [
  ["Alle spielen mit", "Keine Ersatzspieler/innen.", '<circle cx="8" cy="8" r="2.6"/><circle cx="16" cy="8" r="2.6"/><path d="M3 19c.6-3.2 2.6-5 5-5s4.4 1.8 5 5M11 19c.6-3.2 2.6-5 5-5s4.4 1.8 5 5"/>'],
  ["Jedes Kind ein Ball", "…und jedes Kind erzielt Tore.", '<circle cx="12" cy="12" r="8"/><path d="M12 7.5l3 2.2-1.1 3.5h-3.8L9 9.7z M12 4v3.5M15 9.7l3.6-1.2M13.9 13.2l2.3 3.2M10.1 13.2l-2.3 3.2M9 9.7L5.4 8.5"/>'],
  ["Kleine Teams, viele Tore", "Garantieren Erfolgserlebnisse.", '<path d="M3 18V7h18v11"/><path d="M3 7l3 3h12l3-3M6 10v8M18 10v8M9 10v8M12 10v8M15 10v8"/>'],
  ["Viel wiederholen", "Möglichst wenig Wartezeiten.", '<path d="M4 11a8 8 0 0 1 14-5l2 2M20 13a8 8 0 0 1-14 5l-2-2"/><path d="M20 4v4h-4M4 20v-4h4"/>'],
  ["Dabeibleiben", "…statt ausscheiden.", '<path d="M12 20s-7-4.4-7-9.5A4 4 0 0 1 12 8a4 4 0 0 1 7 2.5C19 15.6 12 20 12 20z"/>'],
  ["Regeln gemeinsam", "Festlegen und einhalten.", '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.8h6V4M8.5 10l1.6 1.6 3-3M8.5 16l1.6 1.6 3-3"/>'],
  ["Alle helfen", "Beim Auf- und Abbau.", '<path d="M12 4l5 15H7z"/><path d="M5 19h14M9.5 12h5"/>'],
  ["Hallo und Tschüss", "Alle begrüssen und verabschieden sich.", '<path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12M11 11V5a1.5 1.5 0 0 1 3 0v6M14 11V6.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6 7-2.6 0-4.2-1.4-5.6-3.6L4 15a1.5 1.5 0 0 1 2.4-1.8L8 15"/>']
];
function merkpunkte() {
  return `<div class="merk">${MERK.map(([t, d, ic], i) => `<div class="mk${i % 2 ? " alt" : ""}"><span class="mkn">${i + 1}</span>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ic}</svg>
    <b>${t}</b><span>${d}</span></div>`).join("")}</div>`;
}
/* ================= Hilfe & Feedback ================= */
const HELP = [
  ["Erste Schritte", ["<b>Installieren:</b> Link im Browser öffnen und «Zum Home-Bildschirm» wählen (iPhone: Teilen-Menü · Android/PC: «App installieren»).",
    "<b>Anmelden:</b> Du brauchst eine Einladung. Beim ersten Mal «Erstes Mal hier?» antippen und mit genau der eingeladenen E-Mail ein eigenes Passwort setzen.",
    "<b>Mannschaft wechseln:</b> Wer in mehreren Mannschaften ist, wählt sie oben neben dem Vereinsnamen."]],
  ["Planung und Training", ["<b>Startseite:</b> zeigt die nächste Einheit (Training oder Turnier), Kennzahlen und kommende Termine.",
    "<b>Training öffnen:</b> Ablauf nach den J+S-Phasen, jede Übung mit Skizze. «Als PDF» erstellt das Blatt für den Platz (max. 2 Seiten).",
    "<b>Vergangene Trainings:</b> unten auf der Planungsseite, zum Nachtragen der Anwesenheit.",
    "admin:<b>Planen:</b> Trainings anlegen, Übungen tauschen und Serien erzeugen dürfen nur Admins."]],
  ["Anwesenheit", ["Im Training oder Turnier die Kinder antippen, die da sind. Darunter auch die Leiter/innen abhaken – das braucht der NDS-Export.",
    "<b>Trainer-Einsatz:</b> Wer an einem Termin nicht kann, trägt das im Training ein oder unter «Kader» für einen ganzen Zeitraum."]],
  ["Übungen", ["Bibliothek mit Filtern nach Phase, Ort und Stichwort. Jede Übung zeigt Ablauf, Coaching und Skizze.",
    "admin:<b>Generator und eigene Übungen:</b> nur für Admins, unter «Übungen» → «Generator»."]],
  ["Kader und Trainerteam", ["Kinder erfassen, austragen oder wieder aufnehmen. Datenschutz: Vorname und Initial reichen.",
    "admin:<b>Trainer/innen einladen:</b> E-Mail eintragen, Rolle wählen, «Einladen» und dann die Einladungsnachricht per WhatsApp oder E-Mail schicken.",
    "admin:<b>NDS-Export:</b> zuerst «Aktivitäten», dann «Anwesenheiten» herunterladen und in dieser Reihenfolge in der NDS importieren, beide ab Kursbeginn."]],
  ["Turniere", ["Liste mit Status (eingeteilt, angemeldet, Warteliste, abgesagt), Anwesenheit der Kinder und Einsatz der Trainer/innen."]],
  ["Probleme", ["<b>Neue Version fehlt:</b> App ganz schliessen und neu öffnen.",
    "<b>Passwort vergessen:</b> auf der Anmeldeseite «Passwort vergessen?» wählen.",
    "<b>Ausprobieren ohne Risiko:</b> Die Demo mit erfundenen Daten öffnet sich über den Link mit <code>?demo</code> am Ende."]]
];
const VID_V = "86";   // bei neuen Videos erhöhen, damit Handys nicht die alte Fassung aus dem Zwischenspeicher zeigen
// How-to-Videos pro Hilfe-Abschnitt: [Datei, Titel, Dauer, nur für Admins]
const HELP_VIDEOS = {
  "Erste Schritte": [["erste-schritte", "Konto erstellen und App installieren", "36 Sek.", false]],
  "Planung und Training": [["training-pdf", "Training als PDF", "27 Sek.", false]],
  "Wissen": [["js-kinderfussball", "J+S Kinderfussball – das Wichtigste", "2:25 Min.", false]],
  "Turniere": [["turniere", "Turniere verwalten", "66 Sek.", false]],
  "Anwesenheit": [["anwesenheit", "Anwesenheit erfassen", "36 Sek.", false]],
  "Übungen": [["uebung-erfassen", "Eigene Übung erfassen", "50 Sek.", true]],
  "Kader und Trainerteam": [["team-importieren", "Team aus Clubcorner importieren", "32 Sek.", true], ["trainer-einladen", "Trainer/in einladen", "31 Sek.", true], ["nds-export", "NDS-Export", "33 Sek.", true]],
  "Kader und NDS": [["team-importieren", "Team aus Clubcorner importieren", "32 Sek.", true], ["nds-export", "NDS-Export", "33 Sek.", true]]
};
const helpVideos = h => (HELP_VIDEOS[h] || []).filter(v => !v[3] || isAdmin()).map(([f, t, d]) =>
  `<details class="hvid"><summary><span class="hvplay" aria-hidden="true">▶</span><span><b>Video: ${t}</b><span class="small muted"> · ${d}</span></span></summary>
   <video controls playsinline preload="none" poster="videos/${f}.jpg?v=${VID_V}" data-src="videos/${f}.mp4?v=${VID_V}"></video></details>`).join("");
let fbList = null, fbDel = null;
function viewHilfe() {
  const items = l => l.filter(t => !t.startsWith("admin:") || isAdmin()).map(t => `<li>${t.replace(/^admin:/, "")}</li>`).join("");
  const COACH_HELP = [["Super-Admin-Cockpit", ["Zeigt alle Mannschaften mit Kindern, Trainer/innen, letzter Anwesenheit und Hinweisen (z. B. kein Admin, Anwesenheit lückenhaft).",
      "<b>Einladen:</b> Mannschaft und Rolle wählen, E-Mail und Name eintragen, «Freischalten» und dann per WhatsApp senden.",
      "<b>Entfernen:</b> Mannschaft aufklappen, bei der Person «Entfernen» und nochmals bestätigen.",
      "Du bist in den Mannschaften für niemanden sichtbar."]],
    ["Anwesenheit", ["Oben die Mannschaft wählen. Termine ohne Anwesenheit sind mit «fehlt» markiert. Antippen, um sie im Notfall nachzutragen."]],
    ["Kader und NDS", ["Kinder erfassen, austragen oder wieder aufnehmen.", "<b>NDS-Export:</b> zuerst «Aktivitäten», dann «Anwesenheiten» herunterladen und in dieser Reihenfolge in der NDS importieren, beide ab Kursbeginn."]]];
  const SECS = isCoach() ? [...COACH_HELP, HELP.find(h => h[0] === "Erste Schritte"), HELP.find(h => h[0] === "Probleme")] : HELP;
  V.innerHTML = `
   <div class="sec-head"><h2>Hilfe</h2><span class="note">So funktioniert die App</span></div>
   <div class="stack">${SECS.map(([h, l], i) => `<details class="card pad helpsec" ${i === 0 ? "open" : ""}><summary class="lbl">${h}</summary><ul class="helplist">${items(l)}</ul>${helpVideos(h)}</details>`).join("")}</div>
   <div class="sec-head"><h2>Feedback</h2><span class="note">Ideen und Fehler melden</span></div>
   <form class="card pad stack" id="fbf">
     <label class="lbl" for="fbt">Was können wir verbessern?</label>
     <textarea id="fbt" rows="4" maxlength="2000" required placeholder="z. B. «Bei Turnieren wäre ein Feld für den Treffpunkt praktisch»"></textarea>
     <button class="btn">Vorschlag senden</button>
     <p class="small muted">Geht direkt an die Entwickler der App. Danke!</p></form>
   ${state.owner ? `<section class="card pad stack" id="pushbox"><h3>Push-Nachricht bei neuen Vorschlägen</h3><p class="small muted" id="pushst">Prüfe …</p><div class="btnrow" id="pushbtns"></div></section>` : ""}
   ${state.owner ? `<div class="sec-head"><h2>Eingegangene Vorschläge</h2><span class="note">${state.fbOpen || 0} offen</span></div><div class="card list" id="fbl"><p class="empty">Lade …</p></div>` : ""}`;
  V.querySelectorAll(".hvid").forEach(d => d.ontoggle = () => { const v = d.querySelector("video");
    if (d.open && !v.src) { v.src = v.dataset.src; v.preload = "metadata"; } if (!d.open) v.pause(); });
  V.querySelector("#fbf").onsubmit = e => { e.preventDefault(); const t = V.querySelector("#fbt");
    act(async () => { await db.sendFeedback(t.value); t.value = ""; fbList = null; }, "Danke! Vorschlag gesendet"); };
  const pb = V.querySelector("#pushbox");
  if (pb) db.pushState().then(st => {
    const txt = { on: "Aktiv auf diesem Gerät. Du bekommst bei jedem neuen Vorschlag eine Mitteilung.", off: "Auf diesem Gerät noch nicht aktiv.",
      denied: "Mitteilungen sind für die App blockiert. Bitte in den Einstellungen des Handys erlauben.", unsupported: "Dieses Gerät unterstützt das hier nicht. Auf dem iPhone: App zuerst über «Teilen → Zum Home-Bildschirm» installieren und von dort öffnen." }[st];
    pb.querySelector("#pushst").textContent = txt;
    const bb = pb.querySelector("#pushbtns");
    bb.innerHTML = st === "on" ? `<button class="btn ghost" data-poff>Ausschalten</button>` : st === "off" ? `<button class="btn" data-pon>Push aktivieren</button>` : "";
    const on = bb.querySelector("[data-pon]"), off = bb.querySelector("[data-poff]");
    if (on) on.onclick = () => act(() => db.enablePush(), "Push aktiviert");
    if (off) off.onclick = () => act(() => db.disablePush(), "Push ausgeschaltet");
  });
  const box = V.querySelector("#fbl");
  if (!box) return;
  const show = l => {
    box.innerHTML = l.length ? l.map(f => `<div class="row static" style="grid-template-columns:minmax(0,1fr) auto">
      <span class="mid"><b class="fbtext" style="white-space:pre-wrap;font-weight:600${f.done ? ";opacity:.55" : ""}">${esc(f.body)}</b><span>${esc(f.author || "Unbekannt")} · ${esc(f.team_id || "")} · ${new Date(f.created_at).toLocaleDateString("de-CH")}</span></span>
      <span class="stackr"><button class="linkbtn" data-fbd="${esc(f.id)}" data-v="${f.done ? 0 : 1}">${f.done ? "Wieder öffnen" : "Erledigt"}</button>
      <button class="linkbtn" data-fbx="${esc(f.id)}">${fbDel === f.id ? "Wirklich löschen?" : "Löschen"}</button></span></div>`).join("") : `<p class="empty">Noch keine Vorschläge.</p>`;
    box.querySelectorAll("[data-fbx]").forEach(b => b.onclick = () => { if (fbDel !== b.dataset.fbx) { fbDel = b.dataset.fbx; show(fbList || l); return; }
      fbDel = null; act(async () => { await db.deleteFeedback(b.dataset.fbx); fbList = null; }, "Gelöscht"); });
    box.querySelectorAll("[data-fbd]").forEach(b => b.onclick = () => act(async () => { await db.setFeedbackDone(b.dataset.fbd, b.dataset.v === "1"); fbList = null; }, b.dataset.v === "1" ? "Als erledigt markiert" : "Wieder offen"));
  };
  if (fbList) show(fbList); else db.listFeedback().then(l => { fbList = l; show(l); }).catch(() => { box.innerHTML = `<p class="empty">Vorschläge konnten nicht geladen werden.</p>`; });
}

/* ================= Super-Admin-Cockpit (J+S-Coach) ================= */
let ck = null, ckOpen = null, ckShare = null, ckRm = null, ckNew = false;
async function loadCockpit() { const [stats, people] = await Promise.all([db.clubStats(), db.clubOverview()]); ck = { stats, people }; }
function viewCockpit() {
  if (!isCoach()) { go({ tab: "trainings" }); return; }
  if (!ck) { V.innerHTML = `<p class="empty">Lade Cockpit …</p>`; loadCockpit().then(() => render(true)).catch(e => { V.innerHTML = `<p class="empty">Cockpit konnte nicht geladen werden: ${esc(e.message || e)}</p>`; }); return; }
  const fmt = d => d ? new Date(d + "T12:00:00").toLocaleDateString("de-CH", { weekday: "short", day: "numeric", month: "numeric" }) : "–";
  const teams = ck.stats.map(t => { const ppl = ck.people.filter(p => p.team_id === t.team_id);
    const adm = ppl.filter(p => p.role === "admin" && !p.pending).length, tr = ppl.filter(p => p.role !== "admin" && !p.pending).length, pend = ppl.filter(p => p.pending).length;
    const noNds = ppl.filter(p => !p.pending && !p.nds_id).length, cov = t.past30 ? Math.round(100 * t.with_att30 / t.past30) : null;
    const warn = [!adm && "kein aktiver Admin", cov !== null && cov < 60 && "Anwesenheit lückenhaft", noNds && `${noNds} ohne NDS-Nr.`].filter(Boolean);
    return { ...t, ppl, adm, tr, pend, cov, warn }; });
  const tot = k => teams.reduce((s, t) => s + (t[k] || 0), 0);
  const teamOpts = teams.map(t => `<option value="${esc(t.team_id)}">${esc(t.team_name)}</option>`).join("");
  V.innerHTML = `
   <div class="sec-head"><h2>Super-Admin-Cockpit</h2><span class="note">nur für dich sichtbar</span></div>
   <div class="ckkpis">${[[teams.length, "Mannschaften"], [tot("kids"), "Kinder"], [tot("adm") + tot("tr"), "Trainer/innen aktiv"], [tot("pend"), "Einladungen offen"]].map(([n, l]) => `<div class="card pad"><b>${n}</b><span>${l}</span></div>`).join("")}</div>
   <form class="card pad stack" id="ckinv"><h3>Person einladen</h3>
     <div class="frow"><select name="team" aria-label="Mannschaft">${teamOpts}</select><select name="role" aria-label="Rolle"><option value="trainer">Trainer/in</option><option value="admin">Admin (plant und lädt ein)</option></select></div>
     <input name="email" type="email" required placeholder="E-Mail" aria-label="E-Mail"><input name="name" placeholder="Name" aria-label="Name">
     <button class="btn">Freischalten und per WhatsApp einladen</button></form>
   ${ckShare ? `<div class="card pad">${shareBox(ckShare, ckShare.team_name)}</div>` : ""}
   <details class="card pad" id="cknew" ${ckNew ? "open" : ""}><summary class="lbl">+ Mannschaft anlegen</summary>
     <form class="stack" id="ckteam" style="margin-top:10px">
       <div class="frow"><input name="name" required maxlength="40" placeholder="Name, z. B. Ea-Junioren" aria-label="Name der Mannschaft">
       <select name="level" aria-label="Stufe"><option value="G">G-Junioren</option><option value="F">F-Junioren</option><option value="E" selected>E-Junioren</option><option value="EW">Juniorinnen (E)</option><option value="D">D-Junioren</option></select></div>
       <button class="btn">Mannschaft anlegen</button>
       <p class="small muted">Die Mannschaft bekommt die Übungen und Trainingsvorlagen ihrer Stufe. Danach oben gleich einen Admin einladen.</p></form></details>
   ${teams.map(t => `<section class="card ckteam ${t.warn.length ? "warn" : ""}">
     <button class="ckhead" data-ckt="${esc(t.team_id)}" aria-expanded="${ckOpen === t.team_id}">
       <span class="mid"><b>${esc(t.team_name)}</b><span>${t.kids} Kinder · ${t.adm} Admin · ${t.tr} Trainer/innen${t.pend ? ` · ${t.pend} eingeladen` : ""}</span></span>
       <span class="pill ${t.warn.length ? "bad" : "ok"}">${t.warn.length ? t.warn.length + " Hinweis" + (t.warn.length > 1 ? "e" : "") : "alles gut"}</span></button>
     <div class="ckgrid"><div><span>Nächstes Training</span><b>${fmt(t.next_training)}</b></div><div><span>Letzte Anwesenheit</span><b>${fmt(t.last_attendance)}</b></div>
       <div><span>Anwesenheit 30 Tage</span><b>${t.cov === null ? "–" : t.cov + " %"}</b></div><div><span>Turniere offen</span><b>${t.tournaments_open}</b></div></div>
     ${t.warn.length ? `<p class="small ckwarn">${t.warn.map(esc).join(" · ")}</p>` : ""}
     ${ckOpen === t.team_id ? `<div class="list">${t.ppl.length ? t.ppl.map((p, i) => `<div class="row static" style="grid-template-columns:minmax(0,1fr) auto">
         <span class="mid"><b>${esc(p.display_name || p.email)}</b><span>${esc(p.email)} · ${ROLE_NAME[p.role] || "Trainer/in"}${!p.pending ? ` · NDS ${p.nds_id ? "✓" : "fehlt"}` : ""}</span></span>
         <span class="stackr"><span class="pill ${p.pending ? "wait" : "ok"}">${p.pending ? "eingeladen" : "aktiv"}</span>
           ${p.pending ? `<button class="linkbtn" data-ckwa="${esc(t.team_id)}|${i}">Per WhatsApp</button>` : ""}
           <button class="linkbtn" data-ckrm="${esc(t.team_id)}|${i}">${ckRm === t.team_id + "|" + i ? "Wirklich entfernen?" : "Entfernen"}</button></span></div>`).join("")
         : `<p class="empty">Noch niemand eingetragen.</p>`}
       <div class="btnrow" style="padding:10px 14px"><button class="btn ghost" data-ckgo="${esc(t.team_id)}">Anwesenheit dieser Mannschaft</button></div></div>` : ""}
   </section>`).join("")}
   <button class="btn ghost" data-ckreload>Aktualisieren</button>`;
  const find = v => { const [tid, i] = v.split("|"); const t = teams.find(x => x.team_id === tid); return { t, p: t.ppl[+i] }; };
  V.querySelectorAll("[data-ckt]").forEach(b => b.onclick = () => { ckOpen = ckOpen === b.dataset.ckt ? null : b.dataset.ckt; ckRm = null; render(true); });
  V.querySelectorAll("[data-ckwa]").forEach(b => b.onclick = () => { const { t, p } = find(b.dataset.ckwa); ckShare = { ...p, team_name: t.team_name }; render(); window.scrollTo({ top: 0 }); });
  V.querySelectorAll("[data-ckrm]").forEach(b => b.onclick = () => {
    if (ckRm !== b.dataset.ckrm) { ckRm = b.dataset.ckrm; render(true); return; }
    const { t, p } = find(b.dataset.ckrm); ckRm = null;
    act(async () => { await db.removeFromTeam(t.team_id, p); await loadCockpit(); if (t.team_id === state.team.id) await db.switchTeam(t.team_id); }, `${p.display_name || p.email} entfernt`); });
  V.querySelectorAll("[data-ckgo]").forEach(b => b.onclick = () => { route = { tab: "anwesenheit" }; history.replaceState(route, ""); db.switchTeam(b.dataset.ckgo); });
  V.querySelector("[data-ckreload]").onclick = () => { ck = null; ckShare = null; render(); };
  const nt = V.querySelector("#ckteam");
  V.querySelector("#cknew").ontoggle = e => { ckNew = e.target.open; };
  nt.onsubmit = e => { e.preventDefault(); const name = nt.name.value.trim(), level = nt.level.value;
    act(async () => { const id = await db.createTeam(name, level); ckNew = false; ck = null; route = { tab: "cockpit" }; await loadCockpit().catch(() => {});
      setTimeout(() => { const s = V.querySelector("#ckinv [name=team]"); if (s) s.value = id; }, 50); }, `${name} angelegt – jetzt einen Admin einladen`); };
  const f = V.querySelector("#ckinv");
  f.onsubmit = e => { e.preventDefault(); const t = teams.find(x => x.team_id === f.team.value), email = f.email.value.trim().toLowerCase(), name = f.name.value.trim(), role = f.role.value;
    act(async () => { await db.inviteToTeam(t.team_id, email, name, role); ckShare = { email, display_name: name, role, team_name: t.team_name }; await loadCockpit().catch(() => {}); }, "Freigeschaltet – jetzt per WhatsApp senden"); };
  V.querySelectorAll("[data-copy]").forEach(b => b.onclick = () => { const ta = V.querySelector("#invtext"); navigator.clipboard?.writeText(ta.value).then(() => toast("Text kopiert"), () => { ta.select(); toast("Text markiert – jetzt kopieren"); }); });
}

/* ================= Mannschaft wählen (gut sichtbar, v. a. für den J+S-Coach) ================= */
const LEVEL_NAME = { G: "G-Junioren", F: "F-Junioren", E: "E-Junioren", EW: "Juniorinnen", D: "D-Junioren" }, LEVEL_ORDER = ["G", "F", "E", "EW", "D"];
const teamGroups = () => { const g = {}; (state.teams || []).forEach(t => (g[t.level] ||= []).push(t));
  return Object.entries(g).sort((a, b) => (LEVEL_ORDER.indexOf(a[0]) + 99) % 99 - (LEVEL_ORDER.indexOf(b[0]) + 99) % 99); };
const teamPick = () => { if (!(state.teams?.length > 1 && state.user)) return "";
  const btn = t => `<button class="chip" data-tpick="${esc(t.id)}" aria-pressed="${t.id === state.team.id}">${esc(t.name)}</button>`;
  return state.teams.length <= 5 ? `<div class="chips teampick" role="group" aria-label="Mannschaft wählen">${state.teams.map(btn).join("")}</div>`
    : `<div class="teampick tpgroups" role="group" aria-label="Mannschaft wählen">${teamGroups().map(([lv, l]) => `<div><span class="tplbl">${esc(LEVEL_NAME[lv] || lv)}</span><div class="chips">${l.map(btn).join("")}</div></div>`).join("")}</div>`; };
function bindTeamPick() { V.querySelectorAll("[data-tpick]").forEach(b => b.onclick = () => { if (b.dataset.tpick !== state.team.id) db.switchTeam(b.dataset.tpick); }); }

/* ================= Anwesenheit (Ansicht J+S-Coach) ================= */
let anwSel = null;
function viewAnwesenheit() {
  const td = db.today(), from = new Date(Date.now() - 60 * 864e5).toLocaleDateString("sv-SE"), to = new Date(Date.now() + 14 * 864e5).toLocaleDateString("sv-SE");
  const ev = [...state.trainings.filter(t => t.status !== "abgesagt").map(t => ({ id: t.id, date: t.date, kind: "Training", label: `${PLACE[t.place] || ""} · ${t.start}–${t.end}` })),
              ...state.tournaments.filter(u => u.status !== "abgesagt").map(u => ({ id: u.id, date: u.date, kind: "Turnier", label: u.name }))]
    .filter(e => e.date >= from && e.date <= to).sort((a, b) => b.date.localeCompare(a.date));
  if (anwSel && !ev.some(e => e.id === anwSel)) anwSel = null;
  const n = activePlayers().length;
  const row = e => { const c = attCount({ id: e.id }), fut = e.date > td, d = dparts(e.date);
    return `<button class="row" data-anw="${e.id}" aria-expanded="${anwSel === e.id}" style="grid-template-columns:minmax(0,1fr) auto">
      <span class="mid"><b>${d.full}</b><span>${e.kind} · ${esc(e.label)}</span></span>
      <span class="pill ${c ? "ok" : fut ? "open" : "wait"}">${c ? `${c}/${n} da` : fut ? "geplant" : "fehlt"}</span></button>
      ${anwSel === e.id ? attSection(e.id) : ""}`; };
  const missing = ev.filter(e => e.date <= td && !attCount({ id: e.id })).length;
  V.innerHTML = `
   ${teamPick()}
   <div class="sec-head"><h2>Anwesenheit</h2><span class="note">${esc(state.team.name)} · letzte 60 Tage</span></div>
   <p class="small muted card pad">Die Anwesenheit erfassen die Trainer/innen. Hier kannst du sie kontrollieren und im Notfall nachtragen.${missing ? ` <b>${missing} vergangene Termine ohne Anwesenheit.</b>` : ""}</p>
   <div class="card list">${ev.length ? ev.map(row).join("") : `<p class="empty">Keine Trainings oder Turniere in diesem Zeitraum.</p>`}</div>`;
  bindTeamPick();
  V.querySelectorAll("[data-anw]").forEach(b => b.onclick = () => { anwSel = anwSel === b.dataset.anw ? null : b.dataset.anw; if (anwSel) attOpen[anwSel] = true; render(true); });
  bindAtt();
}

function viewWissen() {
  const bar = p => `<div class="bar">${p.map(([c, f, m, l]) => `<div style="flex:${f};background:${c}"><b>${m}</b>${l}</div>`).join("")}</div>`;
  const R = "var(--red)", K = "#141414", G = "#7a7a7a", L = "#5a5a5a";
  V.innerHTML = `
   <div class="sec-head"><h2>Wissen</h2><span class="note">Kurs & Dokumente</span></div>
   <div class="card pad">${helpVideos("Wissen")}</div>
   ${docsSection()}
   ${rulesSection()}
   <section class="card pad stack"><h3>Trainingsaufbau <span class="muted small">S. 37</span></h3>
     <ol class="flow4">
      <li style="--pc:var(--p-auf)"><span class="fn">1</span><div><b>Auffangen</b><span class="fw">vor Trainingsbeginn</span><p>Wer ankommt, spielt sofort: kleine Spiele (z. B. 3:3) auf vorbereiteten Kleinfeldern.</p></div></li>
      <li style="--pc:var(--p-ein)"><span class="fn">2</span><div><b>Einleitung</b><span class="fw">10–15 Min.</span><p>Jedes Kind hat einen eigenen Ball, möglichst viele Ballkontakte.</p></div></li>
      <li class="hp4" style="--pc:var(--p-sp)"><span class="fn">3</span><div><b>Hauptteil</b><span class="fw">55–65 Min.</span>
        <div class="hpgrid">
          <span class="hpc" style="--hc:var(--p-sp)">Fussball spielen</span>
          <span class="hpc" style="--hc:var(--p-le)">Fussball spielen lernen</span>
          <span class="hpc" style="--hc:var(--p-vi)">Vielseitigkeit erleben</span>
          <span class="hpc" style="--hc:var(--p-sp)">Fussball spielen</span>
        </div><p>Das Spielen rahmt den Hauptteil ein: Am Anfang und am Ende wird gespielt, dazwischen gelernt und vielseitig bewegt.</p></div></li>
      <li style="--pc:var(--p-aus)"><span class="fn">4</span><div><b>Ausklang</b><span class="fw">ca. 10 Min.</span><p>Ruhiges Spiel, Schlusswort, persönliche Verabschiedung.</p></div></li>
     </ol></section>
   <section class="card pad stack"><h3>Zeitplan</h3><div class="tbars">
     ${state.team.level === "G" ? `<div><b class="small">60 Min.</b> <span class="small muted">Vorschlag G-Junioren (App-Planung)</span>${bar([[G, 13, "5+8'", "Auff./Einl."], [R, 10, "10'", "Spielen"], [K, 13, "13'", "Lernen"], [L, 8, "8'", "Vielseitigk."], [R, 10, "10'", "Match"], [G, 6, "6'", "Ausklang"]])}</div>` : ""}
     <div><b class="small">90 Min.</b> <span class="small muted">Beispiel Kat. E, S. 58–59</span>${bar([[G, 15, "15'", "Einleitung"], [R, 15, "15'", "Spielen"], [K, 15, "15'", "Lernen"], [L, 15, "15'", "Vielseitigk."], [R, 20, "20'", "Match"], [G, 10, "10'", "Ausklang"]])}</div>
     <div><b class="small">75 Min.</b> <span class="small muted">Beispiel Kat. G, S. 54–55</span>${bar([[G, 10, "10'", "Einleitung"], [R, 10, "10'", "Spielen"], [K, 15, "15'", "Lernen"], [L, 10, "10'", "Vielseitigk."], [R, 20, "20'", "Match"], [G, 10, "10'", "Ausklang"]])}</div>
     </div><p class="small muted">Auffangen läuft offen vor dem Trainingsbeginn.</p></section>
   <section class="card pad stack"><h3>Methodischer Fahrplan <span class="muted small">S. 41</span></h3>
     <div class="arrows"><div><b>Offen starten</b>Kinder tasten sich heran, lernen Ablauf und Regeln, probieren aus.</div><div><b>Üben</b>Fragen stellen, Lösungen anbieten, Qualität, beidseitig, viele Wiederholungen.</div><div><b>Wetteifern</b>«Wer kann?», «Wie viel schaffst du?», «Schaffst du es fehlerfrei?»</div></div></section>
   <section class="card pad"><h3>Rad der Variation <span class="muted small">S. 41</span></h3>${WHEEL_VAR}<p class="small muted">Übungen niveaugerecht erleichtern oder erschweren. Im Zentrum steht immer das Trainingsziel.</p></section>
   <section class="card pad"><h3>Motivationskreislauf <span class="muted small">S. 34</span></h3>${WHEEL_MOT}<p class="small muted">Das erste «L», das Lachen, bringt den Kreislauf zum Laufen.</p></section>
   <section class="card pad"><h3>Merkpunkte <span class="muted small">S. 52</span></h3>${merkpunkte()}</section>`;
  bindDocs();
  V.querySelectorAll(".hvid").forEach(d => d.ontoggle = () => { const v = d.querySelector("video");
    if (d.open && !v.src) { v.src = v.dataset.src; v.preload = "metadata"; } if (!d.open) v.pause(); });
}


/* ================= Darstellung: Automatisch / Hell / Dunkel ================= */
const THEMES_UI = { auto: ["Automatisch (wie Gerät)", '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>'],
  light: ["Hell", '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>'],
  dark: ["Dunkel", '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'] };
function getTheme() { try { return localStorage.getItem("fcs-theme") || "auto"; } catch (e) { return "auto"; } }
function applyTheme(t) {
  if (t === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  const b = document.getElementById("themeBtn");
  if (b) { b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">${THEMES_UI[t][1]}</svg>`; b.title = "Darstellung: " + THEMES_UI[t][0]; b.setAttribute("aria-label", b.title + " – tippen zum Wechseln"); }
}
const helpBtn = document.getElementById("helpBtn");
if (helpBtn) helpBtn.onclick = () => go({ tab: "hilfe" });
const themeBtn = document.getElementById("themeBtn");
if (themeBtn) themeBtn.onclick = () => {
  const order = ["auto", "light", "dark"], next = order[(order.indexOf(getTheme()) + 1) % 3];
  try { localStorage.setItem("fcs-theme", next); } catch (e) {}
  applyTheme(next); toast("Darstellung: " + THEMES_UI[next][0]);
};
applyTheme(getTheme());

/* ================= Start ================= */
db.onChange(() => render(true));
(async () => {
  try { await db.init(); }
  catch (e) { console.error(e); toast("Verbindung zur Datenbank fehlgeschlagen. Bitte später erneut versuchen.", true); }
  history.replaceState(route, "");
  render();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
