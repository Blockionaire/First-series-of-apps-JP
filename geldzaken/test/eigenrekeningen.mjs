/* =====================================================================
   GELDZAKEN — geld tussen je eigen rekeningen, van bank tot potje
   =====================================================================
   Het hele pad in de browser:

   1. Ophalen bij je bank: een overboeking van betaal naar spaar komt
      één keer binnen als sparen — niet als uitgave én inkomst — en de
      andere kant wordt niet nog eens toegevoegd.
   2. De volgende ronde komt die andere kant niet alsnog binnen.
   3. Oude boekingen die het al fout hadden worden op het
      rekeningenscherm gevonden en rechtgezet; wat je uitvinkt komt
      niet terug.
   4. Een bankrekening die nergens aan hangt meldt zich, en is vanaf
      daar te koppelen — ook aan een nieuwe rekening van de goede soort.
   5. Het saldo van de bank staat naast dat van de app.
   6. Op het potjesscherm: tellen je spaarpotjes op tot wat er op je
      spaarrekening staat?

   Draaien:  node test/eigenrekeningen.mjs   (met een server op poort 8123)
   ===================================================================== */

import pw from "playwright";
const { chromium } = pw;
let goed = 0, mis = 0;
const check = (n, ok, e = "") => ok ? (goed++, console.log(`  ok   ${n}`)) : (mis++, console.log(`  MIS  ${n} — ${e}`));

const IBAN_A = "NL12RABO0111111111", IBAN_B = "NL34RABO0222222222", IBAN_C = "NL56RABO0333333333";
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });

let ronde = 1;
async function start(route = "#/importeren") {
  const p = await (await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true })).newPage();
  p.on("pageerror", f => console.log("PAGINAFOUT:", String(f)));
  await p.route("**/dienst.test/**", r => {
    const u = r.request().url();
    const vraag = JSON.parse(r.request().postData() || "{}");
    let lijf;
    if (u.endsWith("/saldo")) {
      lijf = { saldo: vraag.rekening === "eb-a" ? 1770 : 700, soort: "CLBD", datum: "2026-12-10" };
    } else if (u.endsWith("/transacties")) {
      lijf = { transacties: vraag.rekening === "eb-a"
        ? [{ ref: "a1", datum: "2026-12-01", bedrag: 200, soort: "uitgave", omschrijving: "Naar spaar", tegenpartij: "Ik", iban: IBAN_B },
           { ref: "a2", datum: "2026-12-02", bedrag: 30, soort: "uitgave", omschrijving: "Albert Heijn", tegenpartij: "Albert Heijn", iban: "NL00ABNA0000000001" }]
        : ronde === 1
          ? [{ ref: "b1", datum: "2026-12-02", bedrag: 200, soort: "inkomst", omschrijving: "Van betaal", tegenpartij: "Ik", iban: IBAN_A }]
          /* Volgende ronde: de bank geeft de bijschrijving opnieuw, nu
             zonder IBAN van de tegenpartij — die herkennen we dan alleen
             nog aan haar kenmerk. */
          : [{ ref: "b1", datum: "2026-12-02", bedrag: 200, soort: "inkomst", omschrijving: "Van betaal", tegenpartij: "Ik", iban: "" }] };
    } else lijf = { klaar: true, dienst: "v33" };
    r.fulfill({ status: 200, contentType: "application/json",
                headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(lijf) });
  });
  await p.goto("http://127.0.0.1:8123/index.html" + route, { waitUntil: "networkidle" });
  await p.waitForTimeout(700);
  return p;
}

async function zetKlaar(p, { koppel = true, extra = false } = {}) {
  return p.evaluate(async ({ IBAN_A, IBAN_B, IBAN_C, koppel, extra }) => {
    const S = await import("./js/store.js"); const B = await import("./js/bank.js");
    const betaal = S.legeRekening({ naam: "Betaal", iban: IBAN_A, soort: "betaal", standaard: true, beginsaldo: 2000 });
    const spaar = S.legeRekening({ naam: "Spaar", iban: koppel ? IBAN_B : "", soort: "spaar", beginsaldo: 500 });
    await S.bewaarRekening(betaal); await S.bewaarRekening(spaar);
    Object.assign(B.bank, { adres: "https://dienst.test", woord: "geheim", sessie: "s1", bankNaam: "Rabobank",
      rekeningen: [
        { id: "eb-a", iban: IBAN_A, naam: "Betaalrekening", soort: "betaal", appRekening: betaal.id },
        { id: "eb-b", iban: IBAN_B, naam: "Spaarrekening", soort: "spaar", appRekening: koppel ? spaar.id : "" },
        ...(extra ? [{ id: "eb-c", iban: IBAN_C, naam: "Vakantiespaar", soort: "spaar", appRekening: "" }] : []),
      ] });
    S.meld();
    return { betaal: betaal.id, spaar: spaar.id };
  }, { IBAN_A, IBAN_B, IBAN_C, koppel, extra });
}

const boekingen = p => p.evaluate(async () => (await import("./js/store.js")).state.transacties
  .map(t => ({ id: t.id, soort: t.soort, rekening: t.rekening, naarRekening: t.naarRekening, bedrag: t.bedrag,
               bankRef: t.bankRef, spiegelRef: t.spiegelRef, geenVerhuizing: t.geenVerhuizing })));

/* ------------------------------------------------------------------ */
console.log("\n— 1. ophalen: een overboeking naar spaar wordt sparen, één keer —");
let p = await start();
let ids = await zetKlaar(p);
await p.locator("[data-bank-haal]").click();
await p.waitForTimeout(1500);
const tekst = await p.locator("#scherm").textContent();
check("het nakijkscherm noemt de verhuizing", /verhuizing/i.test(tekst), tekst.slice(0, 300));
check("de andere kant staat er, maar uitgevinkt", (await p.locator("input[data-kies]:not(:checked)").count()) === 1);
check("en de knop telt er twee", /2 toevoegen/.test(tekst));

/* Ook als je "Alles aan" drukt, gaat de spiegel er niet bij. */
await p.locator("[data-alles]").click();
await p.waitForTimeout(400);
check("Alles aan laat de andere kant uit", /2 toevoegen/.test(await p.locator("#scherm").textContent()));

/* En vink je hem toch zelf aan, dan nog wordt het één boeking. */
await p.locator("input[data-kies]:not(:checked)").check();
await p.waitForTimeout(400);
await p.locator("[data-toevoegen]").click();
await p.waitForTimeout(1000);
let lijst = await boekingen(p);
const sparen = lijst.filter(t => t.soort === "sparen");
check("precies één sparen-boeking", sparen.length === 1, JSON.stringify(lijst));
check("van betaal naar spaar", sparen[0]?.rekening === ids.betaal && sparen[0]?.naarRekening === ids.spaar);
check("met het kenmerk van de andere kant", sparen[0]?.spiegelRef === "b1", JSON.stringify(sparen[0]));
check("geen inkomst van 200", !lijst.some(t => t.soort === "inkomst" && t.bedrag === 200));
check("de boodschappen gewoon als uitgave", lijst.some(t => t.soort === "uitgave" && t.bedrag === 30));

const saldi = await p.evaluate(async ({ ids }) => {
  const S = await import("./js/store.js"); const R = await import("./js/bereken.js");
  return [R.rekeningSaldo(S.state, ids.betaal), R.rekeningSaldo(S.state, ids.spaar)];
}, { ids });
check("saldo betaal 2000 − 200 − 30", saldi[0] === 1770, String(saldi));
check("saldo spaar 500 + 200", saldi[1] === 700, String(saldi));

console.log("\n— 2. de volgende ronde: de andere kant komt niet alsnog binnen —");
ronde = 2;
await p.goto("http://127.0.0.1:8123/index.html#/importeren", { waitUntil: "networkidle" });
await p.waitForTimeout(600);
await p.locator("[data-bank-haal]").click();
await p.waitForTimeout(1500);
const tweede = await p.locator("#scherm").textContent();
check("niets nieuws", /niets nieuws|al in|0 toevoegen|staan er al/i.test(tweede), tweede.slice(0, 300));
ronde = 1;

/* ------------------------------------------------------------------ */
console.log("\n— 3. oude boekingen rechtzetten —");
p = await start("#/rekeningen");
ids = await zetKlaar(p);
await p.evaluate(async ({ ids }) => {
  const S = await import("./js/store.js");
  const t = v => S.bewaarTransactie(S.legeTransactie(v));
  await t({ id: "o1", soort: "uitgave", rekening: ids.betaal, bedrag: 150, datum: "2026-11-19", omschrijving: "Naar spaar", bankRef: "r1", categorie: "cat-overig" });
  await t({ id: "o2", soort: "inkomst", rekening: ids.spaar, bedrag: 150, datum: "2026-11-19", omschrijving: "Van betaal", bankRef: "r2" });
  await t({ id: "o3", soort: "uitgave", rekening: ids.betaal, bedrag: 80, datum: "2026-11-20", omschrijving: "Iets", bankRef: "r3" });
  await t({ id: "o4", soort: "inkomst", rekening: ids.spaar, bedrag: 80, datum: "2026-11-20", omschrijving: "Rente", bankRef: "r4" });
  S.meld();
}, { ids });
await p.waitForTimeout(600);
check("het signaal staat er", (await p.locator("[data-verhuizingen]").count()) === 1);
check("en noemt er twee", /2 overboekingen/.test(await p.locator("[data-verhuizingen]").textContent()));

await p.locator("[data-verhuizingen]").click();
await p.waitForTimeout(500);
check("de lijst toont beide paren", (await p.locator(".dialoog [data-kies]").count()) === 2);
/* Het tweede paar was toevallig: uitvinken. */
await p.locator('.dialoog [data-kies="1"]').click();
await p.getByText("Rechtzetten", { exact: true }).click();
await p.waitForTimeout(1000);

lijst = await boekingen(p);
const recht = lijst.find(t => t.id === "o1");
check("o1 is nu sparen van betaal naar spaar",
  recht?.soort === "sparen" && recht.rekening === ids.betaal && recht.naarRekening === ids.spaar, JSON.stringify(recht));
check("o2 is weg", !lijst.some(t => t.id === "o2"));
check("maar haar kenmerk is bewaard", recht?.spiegelRef === "r2");
check("het uitgevinkte paar staat er nog", lijst.some(t => t.id === "o3") && lijst.some(t => t.id === "o4"));
check("en is gemarkeerd als geen verhuizing", lijst.find(t => t.id === "o3")?.geenVerhuizing === true);
check("het signaal is weg", (await p.locator("[data-verhuizingen]").count()) === 0);

const maand = await p.evaluate(async () => {
  const S = await import("./js/store.js"); const R = await import("./js/bereken.js");
  const m = R.maandOverzicht(S.state, "2026-11");
  return { in: m.inkomsten, uit: m.uitgaven ?? m.uitgavenTotaal };
});
check("november: alleen de rente als inkomst", maand.in === 80, JSON.stringify(maand));

/* ------------------------------------------------------------------ */
console.log("\n— 4. een bankrekening die nergens aan hangt —");
p = await start("#/rekeningen");
ids = await zetKlaar(p, { koppel: false, extra: true });
await p.waitForTimeout(500);
check("twee signalen om te koppelen", (await p.locator("[data-bank-koppel]").count()) === 2);

await p.locator('[data-bank-koppel="eb-b"]').click();
await p.waitForTimeout(400);
await p.locator(`.dialoog [data-kies="${ids.spaar}"]`).click();
await p.waitForTimeout(800);
let gevolgd = await p.evaluate(async () => (await import("./js/bank.js")).bank.rekeningen);
check("eb-b komt nu op Spaar", gevolgd.find(b => b.id === "eb-b").appRekening === ids.spaar);
check("en Spaar heeft de IBAN van de bank gekregen", await p.evaluate(async ({ ids }) =>
  (await import("./js/store.js")).state.rekeningen.find(r => r.id === ids.spaar).iban, { ids }) === IBAN_B);

await p.locator('[data-bank-koppel="eb-c"]').click();
await p.waitForTimeout(400);
await p.locator('.dialoog [data-kies="nieuw"]').click();
await p.waitForTimeout(800);
const nieuwe = await p.evaluate(async () => {
  const S = await import("./js/store.js"); const B = await import("./js/bank.js");
  const id = B.bank.rekeningen.find(b => b.id === "eb-c").appRekening;
  return S.state.rekeningen.find(r => r.id === id);
});
check("een nieuwe rekening, als spaarrekening", nieuwe?.soort === "spaar" && nieuwe?.naam === "Vakantiespaar", JSON.stringify(nieuwe));
check("geen koppelsignalen meer", (await p.locator("[data-bank-koppel]").count()) === 0);
check("🔗 staat bij de rekeningen", (await p.locator(".rekbank").count()) === 3);

console.log("\n— koppelen vanuit het bewerkscherm —");
await p.locator(`[data-bewerk="${ids.betaal}"]`).click();
await p.waitForTimeout(400);
check("het bewerkscherm toont de bankrekeningen", (await p.locator(".dialoog [data-bankkies]").count()) === 3);
check("eb-a staat aangevinkt", (await p.locator('.dialoog [data-bankkies="eb-a"]').getAttribute("aria-pressed")) === "true");
/* eb-a eraf, eb-c erbij. */
await p.locator('.dialoog [data-bankkies="eb-a"]').click();
await p.locator('.dialoog [data-bankkies="eb-c"]').click();
await p.getByText("Opslaan", { exact: true }).click();
await p.waitForTimeout(800);
gevolgd = await p.evaluate(async () => (await import("./js/bank.js")).bank.rekeningen);
check("eb-a hangt nergens meer aan", gevolgd.find(b => b.id === "eb-a").appRekening === "");
check("eb-c komt nu op Betaal", gevolgd.find(b => b.id === "eb-c").appRekening === ids.betaal);
check("en eb-a meldt zich weer", (await p.locator('[data-bank-koppel="eb-a"]').count()) === 1);

/* ------------------------------------------------------------------ */
console.log("\n— 5. het saldo van de bank ernaast —");
p = await start("#/rekeningen");
ids = await zetKlaar(p);
await p.waitForTimeout(400);
await p.locator("[data-standen]").click();
await p.waitForTimeout(1000);
const rijen = await p.locator(".rekbank").allTextContents();
check("betaal: bank 1.770 en een verschil van −230", rijen.some(t => /1\.770/.test(t) && /230/.test(t) && /verschil/.test(t)), rijen.join(" | "));
check("spaar: bank 700 en +200 verschil", rijen.some(t => /700/.test(t) && /200/.test(t)), rijen.join(" | "));

await p.locator(`[data-bijwerken="${ids.betaal}"]`).click();
await p.waitForTimeout(400);
check("gelijkzetten stelt het banksaldo voor", (await p.locator("#wsaldo").inputValue()) === "1770");
await p.keyboard.press("Escape");
await p.waitForTimeout(300);

/* Na de boekingen van ronde 1 klopt het. */
await p.goto("http://127.0.0.1:8123/index.html#/importeren", { waitUntil: "networkidle" });
await p.waitForTimeout(500);
await p.locator("[data-bank-haal]").click();
await p.waitForTimeout(1500);
await p.locator("[data-toevoegen]").click();
await p.waitForTimeout(800);
await p.goto("http://127.0.0.1:8123/index.html#/rekeningen", { waitUntil: "networkidle" });
await p.waitForTimeout(700);
const na = await p.locator(".rekbank").allTextContents();
check("na het ophalen klopt het allebei", na.length === 2 && na.every(t => /klopt/.test(t)), na.join(" | "));

/* ------------------------------------------------------------------ */
console.log("\n— 6. spaarpotjes naast je spaarrekening —");
p = await start("#/potjes");
ids = await zetKlaar(p);
await p.evaluate(async () => {
  const S = await import("./js/store.js");
  await S.bewaarPotje(S.legPotje({ naam: "Buffer", soort: "sparen", maandelijks: 0, startBedrag: 300 }));
  await S.bewaarPotje(S.legPotje({ naam: "Boodschappen", soort: "vrij", maandelijks: 400 }));
  S.meld();
});
await p.waitForTimeout(600);
let kaart = await p.locator(".spaarcheck").textContent().catch(() => "");
check("de vergelijking staat er", /In je spaarpotjes/.test(kaart), kaart);
check("200 nog in geen potje", /Nog in geen potje/.test(kaart) && /200/.test(kaart), kaart);

await p.evaluate(async () => {
  const S = await import("./js/store.js");
  const pot = S.state.potjes.find(x => x.naam === "Buffer");
  await S.bewaarPotje({ ...pot, startBedrag: 650 });
});
await p.waitForTimeout(600);
kaart = await p.locator(".spaarcheck").textContent();
check("150 te veel beloofd", /Nog niet overgemaakt/.test(kaart) && /150/.test(kaart), kaart);

await p.evaluate(async () => {
  const S = await import("./js/store.js");
  const pot = S.state.potjes.find(x => x.naam === "Buffer");
  await S.bewaarPotje({ ...pot, startBedrag: 500 });
});
await p.waitForTimeout(600);
check("en klopt bij 500", /Klopt/.test(await p.locator(".spaarcheck").textContent()));

await browser.close();
console.log(`\n${goed} goed, ${mis} mis`);
process.exit(mis ? 1 : 0);
