/* =====================================================================
   GOALS — one part of a topic
   =====================================================================
   Where the learning is written down. Notes save themselves as you
   type.
   ===================================================================== */

import { byId, modulesOf, resourcesOf, entriesFor, save } from "../store.js";
import { pageHead, empty } from "../cards.js";
import { editModule, editResource } from "../forms.js";
import { openLog, entryList, hookEntryList } from "../log.js";
import { resourceRow } from "./topic.js";
import { $, esc, on, formatDuration, todayISO, toast, debounce } from "../util.js";
import { durationMinutes } from "../progress.js";
import { icon } from "../icons.js";

export const title = ([id]) => byId("modules", id)?.title || "Part";

export function html([id]) {
  const module = byId("modules", id);
  if (!module) return pageHead({ title: "That part is gone", back: { href: "#/curiosity", label: "Learn" } });

  const topic = byId("topics", module.topicId);
  const siblings = modulesOf(module.topicId);
  const index = siblings.findIndex(other => other.id === module.id);
  const previous = siblings[index - 1], next = siblings[index + 1];
  const resources = resourcesOf({ moduleId: module.id });
  const sessions = entriesFor({ moduleId: module.id });
  const minutes = sessions.reduce((sum, entry) => sum + durationMinutes(entry), 0);

  return `
    ${pageHead({
      title: module.title,
      goal: true,
      back: { href: `#/topic/${module.topicId}`, label: topic ? topic.title : "Topic" },
      tools: `<button class="tool" data-do="edit-module" aria-label="Edit this part">${icon("edit", { size: 21 })}</button>`,
      facts: `<span>Part <b>${index + 1}</b> of ${siblings.length}</span>${minutes ? `<span><b>${formatDuration(minutes)}</b> spent</span>` : ""}`,
    })}
    <div class="btns flush">
      <button class="btn ${module.done ? "" : "btn--main"}" data-do="toggle">${module.done ? `${icon("check")} Done` : "Mark as done"}</button>
      <button class="btn" data-do="log-learning">Log a lesson</button>
    </div>

    <section>
      <div class="section__head"><h2 class="h2"><label for="notes">Notes</label></h2><span class="section__side" id="saved" aria-live="polite"></span></div>
      <textarea class="input input--page" id="notes" placeholder="What did you learn? In your own words.">${esc(module.notes || "")}</textarea>
    </section>

    <section>
      <div class="section__head"><h2 class="h2">Links and books</h2><button class="text-link" data-do="new-resource">Save one</button></div>
      ${resources.length ? `<div class="rows">${resources.map(resourceRow).join("")}</div>` : empty("Nothing saved for this part.")}
    </section>

    ${sessions.length ? `
      <section>
        <div class="section__head"><h2 class="h2">Lessons</h2></div>
        ${entryList(sessions)}
      </section>` : ""}

    ${previous || next ? `
      <nav class="pager" aria-label="Other parts">
        ${previous ? `<a class="btn" href="#/module/${previous.id}">${icon("back", { size: 18 })}<span>${esc(previous.title)}</span></a>` : "<i></i>"}
        ${next ? `<a class="btn" href="#/module/${next.id}"><span>${esc(next.title)}</span>${icon("arrow", { size: 18 })}</a>` : ""}
      </nav>` : ""}`;
}

export function mount(root, [id]) {
  if (!byId("modules", id)) return;
  hookEntryList(root);

  const notes = $("#notes", root);
  const saved = $("#saved", root);

  /* Typing should never cost you a note, and never redraw the page from
     under your cursor either, so it saves quietly. */
  const store = debounce(async () => {
    const current = byId("modules", id);
    if (!current || (current.notes || "") === notes.value) return;
    await save("modules", { ...current, notes: notes.value }, { quiet: true });
    saved.textContent = "Saved";
    setTimeout(() => { saved.textContent = ""; }, 1600);
  }, 600);

  notes.addEventListener("input", store);
  notes.addEventListener("blur", store);

  on(root, "[data-do]", "click", async (event, button) => {
    const action = button.dataset.do;
    const current = byId("modules", id);
    if (action === "edit-module") editModule(current);
    if (action === "new-resource") editResource(null, { moduleId: current.id, topicId: current.topicId });
    if (action === "log-learning") openLog("learning", { topicId: current.topicId, moduleId: current.id });
    if (action === "toggle") {
      const done = !current.done;
      await save("modules", { ...current, notes: notes.value, done, doneAt: done ? todayISO() : null });
      if (done) toast("Part done");
    }
  });

  on(root, "[data-edit-resource]", "click", (event, button) =>
    editResource(byId("resources", button.dataset.editResource), { moduleId: id }));

  /* Leaving mid-sentence should still keep the sentence. */
  return () => {
    const current = byId("modules", id);
    if (current && notes.value !== (current.notes || "")) save("modules", { ...current, notes: notes.value }, { quiet: true });
  };
}
