/* =====================================================================
   GOALS — settings
   =====================================================================
   Everything that is not a goal: how it looks, where it is stored, and
   how to get your data out again.
   ===================================================================== */

import { state, saveSettings, wipe, Sync } from "../store.js";
import { pageHead } from "../cards.js";
import { chooseFile, saveBackup } from "../importer.js";
import { $, esc, on, toast, applyTheme, sheet, confirmSheet } from "../util.js";
import { icon } from "../icons.js";

export const title = () => "Settings";

export function html() {
  const theme = state.settings.theme || "auto";
  const row = (action, name, line) => `
    <button class="row" data-do="${action}">
      <span class="row__main"><span class="row__title">${name}</span><span class="row__sub">${line}</span></span>
      ${icon("chevron", { size: 18 })}
    </button>`;

  return `
    ${pageHead({ title: "Settings", back: { href: "#/home", label: "Today" } })}

    <section>
      <div class="section__head"><h2 class="h2">Your account</h2></div>
      ${account()}
    </section>

    <section>
      <div class="section__head"><h2 class="h2">Your data</h2></div>
      <div class="rows">
        ${row("export", "Save a backup", "Everything you have, in one file")}
        ${row("import", "Open a goals file", "A backup, or a set of goals made for you")}
        ${row("wipe", "Erase everything", "Every goal, log and note. This cannot be undone")}
      </div>
    </section>

    <section>
      <div class="section__head"><h2 class="h2">Appearance</h2></div>
      <div class="choices">
        ${[["auto", "Same as device"], ["light", "Light"], ["dark", "Dark"]].map(([id, label]) => `
          <button class="choice ${theme === id ? "is-on" : ""}" data-theme-choice="${id}" aria-pressed="${theme === id}">${label}</button>`).join("")}
      </div>
    </section>`;
}

function account() {
  const { available, user, status, busy, lastPush, error } = Sync.sync;
  if (!available) return `<p class="lede">Everything is stored on this device only. Save a backup now and then.</p>`;
  if (!user) {
    return `
      <p class="lede">You are not signed in, so your goals exist on this device only. Sign in to keep a copy that only you can read, and to see the same goals on every device.</p>
      <div class="btns" style="margin-top:16px"><button class="btn btn--main" data-do="signin">Sign in or create an account</button></div>`;
  }
  return `
    <p class="lede">Signed in as ${esc(user.email || "you")}. ${error ? "" : status === "active" ? "Your goals are up to date on every device." : "Changes go up as soon as there is a connection."}</p>
    <p class="${error ? "error" : "small"} num" style="margin-top:6px">${busy ? "Saving"
      : error ? esc(error)
      : lastPush ? `Last saved at ${new Date(lastPush).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : ""}</p>
    <div class="btns" style="margin-top:14px">
      <button class="btn" data-do="syncnow">Sync now</button>
      <button class="btn btn--plain" data-do="signout">Sign out</button>
    </div>`;
}

export function mount(root) {
  on(root, "[data-theme-choice]", "click", (e, button) => {
    const theme = button.dataset.themeChoice;
    applyTheme(theme);
    try { localStorage.setItem("goals.theme", theme); } catch (error) { console.warn(error); }
    saveSettings({ theme });
  });

  on(root, "[data-do]", "click", async (e, button) => {
    const action = button.dataset.do;
    if (action === "export") saveBackup();
    if (action === "import") chooseFile();
    if (action === "signin") signInSheet();
    if (action === "signout") { await Sync.signOut(); toast("Signed out"); }
    if (action === "syncnow") {
      try { await Sync.pull({ full: true }); await Sync.pushAll(); toast("Up to date"); }
      catch (error) { toast(error.message || "That did not work", "bad"); }
    }
    if (action === "wipe") {
      const sure = await confirmSheet({
        title: "Erase everything?",
        message: "Every goal, milestone, log, topic and note goes. Save a backup first if you are not certain.",
        confirmLabel: "Erase everything",
      });
      if (sure) { await wipe(); toast("Everything erased"); }
    }
  });
}

function signInSheet() {
  sheet({
    title: "Sign in",
    subtitle: "The same goals on every device.",
    body: `
      <label class="field">
        <span class="field__label">Email</span>
        <input class="input" type="email" id="email" autocomplete="email">
      </label>
      <label class="field">
        <span class="field__label">Password</span>
        <input class="input" type="password" id="password" autocomplete="current-password" minlength="6">
      </label>
      <p class="error" id="error" role="alert"></p>`,
    footer: `
      <button class="btn" data-register>Create account</button>
      <button class="btn btn--main" data-signin>Sign in</button>`,
    onMount: (dialog, close) => {
      const email = $("#email", dialog);
      const password = $("#password", dialog);
      const error = $("#error", dialog);

      const attempt = async fn => {
        error.textContent = "";
        try {
          await fn(email.value.trim(), password.value);
          close(true);
          toast("Signed in");
        } catch (e) {
          error.textContent = e.message || "That did not work.";
        }
      };

      $("[data-signin]", dialog).addEventListener("click", () => attempt(Sync.signIn));
      $("[data-register]", dialog).addEventListener("click", () => attempt(Sync.register));
    },
  });
}
