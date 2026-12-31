/* =====================================================================
   GOALS — Today
   =====================================================================
   What does this week still ask of me, what comes up next, what am I
   learning. Everything on it can be done from here: the plus logs, the
   circle ticks off.
   ===================================================================== */

import { state, activePeriod, goalsOf, standardsOf, currentTopic, entriesFor } from "../store.js";
import { periodProgress, topicProgress, standardWeek } from "../progress.js";
import { pageHead, empty, rhythmRow, milestoneRow, hookMilestones, upcoming, periodFacts } from "../cards.js";
import { openLog, logNow } from "../log.js";
import { editPeriod } from "../forms.js";
import { chooseFile } from "../importer.js";
import { esc, on, todayISO, formatDate, weekStart, weekEnd, addDays, fromISO, monthOf, monthWord } from "../util.js";
import { icon } from "../icons.js";

export const title = () => "Today";

export function html() {
  const today = todayISO();
  const period = activePeriod();
  const head = formatDate(today, "full");
  if (!period) return welcome();

  const p = periodProgress(period);
  const goals = goalsOf(period.id);

  return `
    ${pageHead({ title: head, facts: p.started ? "" : periodFacts(p) })}
    ${weekBand(today)}
    ${rhythm(goals, p)}
    ${next(period)}
    ${learning()}
    ${review(today)}`;
}

function weekBand(today) {
  const start = weekStart(today);
  return `
    <div class="week flush" role="group" aria-label="This week">
      ${Array.from({ length: 7 }, (_, i) => {
        const date = addDays(start, i);
        const count = entriesFor({ from: date, to: date }).length;
        return `
          <button class="day ${date === today ? "is-today" : ""} ${count ? "has-logs" : ""}" data-day="${date}"
                  ${date > today ? "disabled" : ""} aria-label="${esc(formatDate(date, "full"))}, ${count} logged">
            <span>${"MTWTFSS"[i]}</span><b class="num">${fromISO(date).getDate()}</b>
            <i style="width:${Math.min(28, 6 + count * 4)}px"></i>
          </button>`;
      }).join("")}
    </div>`;
}

function rhythm(goals, p) {
  const standards = goals.flatMap(goal => standardsOf(goal.id));
  if (!standards.length) {
    return `
      <section>
        <div class="section__head"><h2 class="h2">This week</h2></div>
        ${goals.length
          ? empty("No weekly rhythm yet.", "Open a goal and add something you want to keep doing every week.",
              `<a class="btn" href="#/goals">Open the year</a>`)
          : empty("This period has no goals yet.", "Add the first one and it shows up here.",
              `<a class="btn" href="#/goals">Add a goal</a>`)}
      </section>`;
  }

  const met = standards.filter(standard => standardWeek(standard).met).length;
  return `
    <section>
      <div class="section__head">
        <h2 class="h2">This week</h2>
        <span class="section__side num">${p.started ? `${met} of ${standards.length} done` : "Your rhythm from day one"}</span>
      </div>
      <div class="rows">
        ${standards.map(standard => rhythmRow(standard, {
          tools: `<button class="tool tool--add" data-log="${esc(standard.type)}"
                    aria-label="Log ${esc(standard.title)}">${icon("plus", { size: 24 })}</button>`,
        })).join("")}
      </div>
    </section>`;
}

function next(period) {
  const list = upcoming(period);
  if (!list.length) return "";
  return `
    <section>
      <div class="section__head"><h2 class="h2">Next up</h2><a class="text-link" href="#/goals">See the year</a></div>
      <div class="rows">${list.map(m => milestoneRow(m, { withGoal: true })).join("")}</div>
    </section>`;
}

function learning() {
  const topic = currentTopic();
  if (!topic) return "";
  const t = topicProgress(topic);
  return `
    <section>
      <div class="section__head"><h2 class="h2">Learning${topic.month === monthOf(todayISO()) ? ` in ${esc(monthWord(topic.month))}` : " now"}</h2></div>
      <a class="lesson" style="display:block" href="#/topic/${topic.id}">
        <span class="row__title">${esc(topic.title)}</span>
        <span class="row__sub">${t.next ? `Next: ${esc(t.next.title)}` : t.total ? "Every part done" : "No parts yet"}</span>
        ${t.total ? `<span class="meter" style="display:block"><span style="width:${Math.round(t.fraction * 100)}%"></span></span>` : ""}
      </a>
    </section>`;
}

/* From Saturday on, the week is worth looking back at. */
function review(today) {
  const day = (fromISO(today).getDay() + 6) % 7;
  const week = day >= 5 ? weekStart(today) : day === 0 ? addDays(weekStart(today), -7) : null;
  if (!week || state.weekly.some(r => r.weekStart === week) ||
      !entriesFor({ from: week, to: weekEnd(week) }).length) return "";
  return `
    <a class="notice" href="#/review/week/${week}">
      <span><b>Look back on ${day === 0 ? "last" : "this"} week</b>Three questions, two minutes.</span>
      ${icon("arrow")}
    </a>`;
}

function welcome() {
  return `
    ${pageHead({ title: "What are you working towards?",
      lede: "Start with a period: a year, a quarter, a summer. Your goals hang on it, and everything else follows." })}
    <div class="btns">
      <button class="btn btn--main" data-do="new-period">Create a period</button>
      <button class="btn" data-do="import">Open a goals file</button>
    </div>
    <p class="small">Used Goals on another device? <a class="text-link" href="#/settings">Sign in to get your goals back</a></p>`;
}

export function mount(root) {
  hookMilestones(root);
  on(root, "[data-log]", "click", (event, button) => logNow(button.dataset.log));
  on(root, "[data-day]", "click", (event, button) => openLog(null, { date: button.dataset.day }));
  on(root, "[data-do]", "click", (event, button) => {
    if (button.dataset.do === "new-period") editPeriod(null);
    if (button.dataset.do === "import") chooseFile();
  });
}
