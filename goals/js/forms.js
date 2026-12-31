/* =====================================================================
   GOALS — the editors
   =====================================================================
   Every "add" and "edit" in the app, in one place: periods, goals,
   milestones, numbers, rhythms, notes and links. They all use the
   same sheet, so adding something never takes you off the page you were
   reading.
   ===================================================================== */

import { state, save, remove, removeCascade, byId, metricsOf, standardsOf,
         milestonesOf, copyGoal } from "./store.js";
import { allTypes, SHAPES, UNITS, AGGREGATIONS, activityType } from "./data/types.js";
import { $, esc, sheet, confirmSheet, toast, todayISO, monthOf, monthName,
         newId, readImage, parseNumber } from "./util.js";

/* Read a field of a sheet by id. */
const read = (dialog, id) => {
  const el = $(`#${id}`, dialog);
  if (!el) return null;
  if (el.type === "checkbox") return el.checked;
  return el.value;
};

/* Parsed rather than trusted: a number input drops a comma-decimal
   without a word, and plenty of keyboards offer nothing else. */
const number = (dialog, id) => parseNumber(read(dialog, id));

/* ---------------------------------------------------------------
   Goal periods
   --------------------------------------------------------------- */
export function editPeriod(period = null) {
  const isNew = !period;
  const year = new Date().getFullYear();

  return sheet({
    title: isNew ? "New period" : "Edit period",
    body: `
      <label class="field">
        <span class="field__label">Title</span>
        <input class="input" id="title" maxlength="60"
               value="${esc(period ? period.title : "")}" placeholder="${year + 1}">
      </label>
      <div class="field field--split">
        <label>
          <span class="field__label">Starts</span>
          <input class="input" type="date" id="start" value="${esc(period ? period.start : "")}">
        </label>
        <label>
          <span class="field__label">Ends</span>
          <input class="input" type="date" id="end" value="${esc(period ? period.end : "")}">
        </label>
      </div>
      <label class="field">
        <span class="field__label">Description (optional)</span>
        <textarea class="input" id="description" rows="3"
                  placeholder="What are these months for?">${esc(period ? period.description : "")}</textarea>
      </label>`,
    footer: `
      ${period ? `<button class="btn btn--plain" data-delete>Delete</button>` : ""}
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn--main" data-save>Save</button>`,
    onMount: (dialog, close) => {
      $("[data-save]", dialog).addEventListener("click", async () => {
        const title = read(dialog, "title").trim();
        const start = read(dialog, "start");
        const end = read(dialog, "end");
        if (!title || !start || !end) return toast("Fill in a title and both dates", "bad");
        if (end < start) return toast("The end date is before the start date", "bad");

        const saved = await save("periods", {
          id: period ? period.id : undefined,
          title, start, end,
          description: read(dialog, "description").trim(),
        });
        if (isNew) location.hash = `#/goals/${saved.id}`;
        close(saved);
        toast(isNew ? "Period created" : "Saved");
      });

      hookDelete(dialog, close, period, "periods", {
        title: "Delete this period?",
        message: "Its goals go with it, with their milestones, numbers and rhythms. Your logs stay.",
      });
    },
  });
}

/* ---------------------------------------------------------------
   Goals
   --------------------------------------------------------------- */
export function editGoal(goal = null, periodId = null) {
  const isNew = !goal;
  const period = byId("periods", goal ? goal.periodId : periodId);

  return sheet({
    title: isNew ? "New goal" : "Edit goal",
    subtitle: period ? period.title : "",
    body: `
      <label class="field">
        <span class="field__label">The goal</span>
        <input class="input" id="title" maxlength="120" value="${esc(goal ? goal.title : "")}"
               placeholder="Run a half marathon">
      </label>
      <label class="field">
        <span class="field__label">Short name</span>
        <input class="input" id="key" maxlength="24" value="${esc(goal ? goal.key || "" : "")}"
               placeholder="Running">
        <span class="field__help" style="display:block">Shown on Today and in the year.</span>
      </label>
      <label class="field">
        <span class="field__label">What does reaching it look like?</span>
        <textarea class="input" id="objective" rows="3"
                  placeholder="By the end of the year…">${esc(goal ? goal.objective : "")}</textarea>
      </label>
      <label class="field">
        <span class="field__label">Why it matters (optional)</span>
        <textarea class="input" id="why" rows="3">${esc(goal ? goal.why || "" : "")}</textarea>
      </label>
      <label class="field">
        <span class="field__label">Target date</span>
        <input class="input" type="date" id="targetDate"
               value="${esc(goal ? goal.targetDate || "" : (period ? period.end : ""))}">
      </label>
      ${goal && state.periods.length > 1 ? `
        <label class="field">
          <span class="field__label">Take it along to another period</span>
          <select class="input" id="copyTo">
            <option value="">Not now</option>
            ${state.periods.filter(p => p.id !== goal.periodId).map(p => `<option value="${p.id}">${esc(p.title)}</option>`).join("")}
          </select>
          <span class="field__help" style="display:block">Copies the goal with its numbers and weekly rhythm. Milestones and logs stay here.</span>
        </label>` : ""}`,
    footer: `
      ${goal ? `<button class="btn btn--plain" data-delete>Delete</button>` : ""}
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn--main" data-save>Save</button>`,
    onMount: (dialog, close) => {
      $("[data-save]", dialog).addEventListener("click", async () => {
        const title = read(dialog, "title").trim();
        if (!title) return toast("Give the goal a title", "bad");

        const saved = await save("goals", {
          id: goal ? goal.id : undefined,
          periodId: goal ? goal.periodId : periodId,
          title,
          key: read(dialog, "key").trim(),
          objective: read(dialog, "objective").trim(),
          why: read(dialog, "why").trim(),
          targetDate: read(dialog, "targetDate") || null,
          order: goal ? goal.order : state.goals.length,
        });
        const target = read(dialog, "copyTo");
        close(saved);
        if (target) {
          const copy = await copyGoal(saved, target);
          location.hash = `#/goal/${copy.id}`;
          return toast(`Copied to ${byId("periods", target).title}`);
        }
        toast(isNew ? "Goal added" : "Goal saved");
        if (isNew) location.hash = `#/goal/${saved.id}`;
      });

      hookDelete(dialog, close, goal, "goals", {
        title: "Delete this goal?",
        message: "Its milestones, numbers and rhythms go with it. Your logs stay.",
      });
    },
  });
}

/* ---------------------------------------------------------------
   Milestones
   --------------------------------------------------------------- */
export function editMilestone(milestone = null, goalId = null, month = null) {
  const owner = milestone ? milestone.goalId : goalId;
  const goal = byId("goals", owner);
  const period = goal ? byId("periods", goal.periodId) : null;
  const months = period ? monthsBetween(period.start, period.end) : [monthOf(todayISO())];

  return sheet({
    title: milestone ? "Edit milestone" : "New milestone",
    subtitle: goal ? goal.title : "",
    body: `
      <label class="field">
        <span class="field__label">What have you reached?</span>
        <input class="input" id="title" maxlength="160" value="${esc(milestone ? milestone.title : "")}"
               placeholder="First 10 km without a break">
      </label>
      <label class="field">
        <span class="field__label">Month</span>
        <select class="input" id="month">
          <option value="">Any time</option>
          ${months.map(m => `
            <option value="${m}" ${(milestone ? milestone.month : month) === m ? "selected" : ""}>
              ${monthName(m)}
            </option>`).join("")}
        </select>
      </label>
      <label class="switch">
        <input class="tick" type="checkbox" id="done" ${milestone && milestone.done ? "checked" : ""}>
        <span>Already reached</span>
      </label>`,
    footer: `
      ${milestone ? `<button class="btn btn--plain" data-delete>Delete</button>` : ""}
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn--main" data-save>Save</button>`,
    onMount: (dialog, close) => {
      $("[data-save]", dialog).addEventListener("click", async () => {
        const title = read(dialog, "title").trim();
        if (!title) return toast("Describe the milestone first", "bad");
        const done = read(dialog, "done");

        const saved = await save("milestones", {
          id: milestone ? milestone.id : undefined,
          goalId: owner,
          title,
          month: read(dialog, "month") || null,
          done,
          doneAt: done ? (milestone && milestone.doneAt) || todayISO() : null,
          order: milestone ? milestone.order : milestonesOf(owner).length,
        });
        close(saved);
        toast("Saved");
      });

      hookDelete(dialog, close, milestone, "milestones", {
        title: "Delete this milestone?",
        message: "It disappears from the month and from the counts.",
      });
    },
  });
}

/* ---------------------------------------------------------------
   Numbers
   --------------------------------------------------------------- */
export function editMetric(metric = null, goalId = null) {
  const owner = metric ? metric.goalId : goalId;
  const goal = byId("goals", owner);

  return sheet({
    title: metric ? "Edit number" : "New number",
    subtitle: goal ? goal.title : "",
    body: `
      <label class="field">
        <span class="field__label">Name</span>
        <input class="input" id="name" maxlength="40" value="${esc(metric ? metric.name : "")}"
               placeholder="Kilometres run">
      </label>

      <div class="field field--split">
        <label>
          <span class="field__label">Unit</span>
          <select class="input" id="unit">
            ${UNITS.map(unit => `
              <option value="${unit.id}" ${metric && metric.unit === unit.id ? "selected" : ""}>${unit.label}</option>`).join("")}
          </select>
        </label>
        <label>
          <span class="field__label">Better is</span>
          <select class="input" id="direction">
            <option value="up" ${!metric || metric.direction === "up" ? "selected" : ""}>Higher</option>
            <option value="down" ${metric && metric.direction === "down" ? "selected" : ""}>Lower</option>
          </select>
        </label>
      </div>

      <label class="field">
        <span class="field__label">Which figure counts?</span>
        <select class="input" id="aggregation">
          ${AGGREGATIONS.map(a => `
            <option value="${a.id}" ${metric && metric.aggregation === a.id ? "selected" : ""}>${a.label}${a.help ? `, ${a.help}` : ""}</option>`).join("")}
        </select>
      </label>

      ${typeField("Comes from", metric ? metric.type : null, true)}

      <div class="field field--split">
        <label>
          <span class="field__label">Starts at</span>
          <input class="input num" type="text" inputmode="decimal" id="start"
                 value="${metric && metric.start !== null ? metric.start : ""}">
        </label>
        <label>
          <span class="field__label">Target</span>
          <input class="input num" type="text" inputmode="decimal" id="target"
                 value="${metric && metric.target !== null ? metric.target : ""}">
        </label>
      </div>

      <label class="switch">
        <input class="tick" type="checkbox" id="headline" ${metric && metric.headline ? "checked" : ""}>
        <span>Show this one in the year</span>
      </label>`,
    footer: `
      ${metric ? `<button class="btn btn--plain" data-delete>Delete</button>` : ""}
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn--main" data-save>Save</button>`,
    onMount: (dialog, close) => {
      hookTypeField(dialog);
      $("[data-save]", dialog).addEventListener("click", async () => {
        const name = read(dialog, "name").trim();
        if (!name) return toast("Give the number a name", "bad");
        const type = await chosenType(dialog);
        if (type === false) return;
        const headline = read(dialog, "headline");

        /* Only one metric can be the headline. */
        if (headline) {
          for (const other of metricsOf(owner)) {
            if (other.headline && (!metric || other.id !== metric.id)) {
              await save("metrics", { ...other, headline: false });
            }
          }
        }

        const aggregation = read(dialog, "aggregation");
        const saved = await save("metrics", {
          id: metric ? metric.id : undefined,
          goalId: owner,
          name,
          unit: read(dialog, "unit"),
          direction: read(dialog, "direction"),
          aggregation,
          type,
          source: aggregation === "count" ? "type" : (activityType(type)?.unit ? "entry" : "duration"),
          start: number(dialog, "start"),
          target: number(dialog, "target"),
          headline,
          order: metric ? metric.order : metricsOf(owner).length,
        });
        close(saved);
        toast("Saved");
      });

      hookDelete(dialog, close, metric, "metrics", {
        title: "Delete this number?",
        message: "The logs behind it stay; only this way of counting them goes.",
      });
    },
  });
}

/* ---------------------------------------------------------------
   Weekly rhythms
   --------------------------------------------------------------- */
export function editStandard(standard = null, goalId = null) {
  const owner = standard ? standard.goalId : goalId;
  const goal = byId("goals", owner);

  return sheet({
    title: standard ? "Edit rhythm" : "New weekly rhythm",
    subtitle: goal ? goal.title : "",
    body: `
      <label class="field">
        <span class="field__label">Name</span>
        <input class="input" id="title" maxlength="40" value="${esc(standard ? standard.title : "")}"
               placeholder="Go running">
      </label>

      ${typeField("Counts when you log", standard ? standard.type : null)}

      <label class="field">
        <span class="field__label">Counted as</span>
        <select class="input" id="unit">
          <option value="sessions" ${!standard || standard.unit === "sessions" ? "selected" : ""}>Times per week</option>
          <option value="days" ${standard && standard.unit === "days" ? "selected" : ""}>Days per week</option>
          <option value="hours" ${standard && standard.unit === "hours" ? "selected" : ""}>Hours per week</option>
          <option value="amount" ${standard && standard.unit === "amount" ? "selected" : ""}>Total amount per week</option>
          <option value="tags" ${standard && standard.unit === "tags" ? "selected" : ""}>Every kind of session at least once</option>
        </select>
      </label>

      <div class="field field--split" id="range">
        <label>
          <span class="field__label">At least</span>
          <input class="input num" type="text" inputmode="decimal" id="min"
                 value="${standard && standard.min !== null ? standard.min : 1}">
        </label>
        <label>
          <span class="field__label">Up to (optional)</span>
          <input class="input num" type="text" inputmode="decimal" id="max"
                 value="${standard && standard.max !== null ? standard.max : ""}">
        </label>
      </div>

      <label class="field">
        <span class="field__label">Note (optional)</span>
        <textarea class="input" id="note" rows="2">${esc(standard ? standard.note || "" : "")}</textarea>
      </label>`,
    footer: `
      ${standard ? `<button class="btn btn--plain" data-delete>Delete</button>` : ""}
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn--main" data-save>Save</button>`,
    onMount: (dialog, close) => {
      hookTypeField(dialog);
      const unit = $("#unit", dialog);
      const range = $("#range", dialog);
      const sync = () => { range.hidden = unit.value === "tags"; };
      unit.addEventListener("change", sync);
      sync();

      $("[data-save]", dialog).addEventListener("click", async () => {
        const title = read(dialog, "title").trim();
        if (!title) return toast("Give the rhythm a name", "bad");
        const type = await chosenType(dialog);
        if (!type) return;
        const unitValue = read(dialog, "unit");
        const definition = activityType(type);

        const saved = await save("standards", {
          id: standard ? standard.id : undefined,
          goalId: owner,
          title,
          type,
          unit: unitValue,
          per: "week",
          min: unitValue === "tags" ? 1 : (number(dialog, "min") || 1),
          max: unitValue === "tags" ? null : number(dialog, "max"),
          tags: unitValue === "tags" && definition && definition.tags ? definition.tags.map(t => t.id) : [],
          note: read(dialog, "note").trim(),
          order: standard ? standard.order : standardsOf(owner).length,
        });
        close(saved);
        toast("Saved");
      });

      hookDelete(dialog, close, standard, "standards", {
        title: "Delete this rhythm?",
        message: "It disappears from Today and from your reviews. Your logs stay.",
      });
    },
  });
}

/* ---------------------------------------------------------------
   Where a number or a rhythm gets its logs from
   ---------------------------------------------------------------
   One of the known kinds, or one you make up on the spot. A kind you
   make up is yours: it is stored with your goals.
   --------------------------------------------------------------- */
const NEW_TYPE = "new:";

function typeField(label, selected, optional = false) {
  return `
    <label class="field">
      <span class="field__label">${label}</span>
      <select class="input" id="type">
        ${optional ? `<option value="">Nothing yet</option>` : ""}
        ${allTypes().map(type => `<option value="${esc(type.id)}" ${type.id === selected ? "selected" : ""}>${esc(type.label)}</option>`).join("")}
        ${selected && !allTypes().some(type => type.id === selected)
          ? `<option value="${esc(selected)}" selected>${esc(activityType(selected).label)}</option>` : ""}
        <option value="${NEW_TYPE}">Something new…</option>
      </select>
    </label>
    <div id="newType" class="field field--split" hidden>
      <label>
        <span class="field__label">Call it</span>
        <input class="input" id="typeLabel" maxlength="40" placeholder="Swim">
      </label>
      <label>
        <span class="field__label">What to note</span>
        <select class="input" id="typeShape">
          ${SHAPES.map(shape => `<option value="${shape.id}">${shape.label}</option>`).join("")}
        </select>
      </label>
    </div>`;
}

function hookTypeField(dialog) {
  const select = $("#type", dialog);
  const sync = () => { $("#newType", dialog).hidden = select.value !== NEW_TYPE; };
  select.addEventListener("change", sync);
  sync();
}

/* The id to store, null for "nothing yet", false when it cannot be saved
   as it stands. */
async function chosenType(dialog) {
  const value = read(dialog, "type");
  if (value !== NEW_TYPE) return value || null;

  const label = read(dialog, "typeLabel").trim();
  if (!label) { toast("Give the new log a name", "bad"); return false; }
  const { id: shape, label: _label, ...definition } = SHAPES.find(option => option.id === read(dialog, "typeShape"));
  const typeId = `own-${newId()}`;
  await save("types", { id: `type:${typeId}`, typeId, label, action: `Log ${label.toLowerCase()}`, ...definition });
  return typeId;
}

/* ---------------------------------------------------------------
   Notes
   ---------------------------------------------------------------
   Plain text on a goal, a topic or a module. No editor, on purpose.
   --------------------------------------------------------------- */
export function editNote(note = null, { level, refId, title = "" } = {}) {
  return sheet({
    title: note ? "Edit note" : "New note",
    subtitle: title,
    body: `
      <label class="field">
        <span class="field__label">Heading (optional)</span>
        <input class="input" id="title" maxlength="80" value="${esc(note ? note.title || "" : "")}">
      </label>
      <label class="field">
        <span class="field__label">Note</span>
        <textarea class="input" id="text" rows="9"
                  placeholder="What did you work out?">${esc(note ? note.text : "")}</textarea>
      </label>`,
    footer: `
      ${note ? `<button class="btn btn--plain" data-delete>Delete</button>` : ""}
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn--main" data-save>Save</button>`,
    onMount: (dialog, close) => {
      $("[data-save]", dialog).addEventListener("click", async () => {
        const text = read(dialog, "text").trim();
        if (!text) return toast("Write something first", "bad");

        const saved = await save("notes", {
          id: note ? note.id : undefined,
          level: note ? note.level : level,
          refId: note ? note.refId : refId,
          title: read(dialog, "title").trim(),
          text,
          date: note ? note.date : todayISO(),
        });
        close(saved);
        toast("Note saved");
      });

      hookDelete(dialog, close, note, "notes", {
        title: "Delete this note?",
        message: "Gone for good.",
      });
    },
  });
}

/* ---------------------------------------------------------------
   Resources
   --------------------------------------------------------------- */
export const RESOURCE_TYPES = ["YouTube", "Article", "Book", "Podcast", "Website", "Other"];
export const RESOURCE_STATUSES = ["Saved", "In progress", "Completed"];

export function editResource(resource = null, { topicId = null, moduleId = null, goalId = null } = {}) {
  return sheet({
    title: resource ? "Edit" : "Save a link or book",
    body: `
      <label class="field">
        <span class="field__label">Title</span>
        <input class="input" id="title" maxlength="120" value="${esc(resource ? resource.title : "")}"
               placeholder="Title">
      </label>
      <label class="field">
        <span class="field__label">Link (optional)</span>
        <input class="input" id="url" type="url" inputmode="url" value="${esc(resource ? resource.url || "" : "")}"
               placeholder="https://">
      </label>
      <div class="field field--split">
        <label>
          <span class="field__label">Kind</span>
          <select class="input" id="type">
            ${RESOURCE_TYPES.map(type => `
              <option value="${type}" ${resource && resource.type === type ? "selected" : ""}>${type}</option>`).join("")}
          </select>
        </label>
        <label>
          <span class="field__label">Status</span>
          <select class="input" id="status">
            ${RESOURCE_STATUSES.map(status => `
              <option value="${status}" ${resource && resource.status === status ? "selected" : ""}>${status}</option>`).join("")}
          </select>
        </label>
      </div>
      <label class="field">
        <span class="field__label">Note (optional)</span>
        <textarea class="input" id="note" rows="2">${esc(resource ? resource.note || "" : "")}</textarea>
      </label>`,
    footer: `
      ${resource ? `<button class="btn btn--plain" data-delete>Delete</button>` : ""}
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn--main" data-save>Save</button>`,
    onMount: (dialog, close) => {
      $("[data-save]", dialog).addEventListener("click", async () => {
        const title = read(dialog, "title").trim();
        if (!title) return toast("Give it a title", "bad");

        const saved = await save("resources", {
          id: resource ? resource.id : undefined,
          topicId: resource ? resource.topicId : topicId,
          moduleId: resource ? resource.moduleId : moduleId,
          goalId: resource ? resource.goalId : goalId,
          title,
          url: read(dialog, "url").trim(),
          type: read(dialog, "type"),
          status: read(dialog, "status"),
          note: read(dialog, "note").trim(),
        });
        close(saved);
        toast("Saved");
      });

      hookDelete(dialog, close, resource, "resources", {
        title: "Delete this link?",
        message: "Only the link goes; your notes stay.",
      });
    },
  });
}


/* ---------------------------------------------------------------
   Curiosity topics
   --------------------------------------------------------------- */
export function editTopic(topic = null) {
  const months = nextMonths(14);

  return sheet({
    title: topic ? "Edit topic" : "New topic",
    body: `
      <label class="field">
        <span class="field__label">Topic</span>
        <input class="input" id="title" maxlength="60" value="${esc(topic ? topic.title : "")}"
               placeholder="Astronomy">
      </label>
      <label class="field">
        <span class="field__label">What do you want to get out of it?</span>
        <textarea class="input" id="outcome" rows="3"
                  placeholder="Name what I see on a clear night.">${esc(topic ? topic.outcome || "" : "")}</textarea>
      </label>
      <div class="field">
        <label>
          <span class="field__label">Month</span>
          <select class="input" id="month">
            <option value="">Later</option>
            ${months.map(month => `
              <option value="${month}" ${topic && topic.month === month ? "selected" : ""}>${monthName(month)}</option>`).join("")}
          </select>
        </label>
      </div>
      <div class="field">
        <span class="field__label">Photo (optional)</span>
        <div class="btns" style="align-items:center">
          <div id="preview">${topic && topic.cover ? `<img class="cover" src="${esc(topic.cover)}" alt="">` : ""}</div>
            <button type="button" class="btn" data-pick-cover>Choose a photo</button>
            ${topic && topic.cover ? `<button type="button" class="btn btn--plain" data-drop-cover>Remove</button>` : ""}
            <input type="file" id="cover" accept="image/*" hidden>
        </div>
      </div>`,
    footer: `
      ${topic ? `<button class="btn btn--plain" data-delete>Delete</button>` : ""}
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn--main" data-save>Save</button>`,
    onMount: (dialog, close) => {
      let cover = topic ? topic.cover : null;
      const preview = $("#preview", dialog);
      const file = $("#cover", dialog);

      $("[data-pick-cover]", dialog).addEventListener("click", () => file.click());
      file.addEventListener("change", async event => {
        const chosen = event.target.files[0];
        if (!chosen) return;
        try {
          cover = await readImage(chosen, { max: 1200, quality: .72 });
          preview.innerHTML = `<img class="cover" src="${cover}" alt="">`;
        } catch (e) {
          console.error(e);
          toast("That image could not be read", "bad");
        }
      });

      const drop = $("[data-drop-cover]", dialog);
      if (drop) drop.addEventListener("click", () => {
        cover = null;
        preview.innerHTML = "";
      });

      $("[data-save]", dialog).addEventListener("click", async () => {
        const title = read(dialog, "title").trim();
        if (!title) return toast("Give the topic a name", "bad");
        const saved = await save("topics", {
          id: topic ? topic.id : undefined,
          title,
          outcome: read(dialog, "outcome").trim(),
          month: read(dialog, "month") || null,
          status: topic ? topic.status : "upcoming",
          cover,
          order: topic ? topic.order : state.topics.length,
        });
        close(saved);
        toast("Topic saved");
        if (!topic) location.hash = `#/topic/${saved.id}`;
      });

      hookDelete(dialog, close, topic, "topics", {
        title: "Delete this topic?",
        message: "Its parts and saved links go with it.",
      });
    },
  });
}

function nextMonths(count) {
  const months = [];
  const today = new Date();
  for (let i = -2; i < count - 2; i++) {
    const date = new Date(today.getFullYear(), today.getMonth() + i, 1);
    months.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
  }
  return months;
}

/* ---------------------------------------------------------------
   Learning modules
   --------------------------------------------------------------- */
export function editModule(module = null, topicId = null) {
  const owner = module ? module.topicId : topicId;

  return sheet({
    title: module ? "Edit part" : "New part",
    body: `
      <label class="field">
        <span class="field__label">What is this part about?</span>
        <input class="input" id="title" maxlength="80" value="${esc(module ? module.title : "")}"
               placeholder="The planets">
      </label>`,
    footer: `
      ${module ? `<button class="btn btn--plain" data-delete>Delete</button>` : ""}
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn--main" data-save>Save</button>`,
    onMount: (dialog, close) => {
      $("[data-save]", dialog).addEventListener("click", async () => {
        const title = read(dialog, "title").trim();
        if (!title) return toast("Give the part a name", "bad");

        const saved = await save("modules", {
          id: module ? module.id : undefined,
          topicId: owner,
          title,
          done: module ? module.done : false,
          doneAt: module ? module.doneAt : null,
          notes: module ? module.notes : "",
          order: module ? module.order : state.modules.filter(m => m.topicId === owner).length,
        });
        close(saved);
        toast("Saved");
      });

      hookDelete(dialog, close, module, "modules", {
        title: "Delete this part?",
        message: "Your notes on it go too.",
      });
    },
  });
}

/* ---------------------------------------------------------------
   The curiosity backlog
   --------------------------------------------------------------- */
export function editBacklog(item = null) {
  return sheet({
    title: item ? "Edit idea" : "New idea",
    subtitle: item ? "" : "Something to look into later.",
    body: `
      <label class="field">
        <span class="field__label">What?</span>
        <input class="input" id="title" maxlength="60" value="${esc(item ? item.title : "")}"
               placeholder="How bridges work">
      </label>
      <label class="field">
        <span class="field__label">Why (optional)</span>
        <input class="input" id="note" maxlength="140" value="${esc(item ? item.note || "" : "")}">
      </label>`,
    footer: `
      ${item ? `<button class="btn btn--plain" data-delete>Delete</button>` : ""}
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn--main" data-save>Save</button>`,
    onMount: (dialog, close) => {
      $("[data-save]", dialog).addEventListener("click", async () => {
        const title = read(dialog, "title").trim();
        if (!title) return toast("Give it a name", "bad");

        const saved = await save("backlog", {
          id: item ? item.id : undefined,
          title,
          note: read(dialog, "note").trim(),
          order: item ? item.order : state.backlog.length,
        });
        close(saved);
        toast(item ? "Idea saved" : "Idea added");
      });

      hookDelete(dialog, close, item, "backlog", {
        title: "Remove this?",
        message: "You can always add it again.",
      });
    },
  });
}

/* A backlog item that has waited long enough becomes a real topic, with
   its note carried over as the outcome. */
export async function promoteBacklog(item) {
  const topic = await save("topics", {
    title: item.title,
    outcome: item.note || "",
    month: null,
    status: "upcoming",
    cover: null,
    order: state.topics.length,
    notes: "",
  });
  await remove("backlog", item.id);
  return topic;
}

/* ---------------------------------------------------------------
   Shared bits
   --------------------------------------------------------------- */
function hookDelete(dialog, close, record, collection, copy) {
  const button = $("[data-delete]", dialog);
  if (!button || !record) return;

  button.addEventListener("click", async () => {
    const sure = await confirmSheet(copy);
    if (!sure) return;
    if (["periods", "goals", "topics", "modules"].includes(collection)) await removeCascade(collection, record.id);
    else await remove(collection, record.id);
    close("deleted");
    toast("Deleted");
  });
}

export function monthsBetween(start, end) {
  const months = [];
  let cursor = monthOf(start);
  const last = monthOf(end);
  while (cursor <= last) {
    months.push(cursor);
    const [y, m] = cursor.split("-").map(Number);
    const next = new Date(y, m, 1);
    cursor = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
  }
  return months;
}
