/* =====================================================================
   GELDZAKEN — knoppen blijven werken, welk thema je ook kiest
   =====================================================================
   Het gekozen thema staat als data-thema op <html>, en de themaknoppen
   heten ook data-thema. Wie Licht of Donker koos raakte daardoor bij
   elke tik in de instellingen "de themaknop": + Toevoegen, Back-up,
   CSV, Terugzetten en Alles wissen deden niets meer, zonder melding.

   Draaien:  node test/thema.mjs   (met een server op poort 8123)
   ===================================================================== */
import pw from "playwright";
let goed = 0, mis = 0;
const check = (n, ok, e = "") => ok ? (goed++, console.log(`  ok   ${n}`)) : (mis++, console.log(`  MIS  ${n} — ${e}`));
const browser = await pw.chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });

await Promise.all(["auto", "licht", "donker"].map(async thema => {
  const c = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, serviceWorkers: "block", acceptDownloads: true });
  const p = await c.newPage();
  p.setDefaultTimeout(4000);
  await p.route("https://**", r => r.abort());
  await p.goto("http://127.0.0.1:8123/index.html#/instellingen");
  await p.waitForSelector("[data-nieuw-persoon]");
  await p.click(`button[data-thema=${thema}]`);
  await p.waitForTimeout(300);
  check(`${thema}: thema staat goed`, await p.evaluate(() => document.documentElement.dataset.thema || "auto") === thema);
  await p.evaluate(async () => { const S = await import("/js/store.js"); await S.bewaarTransactie(S.legeTransactie({ omschrijving: "x", bedrag: 1 })); });

  const dialoog = async (naam, knop) => {
    await p.click(knop).catch(() => {});
    const open = await p.waitForSelector(".dialoog", { timeout: 1500 }).then(() => true, () => false);
    check(`${thema}: ${naam}`, open, "er ging niets open");
    return open;
  };
  if (await dialoog("persoon toevoegen opent", "[data-nieuw-persoon]")) {
    await p.fill("#pnaam", "Sam"); await p.click(".dialoog__voet .knop--primair");
    await p.waitForSelector(".dialoog", { state: "detached" });
  }
  check(`${thema}: persoon staat erbij`, await p.locator("[data-wis-persoon=Sam]").count() === 1);
  await p.click("[data-wis-persoon=Sam]").catch(() => {});
  await p.waitForTimeout(200);
  check(`${thema}: persoon weer weg`, await p.locator("[data-wis-persoon]").count() === 0);

  for (const [naam, knop] of [["back-up", "[data-backup]"], ["csv", "[data-csv]"]]) {
    const wacht = p.waitForEvent("download", { timeout: 2500 }).then(() => true, () => false);
    await p.click(knop).catch(() => {});
    check(`${thema}: ${naam} downloadt`, await wacht);
  }
  const kies = p.waitForEvent("filechooser", { timeout: 2500 }).then(() => true, () => false);
  await p.click("[data-herstel]").catch(() => {});
  check(`${thema}: back-up terugzetten vraagt een bestand`, await kies);
  await dialoog("alles wissen vraagt het eerst", "[data-wis-alles]");
  await c.close();
}));
console.log(`\n${goed} goed, ${mis} mis`);
await browser.close(); process.exit(mis ? 1 : 0);
