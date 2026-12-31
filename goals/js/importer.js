/* =====================================================================
   GOALS — files in and out
   =====================================================================
   A backup, or a file with a set of goals in it. Before anything is
   written it says what is inside, and adding is the default: replacing
   takes a second, deliberate step.
   ===================================================================== */

import { COLLECTIONS, snapshot, restore, state } from "./store.js";
import { $, esc, sheet, confirmSheet, toast, todayISO, pluralise } from "./util.js";

export function chooseFile() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json,.json";
  input.addEventListener("change", () => { if (input.files[0]) openFile(input.files[0]); });
  input.click();
}

const WORDS = [["periods", "period"], ["goals", "goal"], ["milestones", "milestone"], ["entries", "log"],
               ["topics", "topic"], ["notes", "note"]];

export async function openFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { data = null; }
  if (!data || !COLLECTIONS.some(name => Array.isArray(data[name]) && data[name].length)) {
    return toast("That is not a Goals file", "bad");
  }

  const live = name => (data[name] || []).filter(record => !record.deleted);
  const inside = WORDS.filter(([name]) => live(name).length)
    .map(([name, word]) => pluralise(live(name).length, word)).join(", ");

  sheet({
    title: "Open this file?",
    body: `<p class="lede">It contains ${esc(inside || "settings only")}.
      ${live("periods").length ? `<br>${esc(live("periods").map(p => p.title).join(", "))}` : ""}</p>`,
    stack: true,
    footer: `
      <button class="btn btn--main" data-add>${state.goals.length ? "Add to my goals" : "Add these goals"}</button>
      ${state.goals.length ? `<button class="btn btn--plain" data-replace>Replace everything I have</button>` : ""}`,
    onMount: (dialog, close) => {
      $("[data-add]", dialog).addEventListener("click", async () => {
        await restore(data);
        close(true);
        toast("Added to your goals");
        location.hash = "#/home";
      });
      $("[data-replace]", dialog)?.addEventListener("click", async () => {
        const sure = await confirmSheet({
          title: "Replace everything?",
          message: "All goals, logs and notes on this device make way for what is in the file. Save a backup first if you are not certain.",
          confirmLabel: "Replace everything",
        });
        if (!sure) return;
        await restore(data, { replace: true });
        close(true);
        toast("Everything replaced");
        location.hash = "#/home";
      });
    },
  });
}

/* On a phone the share sheet is where a file can actually go somewhere;
   everywhere else it is a download. */
export async function saveBackup() {
  const name = `goals-backup-${todayISO()}.json`;
  const text = JSON.stringify({ app: "goals", version: 2, exported: new Date().toISOString(), ...snapshot() }, null, 2);
  const file = new File([text], name, { type: "application/json" });

  if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return toast("Backup shared");
    } catch (error) {
      if (error.name === "AbortError") return toast("Backup not saved", "bad", { label: "Download it", run: () => download(file) });
    }
  }
  download(file);
}

function download(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Backup downloaded");
}
