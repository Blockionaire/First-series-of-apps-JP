/* =====================================================================
   GOALS — what can be logged
   =====================================================================
   A small general-purpose set, plus whatever you define yourself. Your
   own kinds of log are data: they live on your device (and in your
   account), never in this file. This repository is public; what you
   are working on is nobody else's business.

   fields   which inputs the log form shows
   unit     what `value` means (kg, km, eur, count)
   duration minutes or hours, and what the field is called
   tags     optional checkboxes stored on the entry
   quick    nothing to fill in: one tap logs it
   ===================================================================== */

const BUILT_IN = [
  { id: "gym", label: "Gym visit", action: "Log a gym visit",
    fields: ["duration", "note"], duration: "minutes", durationLabel: "Duration",
    notePlaceholder: "What you trained" },
  { id: "run", label: "Run", action: "Log a run",
    fields: ["value", "duration", "note"], unit: "km", step: 0.1,
    valueLabel: "Distance", duration: "minutes", durationLabel: "Time",
    /* Timed to the second: minutes and seconds in the form, decimal
       minutes in storage. */
    seconds: true, pace: true },
  { id: "weight", label: "Weight", action: "Log weight",
    fields: ["value"], unit: "kg", step: 0.1, valueLabel: "Bodyweight" },
  { id: "lift", label: "Strength record", action: "Log a strength record",
    fields: ["value", "note"], unit: "kg", step: 2.5,
    valueLabel: "Weight", notePlaceholder: "Which lift" },
  { id: "hours", label: "Focused hours", action: "Log focused hours",
    fields: ["duration", "tags", "note"], duration: "hours", durationLabel: "Hours",
    tags: [{ id: "building", label: "Building" }, { id: "selling", label: "Selling" }] },
  { id: "revenue", label: "Revenue", action: "Log revenue",
    fields: ["value", "note"], unit: "eur", valueLabel: "Amount", notePlaceholder: "What for" },
  { id: "customer", label: "New customer", action: "Add a customer",
    fields: ["note"], notePlaceholder: "Who", noteRequired: true },
  { id: "prospect", label: "New leads", action: "Add leads",
    fields: ["value", "note"], unit: "count", valueLabel: "How many" },
  { id: "book", label: "Book finished", action: "Add a finished book",
    fields: ["note"], notePlaceholder: "Title and author", noteRequired: true },
  { id: "learning", label: "Study lesson", action: "Log a study lesson",
    fields: ["duration", "topic", "note"], duration: "minutes", durationLabel: "Minutes",
    defaultDuration: 30, notePlaceholder: "What you covered" },
  { id: "session", label: "Session", action: "Log a session",
    fields: ["duration", "note"], duration: "minutes", durationLabel: "Minutes" },
  { id: "amount", label: "Amount", action: "Log an amount",
    fields: ["value", "note"], unit: "count", valueLabel: "Value" },
];

let own = [];

/* Your own kinds of log, handed over by the store. One with the same id
   as a built-in replaces it, so a label can be changed too. */
export function defineTypes(records) {
  own = records.map(record => ({ ...record, id: record.typeId, recordId: record.id, own: true }));
}

export function allTypes() {
  const ids = new Set(own.map(type => type.id));
  return own.concat(BUILT_IN.filter(type => !ids.has(type.id)));
}

/* A log can outlive the definition of its kind — an older backup, a
   device that has not synced yet. It still deserves a readable name and
   a form that shows everything it holds. */
export function activityType(id) {
  if (!id) return null;
  return own.find(type => type.id === id) || BUILT_IN.find(type => type.id === id) || {
    id, label: humanise(id), action: `Log ${humanise(id).toLowerCase()}`,
    fields: ["value", "duration", "note"], duration: "minutes", unknown: true,
  };
}

const humanise = id => {
  const words = String(id).replace(/[-_]+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "Log";
};

/* What a kind of log you make up yourself can hold. */
export const SHAPES = [
  { id: "tick", label: "Just that it happened", fields: [], quick: true },
  { id: "number", label: "A number", fields: ["value", "note"], unit: "count", valueLabel: "Value" },
  { id: "money", label: "An amount in euros", fields: ["value", "note"], unit: "eur", valueLabel: "Amount" },
  { id: "time", label: "Minutes", fields: ["duration", "note"], duration: "minutes", durationLabel: "Minutes" },
  { id: "note", label: "A short note", fields: ["note"], noteRequired: true },
];

/* Units a number can carry. Kept here so the form and the formatter
   never drift apart. */
export const UNITS = [
  { id: "count", label: "a plain number" },
  { id: "sessions", label: "times" },
  { id: "eur", label: "euros" },
  { id: "kg", label: "kilograms" },
  { id: "km", label: "kilometres" },
  { id: "hours", label: "hours" },
  { id: "minutes", label: "minutes" },
  { id: "percent", label: "percent" },
  { id: "pace", label: "pace (min/km)" },
];

/* How a pile of logs becomes one number. */
export const AGGREGATIONS = [
  { id: "latest",     label: "The latest one", help: "for something you check now and then" },
  { id: "cumulative", label: "Added up",       help: "like revenue" },
  { id: "count",      label: "Number of logs", help: "like gym visits" },
  { id: "max",        label: "The highest",    help: "like your longest run" },
  { id: "average",    label: "The average",    help: "" },
  { id: "pace",       label: "Average pace",   help: "time divided by distance" },
];
