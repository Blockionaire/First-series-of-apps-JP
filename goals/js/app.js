/* =====================================================================
   GOALS — the app itself
   =====================================================================
   Keeps track of which screen is open, draws it, and draws it again as
   soon as the data changes. Navigation goes through the address
   (#/goals), so the phone's back button behaves.

   Every screen is a module with `title(params)`, `html(params)` and an
   optional `mount(root, params)` that hangs listeners and may return a
   cleanup function.
   ===================================================================== */

import { state, subscribe, start, Sync, activePeriod } from "./store.js";
import { $, applyTheme, esc } from "./util.js";
import { icon } from "./icons.js";

import * as Home     from "./views/home.js";
import * as Goals    from "./views/goals.js";
import * as Goal     from "./views/goal.js";
import * as Curiosity from "./views/curiosity.js";
import * as Topic    from "./views/topic.js";
import * as Module   from "./views/module.js";
import * as Reviews  from "./views/reviews.js";
import * as Review   from "./views/review.js";
import * as Settings from "./views/settings.js";
import * as Search   from "./views/search.js";
import * as Account  from "./views/account.js";
import { openLog } from "./log.js";
import { pageHead, empty } from "./cards.js";

const SCREENS = {
  home: Home,
  goals: Goals,
  goal: Goal,
  curiosity: Curiosity,
  topic: Topic,
  module: Module,
  reviews: Reviews,
  review: Review,
  settings: Settings,
  search: Search,
};

/* Which section lights up for which screen. */
const TAB_OF = {
  home: "home", settings: "settings", search: "search",
  goals: "goals", goal: "goals", period: "goals",
  curiosity: "curiosity", topic: "curiosity", module: "curiosity",
  reviews: "reviews", review: "reviews",
};

/* The order a day has: what now, where is it going, log it, learn, look
   back. Search and settings live at the top of a screen on a phone and
   at the foot of the rail on a laptop. */
const NAV = [
  { id: "home",      label: "Today",  route: "#/home" },
  { id: "goals",     label: "Year",   route: "#/goals" },
  { id: "log",       label: "Log",    action: true },
  { id: "curiosity", label: "Learn",  route: "#/curiosity" },
  { id: "reviews",   label: "Review", route: "#/reviews" },
  { id: "search",    label: "Search", route: "#/search", extra: "nav__extra--first" },
  { id: "settings",  label: "Settings", route: "#/settings", extra: " " },
];

/* ---------------------------------------------------------------
   Routing
   --------------------------------------------------------------- */
function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, "");
  const parts = raw.split("/").filter(Boolean).map(decodeURIComponent);
  return { name: parts[0] || "home", params: parts.slice(1) };
}

let current = { name: null, cleanup: null };

export function go(route) {
  if (location.hash === route) render();
  else location.hash = route;
}

/* ---------------------------------------------------------------
   Drawing
   --------------------------------------------------------------- */
let pending = false;

function render() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;

    /* Where the browser supports it, let it animate the swap itself —
       it captures both screens and cross-fades properly. Everywhere
       else the CSS on .page does a plainer version of the same. */
    const changing = parseRoute().name !== current.name;
    if (changing && document.startViewTransition &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.startViewTransition(() => draw());
      return;
    }
    draw();
  });
}

function draw() {
  const app = $("#app");
  const { name, params } = parseRoute();

  /* An app with a cloud that insists on an account shows nothing else
     until you are in. */
  const screen = (Sync.inRecovery() || Sync.needsAccount()) ? Account : (SCREENS[name] || NotFound);
  const isSame = current.name === name;

  if (current.cleanup) { try { current.cleanup(); } catch (e) { console.error(e); } }
  current.cleanup = null;

  document.title = screen.title ? `${screen.title(params)} · Goals` : "Goals";

  /* A screen that throws should cost you that screen, not the app. */
  let body;
  try {
    body = screen.html(params);
  } catch (error) {
    console.error(error);
    body = failed(error);
  }

  const bare = screen === Account;
  app.innerHTML = bare ? `<main class="page" id="main">${body}</main>` : `
    <div class="shell">
      <a class="skip" href="#main" data-skip>Skip to content</a>
      ${navigation(name)}
      <main class="page" id="main" tabindex="-1">${body}</main>
    </div>`;

  if (screen.mount) {
    try {
      current.cleanup = screen.mount($("#main"), params) || null;
    } catch (error) {
      console.error(error);
    }
  }
  current.name = name;

  if (!isSame) window.scrollTo({ top: 0 });
  hookChrome();
}

function navigation(active) {
  const section = TAB_OF[active] || active;
  return `
    <nav class="nav" aria-label="Main">
      <span class="nav__brand">Goals</span>
      ${NAV.map(item => item.action
        ? `<button class="nav__log" data-action="log" aria-label="Log something"><span>${icon("plus", { size: 24 })}<b>Log</b></span></button>`
        : `<a class="nav__item ${item.extra ? "nav__extra " + item.extra : ""} ${section === item.id ? "is-active" : ""}"
              href="${item.route}" ${section === item.id ? 'aria-current="page"' : ""}>
             ${icon(item.id, { size: 22 })}<span>${item.label}</span></a>`).join("")}
    </nav>`;
}

function hookChrome() {
  $('[data-action="log"]')?.addEventListener("click", () => openLog());
  $("[data-skip]")?.addEventListener("click", event => { event.preventDefault(); $("#main").focus(); });
}

export const log = (...args) => openLog(...args);

const failed = error => pageHead({ title: "This screen could not be drawn" }) +
  empty(error.message || String(error), "Your data is untouched.", `<div class="btns"><a class="btn" href="#/home">Go to Today</a></div>`);

/* A hash nobody recognises. Better to say so than to quietly show
   something else and leave you wondering what you tapped. */
const NotFound = {
  title: () => "Not found",
  html: () => pageHead({ title: "Nothing here" }) +
    empty("There is nothing at this address.", "It may have been deleted, or the link may be old.",
      `<div class="btns"><a class="btn" href="#/home">Go to Today</a></div>`),
};

/* ---------------------------------------------------------------
   Boot
   --------------------------------------------------------------- */
async function boot() {
  applyTheme(localStorage.getItem("goals.theme") || "auto");

  window.addEventListener("hashchange", render);
  subscribe(render);

  try {
    await start();
  } catch (e) {
    console.error(e);
    $("#splash")?.remove();
    $("#app").innerHTML = `<main class="page">${pageHead({ title: "Your goals could not be opened" })}
      ${empty(e.message || String(e), "Reload the page. If that does not help, your browser may be blocking storage for this site.")}</main>`;
    return;
  }

  applyTheme(state.settings.theme || "auto");
  if (!location.hash) location.hash = "#/home";

  const splash = $("#splash");
  if (splash) splash.remove();

  render();

  /* Keep the period header honest across midnight. */
  window.addEventListener("focus", () => { if (activePeriod()) render(); });
}

window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  applyTheme(state.settings.theme || "auto");
});

boot();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(e => console.warn("No offline mode:", e));
  });
}
