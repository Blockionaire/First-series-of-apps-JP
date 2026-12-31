/* =====================================================================
   GOALS — one topic
   =====================================================================
   What you want out of it, the parts that get you there, and the links
   and notes gathered along the way.
   ===================================================================== */

import { state, byId, modulesOf, resourcesOf, notesOf, save, entriesFor, currentTopic } from "../store.js";
import { topicProgress } from "../progress.js";
import { pageHead, empty } from "../cards.js";
import { editTopic, editModule, editNote, editResource } from "../forms.js";
import { openLog, entryList, hookEntryList } from "../log.js";
import { noteRow } from "./goal.js";
import { esc, on, formatDuration, monthOf, monthWord, todayISO, toast } from "../util.js";
import { icon } from "../icons.js";

export const title = ([id]) => byId("topics", id)?.title || "Topic";

export function html([id]) {
  const topic = byId("topics", id);
  if (!topic) return pageHead({ title: "That topic is gone", back: { href: "#/curiosity", label: "Learn" } });

  const t = topicProgress(topic);
  const modules = modulesOf(topic.id);
  const resources = resourcesOf({ topicId: topic.id });
  const notes = notesOf("topic", topic.id);
  const sessions = entriesFor({ topicId: topic.id, type: "learning", limit: 8 });
  const isNow = currentTopic()?.id === topic.id;

  return `
    ${pageHead({
      title: topic.title,
      back: { href: "#/curiosity", label: "Learn" },
      tools: `<button class="tool" data-do="edit-topic" aria-label="Edit this topic">${icon("edit", { size: 21 })}</button>`,
      lede: topic.outcome || "",
      facts: `<span>${topic.status === "completed" ? "Finished" : topic.month ? esc(monthWord(topic.month)) : "No month yet"}</span>
        ${t.total ? `<span><b>${t.done}</b> of ${t.total} parts</span>` : ""}
        ${t.minutes ? `<span><b>${formatDuration(t.minutes)}</b> spent</span>` : ""}`,
    })}
    ${topic.cover ? `<img class="cover cover--wide flush" src="${esc(topic.cover)}" alt="">` : ""}

    <div class="btns flush">
      <button class="btn btn--main" data-do="log-learning">Log a lesson</button>
      ${!isNow && topic.status !== "completed" ? `<button class="btn" data-do="make-current">Learn this now</button>` : ""}
      ${topic.status !== "completed" && t.total && t.done === t.total ? `<button class="btn" data-do="finish">Finish this topic</button>` : ""}
      ${topic.status === "completed" ? `<button class="btn" data-do="reopen">Reopen</button>` : ""}
    </div>

    <section>
      <div class="section__head"><h2 class="h2">Parts</h2><button class="text-link" data-do="new-module">Add a part</button></div>
      ${modules.length ? `<div class="rows">${modules.map(moduleRow).join("")}</div>`
        : empty("No parts yet.", "Cut the topic into five to ten pieces you can finish in a lesson.")}
    </section>

    <section>
      <div class="section__head"><h2 class="h2">Links and books</h2><button class="text-link" data-do="new-resource">Save one</button></div>
      ${resources.length ? `<div class="rows">${resources.map(resourceRow).join("")}</div>` : empty("Nothing saved yet.")}
    </section>

    <section>
      <div class="section__head"><h2 class="h2">Notes</h2><button class="text-link" data-do="new-note">Write a note</button></div>
      ${notes.length ? `<div class="rows">${notes.map(noteRow).join("")}</div>` : empty("No notes yet.")}
    </section>

    ${sessions.length ? `
      <section>
        <div class="section__head"><h2 class="h2">Lessons</h2></div>
        ${entryList(sessions)}
      </section>` : ""}`;
}

export const moduleRow = module => `
  <div class="row ${module.done ? "is-done" : ""}">
    <input class="tick" type="checkbox" data-tick-module="${module.id}" ${module.done ? "checked" : ""} aria-label="${esc(module.title)}">
    <a class="row__main" href="#/module/${module.id}"><span class="row__title">${esc(module.title)}</span>
      ${(module.notes || "").trim() ? `<span class="row__sub">Has notes</span>` : ""}</a>
    ${icon("chevron", { size: 18 })}
  </div>`;

export function hookModules(root) {
  root.addEventListener("change", async event => {
    const box = event.target.closest("[data-tick-module]");
    const module = box && byId("modules", box.dataset.tickModule);
    if (!module) return;
    await save("modules", { ...module, done: box.checked, doneAt: box.checked ? todayISO() : null });
    if (box.checked) toast("Part done");
  });
}

export function resourceRow(resource) {
  const inner = `
    <span class="row__title">${esc(resource.title)}</span>
    <span class="row__sub">${esc([resource.type, resource.note].filter(Boolean).join(", "))}</span>`;
  const safe = /^https?:\/\//i.test(resource.url || "");
  return `
    <div class="row">
      ${safe ? `<a class="row__main" href="${esc(resource.url)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
        : `<div class="row__main">${inner}</div>`}
      <span class="row__side">${esc(resource.status || "")}</span>
      <button class="tool" data-edit-resource="${resource.id}" aria-label="Edit ${esc(resource.title)}">${icon("edit")}</button>
    </div>`;
}

export function mount(root, [id]) {
  const topic = byId("topics", id);
  if (!topic) return;
  hookEntryList(root);
  hookModules(root);

  on(root, "[data-do]", "click", async (event, button) => {
    const action = button.dataset.do;
    if (action === "edit-topic") editTopic(topic);
    if (action === "new-module") editModule(null, topic.id);
    if (action === "new-note") editNote(null, { level: "topic", refId: topic.id, title: topic.title });
    if (action === "new-resource") editResource(null, { topicId: topic.id });
    if (action === "log-learning") openLog("learning", { topicId: topic.id });

    if (action === "make-current") {
      for (const other of state.topics.filter(t => t.status === "current")) {
        await save("topics", { ...other, status: "upcoming" });
      }
      await save("topics", { ...topic, status: "current", month: monthOf(todayISO()) });
      toast(`${topic.title} is this month's topic`);
    }
    if (action === "finish") { await save("topics", { ...topic, status: "completed" }); toast("Topic finished"); }
    if (action === "reopen") { await save("topics", { ...topic, status: "upcoming" }); toast("Topic reopened"); }
  });

  on(root, "[data-note]", "click", (event, button) =>
    editNote(byId("notes", button.dataset.note), { level: "topic", refId: topic.id, title: topic.title }));
  on(root, "[data-edit-resource]", "click", (event, button) =>
    editResource(byId("resources", button.dataset.editResource), { topicId: topic.id }));
}
