/* =====================================================================
   GELDZAKEN — kan tekst van buiten code worden?
   =====================================================================
   Iedereen kan je een cent overmaken met een omschrijving naar keuze.
   Die omschrijving komt via je bank in de app. Wordt zo'n tekst ooit als
   HTML uitgevoerd, dan kan hij het woord van je bankdienst en je sessie
   lezen — en daarmee je rekeningen.

   Deze test vult elke tekst die van buiten kan komen (je bank, een
   back-up, een ander lid van je huishouden) met code die zich meldt als
   hij draait, en loopt alle schermen en dialogen langs. Twee keer: met
   de CSP van de app, en zonder (--zonder-csp) — zodat ook het
   ontsmetten zelf getoetst wordt en niet alleen het vangnet erachter.

   Draaien:  node test/aanval.mjs [--zonder-csp]   (server op poort 8123)
   ===================================================================== */
import pw from "playwright";
const { chromium } = pw;

const P = tag => `x"'><img src=x onerror=__x('${tag}')><svg onload=__x('${tag}')></svg>\`\${__x('${tag}')}`;
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const zonderCSP = process.argv.includes("--zonder-csp");
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, bypassCSP: zonderCSP });
await ctx.addInitScript(() => { window.__geraakt = []; window.__x = t => window.__geraakt.push(t); });
const p = await ctx.newPage();
p.on("pageerror", f => console.log("PAGINAFOUT:", String(f).slice(0, 160)));
p.on("console", m => { if (/Content.Security.Policy|Refused/i.test(m.text())) console.log("CSP:", m.text().slice(0, 200)); });
p.on("dialog", d => { console.log("DIALOOG (alert?):", d.message()); d.dismiss(); });

await p.route("**/dienst.test/**", r => {
  const u = r.request().url();
  let lijf;
  if (u.endsWith("/transacties")) lijf = { transacties: [
    { ref: P("ref"), datum: "2026-12-01", bedrag: 0.01, soort: "inkomst", omschrijving: P("bank-omschrijving"),
      tegenpartij: P("bank-tegenpartij"), iban: P("bank-iban") },
    { ref: "r2", datum: "2026-12-02", bedrag: 12, soort: "uitgave", omschrijving: P("bank-omschrijving2"),
      tegenpartij: P("bank-tegenpartij2"), iban: "NL34RABO0222222222" },
  ] };
  else if (u.endsWith("/saldo")) lijf = { saldo: 10, datum: P("saldo-datum") };
  else if (u.endsWith("/rekeningen")) lijf = { rekeningen: [{ id: "eb-x", iban: P("eb-iban"), naam: P("eb-naam"), soort: P("eb-soort") }], bank: P("bank-naam") };
  else if (u.endsWith("/banken") || u.includes("/banken?")) lijf = { banken: [{ naam: P("banknaam-lijst"), land: "NL", logo: "javascript:__x('logo')" }] };
  else lijf = { klaar: true, dienst: P("dienst-versie") };
  r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(lijf) });
});

await p.goto("http://127.0.0.1:8123/index.html#/start", { waitUntil: "networkidle" });
await p.waitForTimeout(800);

await p.evaluate(async P_SRC => {
  const P = eval(P_SRC);
  const S = await import("./js/store.js"); const B = await import("./js/bank.js");
  await S.zetInstelling({ huisNaam: P("huisnaam"), personen: [P("persoon")], modus: "uitgebreid" });
  const r1 = S.legeRekening({ naam: P("rekening-naam"), iban: P("rekening-iban"), soort: "betaal", standaard: true });
  const r2 = S.legeRekening({ naam: P("rekening2"), iban: "NL34RABO0222222222", soort: "spaar" });
  await S.bewaarRekening(r1); await S.bewaarRekening(r2);
  const cat = S.legeCategorie({ naam: P("categorie"), icoon: P("cat-icoon"), soort: "uitgave", kleur: "red\" onmouseover=\"__x('cat-kleur')\" x=\"<img src=x onerror=__x('cat-kleur2')>" });
  await S.bewaarCategorie(cat);
  const pot = S.legPotje({ kleur: "x\"><img src=x onerror=__x('pot-kleur')>", naam: P("potje"), icoon: P("pot-icoon"), soort: "vrij", maandelijks: 100, notitie: P("pot-notitie"),
    subpotjes: [S.legSubpotje({ naam: P("subpotje"), bedrag: 50 })] });
  await S.bewaarPotje(pot);
  const spaarpot = S.legPotje({ naam: P("spaarpot"), soort: "sparen", maandelijks: 10, startBedrag: 5 });
  await S.bewaarPotje(spaarpot);
  const doel = S.legDoel({ kleur: "x\"><img src=x onerror=__x('doel-kleur')>", naam: P("doel"), icoon: P("doel-icoon"), doelBedrag: 1000 });
  await S.bewaarDoel(doel);
  await S.bewaarPost(S.legePost({ naam: P("vaste-post"), bedrag: 50, soort: "uitgave", dag: 3 }));
  await S.bewaarPost(S.legePost({ naam: P("inkomen-post"), bedrag: 2000, soort: "inkomst", dag: 25 }));
  const t = v => S.bewaarTransactie(S.legeTransactie(v));
  const nu = new Date().toISOString().slice(0, 10);
  await t({ omschrijving: P("t-omschrijving"), notitie: P("t-notitie"), persoon: P("t-persoon"), bedrag: 20, soort: "uitgave", categorie: cat.id, potje: pot.id, rekening: r1.id, datum: nu, tegenIban: P("t-tegeniban") });
  await t({ omschrijving: P("t-inkomst"), bedrag: 2000, soort: "inkomst", rekening: r1.id, datum: nu });
  await t({ omschrijving: P("t-sparen"), bedrag: 30, soort: "sparen", rekening: r1.id, naarRekening: r2.id, doel: doel.id, datum: nu });
  await t({ omschrijving: P("t-oud-af"), bedrag: 77, soort: "uitgave", rekening: r1.id, datum: nu });
  await t({ omschrijving: P("t-oud-bij"), bedrag: 77, soort: "inkomst", rekening: r2.id, datum: nu });
  await S.bewaarRegel({ id: "rg1", patroon: P("regel-patroon"), categorie: cat.id, potje: pot.id });
  Object.assign(B.bank, { adres: "https://dienst.test", woord: "geheim", sessie: "s1", bankNaam: P("banknaam"),
    fout: P("bank-fout"), overdracht: "s:" + P("overdracht"),
    proef: { gelukt: false, tekst: P("proef-tekst"), tijd: Date.now() },
    rekeningen: [{ id: "eb-a", iban: P("gevolgd-iban"), naam: P("gevolgd-naam"), appRekening: "",
      saldo: { bedrag: 1, datum: P("gevolgd-datum"), opgehaald: Date.now() } }] });
  S.meld();
  window.__ids = { pot: pot.id, doel: doel.id, spaarpot: spaarpot.id };
}, P.toString());
await p.waitForTimeout(600);

const ids = await p.evaluate(() => window.__ids);
const routes = ["#/start", "#/overzicht", "#/verdelen", "#/inkomen", "#/maand", "#/boeken", "#/vast",
  "#/potjes", `#/potjes/${ids.pot}`, `#/potjes/${ids.spaarpot}`, "#/doelen", `#/doelen/${ids.doel}`,
  "#/rekeningen", "#/cijfers", "#/instellingen", "#/instellingen/categorieen", "#/huishouden", "#/regels", "#/vragen"];

for (const r of routes) {
  await p.evaluate(r => { location.hash = r; }, r);
  await p.waitForTimeout(450);
}

/* Dialogen en detailschermen */
const tik = async (sel, label) => {
  try {
    const el = p.locator(sel).first();
    if (!(await el.count())) return console.log("  (niet gevonden:", label, ")");
    await el.click({ timeout: 2000 });
    await p.waitForTimeout(450);
    await p.keyboard.press("Escape");
    await p.waitForTimeout(250);
  } catch (e) { console.log("  (klik mislukt:", label, String(e.message).slice(0, 80), ")"); }
};

await p.evaluate(() => { location.hash = "#/maand"; }); await p.waitForTimeout(500);
await tik("[data-transactie]", "boeking openen");
await p.evaluate(() => { location.hash = "#/rekeningen"; }); await p.waitForTimeout(500);
await tik("[data-bewerk]", "rekening bewerken");
await tik("[data-bank-koppel]", "bank koppelen");
await tik("[data-verhuizingen]", "verhuizingen");
await tik("[data-bijwerken]", "saldo bijwerken");
await tik("[data-standen]", "standen ophalen");
await p.waitForTimeout(500);
await p.evaluate(() => { location.hash = "#/potjes"; }); await p.waitForTimeout(500);
await p.evaluate(() => { location.hash = "#/instellingen"; }); await p.waitForTimeout(500);
await tik("[data-bank-rekening]", "rekeningen kiezen");
for (const sel of ["[data-bank-koppelen]", "[data-koppel-bank]", "[data-bank-kies]"]) await tik(sel, sel);
await p.evaluate(() => { location.hash = "#/regels"; }); await p.waitForTimeout(400);
await tik("[data-regel]", "regel openen");

/* Vragen met bankteksten in het antwoord */
await p.evaluate(() => { location.hash = "#/vragen"; }); await p.waitForTimeout(500);
for (const v of ["Wat was de grootste uitgave deze maand?", "Waar ging het meeste geld heen?", "Hoeveel gaf ik uit aan " ]) {
  const veld = p.locator("textarea, input[type=text]").first();
  if (await veld.count()) { await veld.fill(v); await veld.press("Enter"); await p.waitForTimeout(500); }
}

/* Ophalen bij de bank en het nakijkscherm */
await p.evaluate(() => { location.hash = "#/importeren"; }); await p.waitForTimeout(500);
await tik("[data-bank-haal]", "ophalen");
await p.waitForTimeout(1200);
await p.evaluate(() => { location.hash = "#/importeren"; }); await p.waitForTimeout(500);

/* Een terugkomst met een fout van de bank in het anker */
await p.goto("http://127.0.0.1:8123/index.html#bank=fout:" + encodeURIComponent(P("anker-fout")), { waitUntil: "networkidle" });
await p.waitForTimeout(1200);

const geraakt = [...new Set(await p.evaluate(() => window.__geraakt))];
console.log(`\n${zonderCSP ? "zonder CSP" : "met CSP"} — uitgevoerd: ${geraakt.join(", ") || "niets"}`);
await browser.close();
console.log(geraakt.length ? `0 goed, ${geraakt.length} mis` : "1 goed, 0 mis");
process.exit(geraakt.length ? 1 : 0);
