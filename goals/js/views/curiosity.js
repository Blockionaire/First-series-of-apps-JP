/* =====================================================================
   GOALS — learn
   =====================================================================
   A topic a month. This month's is open on the page with the next parts
   ready to tick; the rest of the line-up sits underneath in order, and
   ideas without a month wait at the bottom.
   ===================================================================== */

import { state, currentTopic, entriesFor, modulesOf } from "../store.js";
import { topicProgress, durationMinutes } from "../progress.js";
import { pageHead, empty } from "../cards.js";
import { moduleRow, hookModules } from "./topic.js";
import { editTopic, editBacklog, promoteBacklog } from "../forms.js";
import { openLog } from "../log.js";
import { esc, on, formatDuration, monthWord, pluralise } from "../util.js";
import { icon } from "../icons.js";

export const title = () => "Learn";

const byMonth = (a, b) => String(a.month || "9999").localeCompare(String(b.month || "9999")) || (a.order || 0) - (b.order || 0);

export function html() {
  const now = currentTopic();
  const waiting = state.topics.filter(t => t.status !== "completed" && t !== now).sort(byMonth);
  const done = state.topics.filter(t => t.status === "completed");
  const lessons = entriesFor({ type: "learning" });
  const minutes = lessons.reduce((sum, entry) => sum + durationMinutes(entry), 0);

  return `
    ${pageHead({ title: "Learn", facts: lessons.length
      ? `<span><b>${lessons.length}</b> ${lessons.length === 1 ? "lesson" : "lessons"}</span>${minutes ? `<span><b>${formatDuration(minutes)}</b> spent</span>` : ""}` : "" })}

    ${now ? nowBlock(now) : empty("No topic yet.", "Pick something you want to understand and give it a month.",
      `<button class="btn btn--main" data-do="new-topic">Add a topic</button>`)}

    ${now || waiting.length ? `
      <section>
        <div class="section__head"><h2 class="h2">Coming up</h2><button class="text-link" data-do="new-topic">Add a topic</button></div>
        ${waiting.length ? `<div class="rows">${waiting.map(topicRow).join("")}</div>` : empty("Nothing planned after this one.")}
      </section>` : ""}

    <section>
      <div class="section__head"><h2 class="h2">Ideas</h2><button class="text-link" data-do="new-backlog">Add an idea</button></div>
      ${state.backlog.length ? `<div class="rows">
        ${state.backlog.map(item => `
          <div class="row">
            <button class="row__main" data-backlog="${item.id}" style="text-align:left">
              <span class="row__title">${esc(item.title)}</span>
              ${item.note ? `<span class="row__sub">${esc(item.note)}</span>` : ""}
            </button>
            <button class="text-link" data-promote="${item.id}">Plan it</button>
          </div>`).join("")}
      </div>` : empty("No ideas waiting.", "Whatever you catch yourself wondering about goes here.")}
    </section>

    ${done.length ? `
      <section>
        <div class="section__head"><h2 class="h2">Finished</h2></div>
        <div class="rows">${done.map(topicRow).join("")}</div>
      </section>` : ""}`;
}

function nowBlock(topic) {
  const t = topicProgress(topic);
  const next = modulesOf(topic.id).filter(module => !module.done).slice(0, 3);
  return `
    <section class="lesson flush">
      <div class="lesson__top">
        <div>
          <p class="small">${topic.month ? esc(monthWord(topic.month)) : "Now"}</p>
          <a class="h1" style="display:block" href="#/topic/${topic.id}">${esc(topic.title)}</a>
        </div>
        ${topic.cover ? `<img class="cover" src="${esc(topic.cover)}" alt="">` : ""}
      </div>
      ${topic.outcome ? `<p class="lede" style="margin-top:8px">${esc(topic.outcome)}</p>` : ""}
      ${t.total ? `
        <div class="meter" style="margin-top:16px"><span style="width:${Math.round(t.fraction * 100)}%"></span></div>
        <p class="small num" style="margin-top:7px">${t.done} of ${t.total} parts done${t.minutes ? `, ${formatDuration(t.minutes)} spent` : ""}</p>` : ""}
      ${next.length ? `<div class="rows">${next.map(module => moduleRow(module)).join("")}</div>` : ""}
      <div class="btns">
        <button class="btn btn--main" data-do="log-learning">Log a lesson</button>
        <a class="btn" href="#/topic/${topic.id}">Open topic</a>
      </div>
    </section>`;
}

function topicRow(topic) {
  const t = topicProgress(topic);
  return `
    <a class="row" href="#/topic/${topic.id}">
      <span class="row__main">
        <span class="row__title">${esc(topic.title)}</span>
        <span class="row__sub">${topic.month ? esc(monthWord(topic.month)) : "No month yet"}</span>
      </span>
      <span class="row__side num">${t.done ? `${t.done} of ${pluralise(t.total, "part")}` : pluralise(t.total, "part")}</span>
      ${icon("chevron", { size: 18 })}
    </a>`;
}

export function mount(root) {
  hookModules(root);
  on(root, "[data-do]", "click", (event, button) => {
    const action = button.dataset.do;
    if (action === "new-topic") editTopic(null);
    if (action === "new-backlog") editBacklog(null);
    if (action === "log-learning") openLog("learning", { topicId: currentTopic()?.id });
  });
  const idea = id => state.backlog.find(item => item.id === id);
  on(root, "[data-backlog]", "click", (event, button) => editBacklog(idea(button.dataset.backlog)));
  on(root, "[data-promote]", "click", async (event, button) => {
    const item = idea(button.dataset.promote);
    if (item) editTopic(await promoteBacklog(item));
  });
}
