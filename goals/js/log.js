/* =====================================================================
   GOALS — logging
   =====================================================================
   The sheet that opens from the ＋ in the tab bar and from every quick
   action on Home. Two steps at most: pick what you are logging, fill in
   the one or two fields that type actually has, save.

   Which fields appear is decided by the type in data/types.js, so a
   weight reading never asks for a duration and a gym session never asks
   for an amount.
   ===================================================================== */

import { state, logEntry, remove as removeEntry, loggableTypes,
         byId, currentTopic, modulesOf } from "./store.js";
import { activityType } from "./data/types.js";
import { goalName, empty as emptyBlock } from "./cards.js";
import { $, $$, esc, sheet, confirmSheet, toast, todayISO, formatValue,
         formatDate, formatDuration, formatClock, formatPace, relativeDay,
         parseNumber, minutesFrom, splitMinutes } from "./util.js";
import { durationMinutes } from "./progress.js";
import { swipeRow } from "./gestures.js";

/* ---------------------------------------------------------------
   Step one: what are you logging?
   ---------------------------------------------------------------
   Grouped by goal, because that is how you remember it.
   --------------------------------------------------------------- */
export function openLog(type = null, extra = {}) {
  if (type) return openForm(type, extra);

  const groups = new Map();
  for (const option of loggableTypes()) {
    if (!groups.has(option.goalId)) groups.set(option.goalId, []);
    groups.get(option.goalId).push(activityType(option.type));
  }

  sheet({
    title: extra.date && extra.date !== todayISO() ? `Log for ${formatDate(extra.date, "full")}` : "What did you do?",
    body: Array.from(groups, ([goalId, types]) => `
      <div class="pick__group">
        <p class="pick__goal">${esc(goalId ? goalName(byId("goals", goalId)) : "Learning")}</p>
        <div class="pick__list">
          ${types.map(definition => `<button class="choice" data-type="${esc(definition.id)}">${esc(definition.label)}</button>`).join("")}
        </div>
      </div>`).join(""),
    onMount: (dialog, close) => {
      $$("[data-type]", dialog).forEach(button => button.addEventListener("click", () => {
        close(null);
        logNow(button.dataset.type, extra);
      }));
    },
  });
}

/* A kind of log with nothing to fill in takes one tap, and one more to
   take it back. Everything else opens its form. */
export async function logNow(type, extra = {}) {
  const definition = activityType(type);
  if (!definition?.quick) return openForm(type, extra);
  const entry = await logEntry({ type, date: extra.date });
  toast(`${definition.label} logged`, "", { label: "Undo", run: () => removeEntry("entries", entry.id) });
}

/* ---------------------------------------------------------------
   Step two: the fields for that type
   --------------------------------------------------------------- */
export function openForm(type, { entry = null, topicId = null, moduleId = null, date = null } = {}) {
  const definition = activityType(type);
  if (!definition) return;

  const existing = entry;
  const fields = definition.fields || [];
  const topic = topicId ? byId("topics", topicId) : currentTopic();

  const value = existing ? existing.value : null;
  const duration = existing ? existing.duration : (definition.defaultDuration || null);
  const clock = definition.seconds ? splitMinutes(duration) : { minutes: null, seconds: null };

  sheet({
    title: existing ? `Edit ${definition.label.toLowerCase()}` : definition.action || definition.label,
    subtitle: existing ? formatDate(existing.date, "long") : "",
    body: `
      ${fields.includes("value") ? `
        <label class="field">
          <span class="field__label">${esc(definition.valueLabel || "Value")}${unitWord(definition.unit)}</span>
          <input class="input input--big num" type="text" inputmode="decimal" id="value"
                 autocomplete="off" value="${value === null ? "" : value}"
                 placeholder="${esc(definition.placeholder || "")}">
        </label>` : ""}

      ${fields.includes("duration") ? (definition.seconds
        ? `<div class="field field--split">
             <label>
               <span class="field__label">Minutes</span>
               <input class="input num" type="text" inputmode="numeric" id="duration"
                      autocomplete="off" placeholder="0"
                      value="${clock.minutes === null ? "" : clock.minutes}">
             </label>
             <label>
               <span class="field__label">Seconds</span>
               <input class="input num" type="text" inputmode="numeric" id="seconds"
                      autocomplete="off" placeholder="00"
                      value="${clock.seconds === null ? "" : clock.seconds}">
             </label>
           </div>`
        : `<label class="field">
             <span class="field__label">${esc(durationName(definition))}</span>
             <input class="input num" type="text" inputmode="decimal" id="duration"
                    autocomplete="off" value="${duration === null ? "" : duration}">
           </label>`) : ""}

      ${fields.includes("tags") && definition.tags ? `
        <div class="field">
          <span class="field__label">This session was</span>
          <div class="choices" id="tags">
            ${definition.tags.map(tag => `
              <button type="button" class="choice ${existing && (existing.tags || []).includes(tag.id) ? "is-on" : ""}"
                      data-tag="${esc(tag.id)}">${esc(tag.label)}</button>`).join("")}
          </div>
        </div>` : ""}

      ${fields.includes("topic") ? topicField(existing, topic, moduleId) : ""}

      ${fields.includes("note") ? `
        <label class="field">
          <span class="field__label">${definition.noteRequired ? "Name" : "Note (optional)"}</span>
          <input class="input" id="note" value="${esc(existing ? existing.note : "")}"
                 placeholder="${esc(definition.notePlaceholder || "")}" maxlength="280">
        </label>` : ""}

      ${fields.includes("reflection") ? `
        <div class="field">
          <span class="field__label">Reflection (optional)</span>
          ${definition.reflection.map(prompt => `
            <p class="field__help" style="margin:12px 0 6px">${esc(prompt.prompt)}</p>
            <textarea class="input input--short" data-reflect="${esc(prompt.id)}"
                      rows="2">${esc(existing && existing.reflection ? existing.reflection[prompt.id] || "" : "")}</textarea>
          `).join("")}
        </div>` : ""}

      <label class="field">
        <span class="field__label">Date</span>
        <input class="input" type="date" id="date"
               value="${esc(existing ? existing.date : (date || todayISO()))}" max="${todayISO()}">
      </label>
    `,
    footer: `
      ${existing ? `<button class="btn btn--plain" data-delete>Delete</button>` : ""}
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn--main" data-save>${existing ? "Save" : "Log it"}</button>`,
    onMount: (dialog, close) => {
      $$("[data-tag]", dialog).forEach(chip =>
        chip.addEventListener("click", () => chip.classList.toggle("is-on")));

      const topicSelect = $("#topic", dialog);
      if (topicSelect) {
        topicSelect.addEventListener("change", () => {
          const moduleSelect = $("#module", dialog);
          if (moduleSelect) moduleSelect.innerHTML = moduleOptions(topicSelect.value, null);
        });
      }

      $("[data-save]", dialog).addEventListener("click", async () => {
        const read = id => { const el = $(`#${id}`, dialog); return el ? el.value : null; };
        const number = id => parseNumber(read(id));

        /* A timed type keeps its total in decimal minutes, so every sum
           and every weekly total keeps working unchanged. */
        const totalDuration = definition.seconds
          ? minutesFrom(number("duration"), number("seconds"))
          : number("duration");

        const reflection = {};
        $$("[data-reflect]", dialog).forEach(box => { reflection[box.dataset.reflect] = box.value.trim(); });

        const chosenTopic = read("topic") || null;
        const chosenModule = read("module") || null;

        const record = {
          id: existing ? existing.id : null,
          type,
          date: read("date") || todayISO(),
          value: number("value"),
          duration: totalDuration,
          note: read("note") || "",
          tags: $$("[data-tag].is-on", dialog).map(chip => chip.dataset.tag),
          topicId: chosenTopic,
          moduleId: chosenModule,
          reflection: Object.keys(reflection).length ? reflection : null,
        };

        if (definition.noteRequired && !record.note) {
          toast("Fill in a name first", "bad");
          return;
        }
        if (record.value === null && record.duration === null &&
            !record.note && fields.length && !fields.includes("tags")) {
          toast("Fill something in first", "bad");
          return;
        }

        await logEntry(record);
        close(true);
        toast(existing ? "Log changed" : logLine(type, record));
      });

      const deleteButton = $("[data-delete]", dialog);
      if (deleteButton) {
        deleteButton.addEventListener("click", async () => {
          const sure = await confirmSheet({
            title: "Delete this log?",
            message: "It disappears from your totals as well.",
          });
          if (!sure) return;
          await removeEntry("entries", existing.id);
          close(true);
          toast("Log deleted");
        });
      }
    },
  });
}

function topicField(existing, topic, moduleId) {
  const currentTopicId = existing ? existing.topicId : (topic ? topic.id : "");
  return `
    <div class="field field--split">
      <label>
        <span class="field__label">Topic</span>
        <select class="input" id="topic">
          <option value="">None</option>
          ${state.topics.map(t => `
            <option value="${t.id}" ${t.id === currentTopicId ? "selected" : ""}>${esc(t.title)}</option>`).join("")}
        </select>
      </label>
      <label>
        <span class="field__label">Part</span>
        <select class="input" id="module">
          ${moduleOptions(currentTopicId, existing ? existing.moduleId : moduleId)}
        </select>
      </label>
    </div>`;
}

function moduleOptions(topicId, selected) {
  const modules = topicId ? modulesOf(topicId) : [];
  return `<option value="">None</option>` + modules.map(module => `
    <option value="${module.id}" ${module.id === selected ? "selected" : ""}>${esc(module.title)}</option>`).join("");
}

const durationName = definition => {
  const unit = definition.duration === "hours" ? "hours" : "minutes";
  const label = definition.durationLabel || "Duration";
  return label.toLowerCase() === unit ? label : `${label} in ${unit}`;
};

function unitWord(unit) {
  const word = { kg: "in kg", km: "in km", eur: "in euros", hours: "in hours", minutes: "in minutes" }[unit];
  return word ? ` ${word}` : "";
}

/* A confirmation that repeats the number back, so a mistyped weight is
   obvious before it lands in a chart. */
function logLine(type, record) {
  const definition = activityType(type);
  if (record.value !== null && definition.unit) return `${definition.label}: ${formatValue(record.value, definition.unit)} logged`;
  return `${definition.label} logged`;
}

/* ---------------------------------------------------------------
   How a log reads in a list
   --------------------------------------------------------------- */
export function entryLine(entry) {
  const definition = activityType(entry.type);
  const bits = [];

  if (entry.value !== null && entry.value !== undefined && definition && definition.unit) {
    bits.push(formatValue(entry.value, definition.unit));
  }
  if (entry.duration) {
    bits.push(definition && definition.seconds
      ? formatClock(durationMinutes(entry))
      : formatDuration(durationMinutes(entry)));
  }
  if (definition && definition.pace && entry.value && entry.duration) {
    bits.push(formatPace(durationMinutes(entry) / entry.value));
  }
  if (entry.tags && entry.tags.length && definition && definition.tags) {
    bits.push(entry.tags
      .map(tag => (definition.tags.find(t => t.id === tag) || {}).label)
      .filter(Boolean)
      .join(" + "));
  }
  return bits.join(", ");
}

export function entryList(entries, { empty = "Nothing logged yet.", swipe = false } = {}) {
  if (!entries.length) return emptyBlock(empty);

  return `<div class="rows">${entries.map(entry => {
    const definition = activityType(entry.type);
    const detail = [entryLine(entry), entry.note].filter(Boolean).join(", ");
    const row = `
      <button class="row" data-entry="${entry.id}">
        <span class="row__main">
          <span class="row__title">${esc(definition ? definition.label : entry.type)}</span>
          ${detail ? `<span class="row__sub">${esc(detail)}</span>` : ""}
        </span>
        <span class="row__side num">${esc(relativeDay(entry.date))}</span>
      </button>`;

    /* The swipe is a shortcut; the row itself still opens the editor,
       which has the same delete in it. */
    return swipe
      ? swipeRow(row, `<button class="swipe__action" data-delete-entry="${entry.id}" tabindex="-1">Delete</button>`)
      : row;
  }).join("")}</div>`;
}

/* Wire an activity list so tapping a row edits that log, and a swiped
   row can delete it outright. */
export function hookEntryList(root) {
  root.addEventListener("click", async event => {
    const remove = event.target.closest("[data-delete-entry]");
    if (remove) {
      const entry = byId("entries", remove.dataset.deleteEntry);
      if (!entry) return;
      const sure = await confirmSheet({
        title: "Delete this log?",
        message: "It disappears from your totals as well.",
      });
      if (sure) { await removeEntry("entries", entry.id); toast("Log deleted"); }
      return;
    }

    const button = event.target.closest("[data-entry]");
    if (!button) return;
    const entry = byId("entries", button.dataset.entry);
    if (entry) openForm(entry.type, { entry });
  });
}
