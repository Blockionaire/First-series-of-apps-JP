/* =====================================================================
   GELDZAKEN — een huishouden op twee telefoons
   =====================================================================
   De echte app, twee keer open, tegen de echte emulator van Firebase
   met de echte regels. Jan maakt een huishouden, Els komt erbij, en dan
   gaat er van alles mis: geen bereik, tegelijk wijzigen, eruit gezet.

   Draaien vanuit geldzaken/:
     npx firebase-tools emulators:start --project demo-geldzaken --only auth,firestore
     npx http-server -p 8123 -c-1
     node test/huishouden.mjs
   Kan de browser niet bij gstatic.com, zet dan de drie bestanden van de
   Firebase-SDK in een map en geef die mee als FIREBASE_SDK.
   ===================================================================== */
import { readFileSync } from "node:fs";
import pw from "playwright";
const { chromium } = pw;
let goed = 0, mis = 0;
const check = (n, ok, e = "") => ok ? (goed++, console.log(`  ok   ${n}`)) : (mis++, console.log(`  MIS  ${n} — ${typeof e === "string" ? e : JSON.stringify(e)}`));
const PROJECT = "demo-geldzaken", FS = "http://127.0.0.1:8080", AU = "http://127.0.0.1:9099";
const APP = "http://127.0.0.1:8123/index.html";
const FOTO = process.env.FOTO;      // map voor schermafdrukken

await fetch(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
await fetch(`${AU}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE", headers: { Authorization: "Bearer owner" } });

/* Chrome laat een onderschepte pagina niet bij lokale adressen. Daar
   staat hier de emulator; in het echt speelt dat niet. */
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--disable-features=LocalNetworkAccessChecks"] });
const CONFIG = `window.GELDZAKEN_CONFIG={firebase:{apiKey:"nep",projectId:"${PROJECT}",authDomain:"x.test",appId:"1:1:web:1"},
  emulator:{auth:"${AU}",firestore:["127.0.0.1",8080]},koppelingen:{}}`;

async function telefoon(naam, url = APP) {
  const c = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: FOTO ? 2 : 1, isMobile: true, hasTouch: true,
    serviceWorkers: "block", acceptDownloads: true });
  const t = { naam, c, sdk: 0, fouten: [] };
  /* De echte CSP, met alleen de emulator erbij. Zo valt op als Firebase
     iets wil laden wat in het echt zou worden tegengehouden. */
  await c.route(u => u.pathname.endsWith("/index.html"), async r => {
    const a = await r.fetch();
    r.fulfill({ response: a, body: (await a.text()).replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:*") });
  });
  await c.route("**/firebase-config.js", r => r.fulfill({ contentType: "text/javascript", body: CONFIG }));
  await c.route("https://www.gstatic.com/**", r => {
    t.sdk++;
    if (!process.env.FIREBASE_SDK) return r.continue();
    r.fulfill({ contentType: "text/javascript", headers: { "Access-Control-Allow-Origin": "*" },
      body: readFileSync(`${process.env.FIREBASE_SDK}/${r.request().url().split("/").pop()}`) });
  });
  t.nieuwScherm = async u => {
    t.p = await c.newPage();
    t.p.on("pageerror", f => t.fouten.push(String(f)));
    t.p.on("console", m => { if (/Content Security Policy/i.test(m.text())
      /* Zonder bereik wil de SDK een meetplaatje bij Google laden. Goed
         dat dat niet mag; hij werkt er prima zonder. */
      && !m.text().includes("google.com/images/cleardot.gif")) t.fouten.push(m.text()); });
    await t.p.goto(u, { waitUntil: "load" });
    await t.p.waitForFunction(async () => (await import("/js/store.js")).state.geladen);
  };
  await t.nieuwScherm(url);
  t.doe = (f, a) => t.p.evaluate(`(async()=>{const S=await import("/js/store.js");return (${f})(S,${JSON.stringify(a) ?? "undefined"})})()`);
  t.tot = async (f, a, ms = 12000) => {
    const eind = Date.now() + ms;
    for (;;) { let v; try { v = await t.doe(f, a); } catch { /* herladen */ } if (v) return v; if (Date.now() > eind) return false; await new Promise(k => setTimeout(k, 60)); }
  };
  t.status = (s, ms) => t.tot((S, s) => S.Sync.sync.status === s, s, ms);
  t.rust = ms => t.tot(S => S.Sync.sync.status === "actief" && !S.Sync.sync.wachtrij && !S.Sync.sync.bezig && S.Sync.sync.verbonden, null, ms);
  t.boek = (omschrijving, bedrag, extra = {}) => t.doe((S, x) => S.bewaarTransactie(S.legeTransactie(x)).then(() => S.state.transacties.at(-1).id), { omschrijving, bedrag, ...extra });
  t.heeft = (o, ms) => t.tot((S, o) => S.state.transacties.some(x => x.omschrijving === o), o, ms);
  t.ga = async h => { await t.p.evaluate(h => { location.hash = h; }, h); await t.p.waitForTimeout(250); };
  t.tekst = () => t.p.innerText("body");
  t.foto = n => FOTO && t.p.screenshot({ path: `${FOTO}/${n}.png`, fullPage: true });
  t.account = async (nm, email, ww = "een-lang-woord") => {
    await t.p.waitForSelector("#hform");
    await t.p.fill("#hnaam", nm); await t.p.fill("#hemail", email); await t.p.fill("#hwoord", ww);
    await t.p.click("#hform button[type=submit]");
  };
  t.ja = async label => { await t.p.locator(".dialoog button, dialog button", { hasText: label }).last().click(); };
  return t;
}
const bevestigMail = async email => {
  const { oobCodes } = await (await fetch(`${AU}/emulator/v1/projects/${PROJECT}/oobCodes`)).json();
  await fetch(oobCodes.filter(o => o.email === email).at(-1).oobLink);
};
/* Kijken zoals de eigenaar van de database dat kan: om de regels heen. */
const database = async pad => (await (await fetch(`${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${pad}?pageSize=300`,
  { headers: { Authorization: "Bearer owner" } })).json()).documents || [];

/* ------------------------------------------------------------------ */
console.log("zonder huishouden");
const jan = await telefoon("jan");
await jan.p.waitForTimeout(600);
check("Firebase wordt niet geladen", jan.sdk === 0, jan.sdk);
check("geen inlogscherm", !(await jan.tekst()).includes("Wachtwoord"));
await jan.boek("Boodschappen week 1", 45);
await jan.doe(S => S.bewaarPotje(S.legPotje({ naam: "Vakantie", bedrag: 100 })));
await jan.doe(S => S.zetInstelling({ huisNaam: "Bij Jan en Els", thema: "donker", privacy: true }));
await jan.doe(S => S.zetInstelling({ thema: "licht", privacy: false }));
await jan.ga("#/instellingen");
check("rij in de instellingen", (await jan.tekst()).includes("Samen bijhouden"));
check("nog steeds niet geladen", jan.sdk === 0);

console.log("huishouden maken");
await jan.ga("#/huishouden"); await jan.foto("1-begin");
await jan.p.click("[data-wil=maken]");
await jan.p.fill("#hnaam", "Jan"); await jan.p.fill("#hemail", "jan@x.test"); await jan.p.fill("#hwoord", "kort");
await jan.p.click("#hform button[type=submit]");
await jan.p.waitForSelector(".veld__fout");
check("kort wachtwoord geweigerd, invoer blijft staan", await jan.p.inputValue("#hemail") === "jan@x.test" && await jan.p.inputValue("#hwoord") === "kort");
await jan.account("Jan", "jan@x.test");
await jan.p.waitForSelector("[data-maak]", { timeout: 8000 }).catch(async () => console.log("     vast:", jan.fouten, await jan.tekst()));
await jan.p.click("[data-maak]", { timeout: 2000 });
check("huishouden is actief", await jan.status("actief"));
check("alles verstuurd", await jan.rust(), await jan.doe(S => S.Sync.sync));
const uit = await jan.doe(S => S.Sync.uitnodiging());
check("uitnodiging met QR-code", await jan.p.locator("svg[aria-label*=QR]").count() === 1);
await jan.foto("2-uitnodiging");

console.log("wat er in de database staat");
const [{ name: hnaam }] = await database("huishoudens");
const hid = hnaam.split("/").pop();
const vakjes = await database(`huishoudens/${hid}/gegevens`);
const ruw = JSON.stringify([await database("huishoudens"), vakjes, await database(`huishoudens/${hid}/leden`), await database("gebruikers")]);
const plat = ruw + vakjes.map(v => Buffer.from(v.fields.d.bytesValue, "base64").toString("latin1")).join();
check("er staat iets", vakjes.length > 5, vakjes.length);
check("geen boeking, potje, bedrag of naam te lezen", !/Boodschappen|Vakantie|Bij Jan|omschrijving|transacties|categorie/i.test(plat));
check("de code staat er niet in", !plat.includes(uit.code) && !plat.includes(uit.code.replace(/-/g, "")));

console.log("Els opent de uitnodiging");
const els = await telefoon("els", uit.link.replace("/#", "/index.html#").replace("index.html/index.html", "index.html"));
await els.p.waitForSelector("#hcode");
check("code is uit het adres", await els.p.evaluate(() => location.hash) === "#/huishouden");
check("en niet in het spoor", !(await els.p.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).includes(uit.code));
check("code staat klaar", await els.p.inputValue("#hcode") === uit.code);
await els.foto("3-els-opent");
await els.account("Els", "els@x.test");
check("Els wacht", await els.status("wacht"), await els.tekst());
check("Els ziet niets", await els.doe(S => !S.state.transacties.length));
await els.foto("4-wacht");
check("Jan ziet de aanvraag", await jan.tot(S => S.Sync.sync.leden.some(l => l.status === "wacht")));
await jan.ga("#/start");
check("ook op het startscherm", (await jan.tekst()).includes("Els wil meedoen"));
await jan.foto("5-start-signaal");
await jan.ga("#/huishouden");
check("onbevestigd adres valt op", (await jan.tekst()).includes("e-mail niet bevestigd"));
await bevestigMail("els@x.test");
await els.p.click("[data-mail-check]");
check("bevestiging komt bij Jan aan", await jan.tot(S => S.Sync.sync.leden.find(l => l.email === "els@x.test")?.bevestigd));
await jan.p.click("[data-toelaten]");
await jan.p.waitForTimeout(200); await jan.foto("6-toelaten");
await jan.ja("Bevestigen");
check("Els is binnen, zonder iets te doen", await els.status("actief"));
check("Els ziet de boeking", await els.heeft("Boodschappen week 1"));
check("en het potje en de naam", await els.tot(S => S.state.potjes[0]?.naam === "Vakantie" && S.state.instellingen.huisNaam === "Bij Jan en Els"));
check("thema bleef van de telefoon", await els.doe(S => S.state.instellingen.thema !== "licht"), await els.doe(S => S.state.instellingen));
check("categorieën niet dubbel", await els.doe(S => S.state.categorieen.length) === await jan.doe(S => S.state.categorieen.length));
await jan.p.waitForTimeout(300); await jan.foto("7-leden");

console.log("over en weer");
const e1 = await els.boek("Kapper Els", 30);
check("Jan ziet de kapper", await jan.heeft("Kapper Els"));
await jan.doe((S, id) => S.bewaarTransactie({ ...S.state.transacties.find(t => t.id === id), bedrag: 35 }), e1);
check("wijziging komt terug", await els.tot((S, id) => S.state.transacties.find(t => t.id === id)?.bedrag === 35, e1));
await els.doe((S, id) => S.wisTransactie(id), e1);
check("wissen komt over", await jan.tot((S, id) => !S.state.transacties.some(t => t.id === id), e1));
await jan.doe(S => S.zetInstelling({ huisNaam: "Ons huis" }));
check("naam van het huis komt over", await els.tot(S => S.state.instellingen.huisNaam === "Ons huis"));
await els.doe(S => S.zetInstelling({ privacy: true })); await els.p.waitForTimeout(700);
check("bedragen verbergen blijft van Els", await jan.doe(S => !S.state.instellingen.privacy));
await els.doe(S => S.zetInstelling({ privacy: false }));
await jan.doe(S => S.bewaarVeelTransacties(Array.from({ length: 700 }, (_, i) => S.legeTransactie({ omschrijving: "Bulk " + i, bedrag: 1 }))));
check("700 in één keer", await els.tot(S => S.state.transacties.filter(t => t.omschrijving.startsWith("Bulk")).length === 700, null, 40000));
await jan.rust(20000);

console.log("geen bereik");
await els.c.setOffline(true); await jan.c.setOffline(true);
const wie = await jan.doe(S => S.state.transacties.find(t => t.omschrijving === "Boodschappen week 1").id);
const zet = (t, b) => t.doe((S, a) => S.bewaarTransactie({ ...S.state.transacties.find(t => t.id === a.id), bedrag: a.b }), { id: wie, b });
await zet(jan, 111); await jan.p.waitForTimeout(60); await zet(els, 222);
await els.boek("Zonder bereik", 12);
await els.p.waitForTimeout(300);
check("staat in de wachtrij", await els.doe(S => S.Sync.sync.wachtrij) === 2, await els.doe(S => S.Sync.sync.wachtrij));
await els.p.close();                                   // app dicht zonder verbinding
await els.c.setOffline(false);
await els.nieuwScherm(APP);
check("na herstart alsnog verstuurd", await jan.c.setOffline(false).then(() => jan.heeft("Zonder bereik", 30000)), await els.doe(S => S.Sync.sync));
check("laatste wijziging wint bij Jan", await jan.tot((S, id) => S.state.transacties.find(t => t.id === id).bedrag === 222, wie, 20000));
await jan.rust(20000); await els.rust(20000);
check("en bij Els", await els.doe((S, id) => S.state.transacties.find(t => t.id === id).bedrag, wie) === 222);

console.log("gewist tegenover gewijzigd");
await els.c.setOffline(true);
const w1 = await els.boek("Later gewijzigd", 5); await els.c.setOffline(false); await jan.heeft("Later gewijzigd", 30000);
await els.c.setOffline(true);
await els.doe((S, id) => S.wisTransactie(id), w1); await els.p.waitForTimeout(80);
await jan.doe((S, id) => S.bewaarTransactie({ ...S.state.transacties.find(t => t.id === id), bedrag: 9 }), w1);
await jan.rust(); await els.c.setOffline(false);
check("wie het laatst was wint", await els.tot((S, id) => S.state.transacties.find(t => t.id === id)?.bedrag === 9, w1, 30000));
await els.rust(20000);
check("en bij Jan staat het er nog", await jan.doe((S, id) => S.state.transacties.find(t => t.id === id)?.bedrag === 9, w1));

console.log("klok die voorloopt");
await els.p.evaluate(() => { const echt = Date.now; Date.now = () => echt() + 3600_000; });
await zet(els, 300); await jan.tot((S, id) => S.state.transacties.find(t => t.id === id).bedrag === 300, wie);
await zet(jan, 400);
check("wijziging van Jan telt toch", await els.tot((S, id) => S.state.transacties.find(t => t.id === id).bedrag === 400, wie));
await els.p.reload(); await els.rust();

console.log("eigen tweede apparaat");
const laptop = await telefoon("laptop");
await laptop.ga("#/huishouden"); await laptop.p.click("[data-wil=erbij]");
await laptop.p.fill("#hcode", uit.link);
await laptop.p.click("[data-vorm=bestaand]");
await laptop.p.fill("#hemail", "jan@x.test"); await laptop.p.fill("#hwoord", "een-lang-woord"); await laptop.p.click("#hform button[type=submit]");
check("zelfde account, meteen binnen", await laptop.rust(20000));
check("zelfde cijfers, nog steeds beheerder", await laptop.doe(S => S.Sync.sync.beheerder && S.state.transacties.length) === await jan.doe(S => S.state.transacties.length));
check("geen extra lid", await laptop.tot(S => S.Sync.sync.leden.length === 2));
await laptop.c.close();

console.log("bank blijft op de telefoon");
await jan.p.evaluate(async () => { const d = await import("/js/db.js"); await d.dbZet(d.LOKAAL, { id: "bank", woord: "GEHEIM-WOORD", sessie: "s" }); });
await jan.boek("Na de bank", 1); await els.heeft("Na de bank");
check("Els heeft geen bankgegevens", await els.p.evaluate(async () => { const d = await import("/js/db.js"); return !(await d.dbHaal(d.LOKAAL, "bank"))?.woord; }));

console.log("allebei dezelfde gezamenlijke rekening inlezen");
await jan.doe(async S => {
  const B = await import("/js/bank.js");
  Object.assign(B.bank, { adres: "https://dienst.test", woord: "x", sessie: "s", laatst: Date.now(),
    wachtend: ["ref-1", "ref-2"].map((ref, i) => ({ ref, soort: "uitgave", bedrag: 10 + i, datum: new Date().toISOString().slice(0, 10), omschrijving: "Gezamenlijk " + ref, tegenpartij: "Winkel " + i })) });
});
await jan.ga("#/importeren"); await jan.p.click("[data-haal-bank], [data-bank-haal], [data-haalbank], [data-bank]");
await jan.p.waitForSelector("[data-toevoegen]");
await els.boek("Gezamenlijk ref-1", 10, { bankRef: "ref-1" });
await jan.heeft("Gezamenlijk ref-1");
await jan.p.click("[data-toevoegen]");
check("alleen wat de ander nog niet had", await jan.heeft("Gezamenlijk ref-2")
  && await jan.doe(S => S.state.transacties.filter(t => t.bankRef === "ref-1").length) === 1);

console.log("rollen");
const elsUid = await jan.doe(S => S.Sync.sync.leden.find(l => l.email === "els@x.test").uid);
await els.c.setOffline(true); await els.boek("Mag niet meer", 1);
await jan.doe((S, u) => S.Sync.zetRol(u, "kijker"), elsUid);
await els.c.setOffline(false);
check("Els is kijker", await els.tot(S => S.Sync.sync.rol === "kijker" && S.Sync.sync.status === "actief", null, 30000));
check("mag niet bewerken", await els.doe(S => !S.magBewerken()));
check("niet-verstuurde boeking is weg", await els.tot(S => !S.state.transacties.some(t => t.omschrijving === "Mag niet meer")));
await jan.boek("Voor de kijker", 3);
check("kijker krijgt wel nieuws", await els.heeft("Voor de kijker"));
check("Jan kreeg de boeking niet", await jan.doe(S => !S.state.transacties.some(t => t.omschrijving === "Mag niet meer")));
await jan.doe((S, u) => S.Sync.zetRol(u, "bewerker"), elsUid);
await els.tot(S => S.magBewerken());

console.log("pauze en eruit");
await jan.doe((S, u) => S.Sync.blokkeer(u), elsUid);
check("Els staat op pauze", await els.status("geblokkeerd"));
await jan.boek("Tijdens de pauze", 4); await jan.rust(); await els.p.waitForTimeout(600);
check("en ziet niets nieuws", !await els.heeft("Tijdens de pauze", 300));
await jan.doe((S, u) => S.Sync.laatToe(u, "bewerker"), elsUid);
check("daarna weer bij", await els.heeft("Tijdens de pauze"));
await jan.doe((S, u) => S.Sync.verwijderLid(u), elsUid);
check("Els is eruit", await els.status("weg"));
await els.ga("#/huishouden"); await els.foto("8-weg");
check("eigen kopie blijft staan", await els.doe(S => S.state.transacties.length > 100));
await els.p.click("[data-opnieuw]");
check("opnieuw vragen kan", await els.status("wacht"));
await jan.tot(S => S.Sync.sync.leden.some(l => l.status === "wacht"));
await jan.doe((S, u) => S.Sync.laatToe(u, "bewerker"), elsUid);
check("en weer binnen", await els.rust());

console.log("derde telefoon met eigen gegevens");
const kees = await telefoon("kees");
await kees.boek("Van Kees zelf", 7); await kees.boek("Nog een van Kees", 8);
await kees.ga("#/start");
await kees.ga("#/huishouden"); await kees.p.click("[data-wil=erbij]");
await kees.p.fill("#hcode", uit.code.slice(0, -1) + (uit.code.endsWith("7") ? "8" : "7"));
await kees.account("Kees", "kees@x.test");
await kees.tot(S => S.Sync.sync.gebruiker); await kees.p.waitForSelector(".veld__fout");
check("tikfout in de code wordt gezegd", (await kees.tekst()).includes("code klopt niet"));
await kees.p.fill("#hcode", uit.code.toLowerCase()); await kees.p.click("[data-vraag]");
check("Kees wacht", await kees.status("wacht"));
const keesUid = await kees.doe(S => S.Sync.sync.gebruiker.uid);
await jan.tot((S, u) => S.Sync.sync.leden.some(l => l.uid === u), keesUid);
await jan.doe((S, u) => S.Sync.laatToe(u, "bewerker"), keesUid);
check("Kees moet kiezen", await kees.status("kiezen"));
check("zijn eigen boekingen staan er nog", await kees.doe(S => S.state.transacties.length) === 2);
await kees.foto("9-kiezen");
await kees.p.click("[data-samen]");
check("samengevoegd", await kees.heeft("Na de bank") && await jan.heeft("Van Kees zelf") && await els.heeft("Nog een van Kees"));

console.log("back-up terugzetten in een huishouden");
const kopie = await jan.doe(async S => { await S.bewaarTransactie(S.legeTransactie({ omschrijving: "In de back-up", bedrag: 2 })); return S.alsBackup(); });
await jan.boek("Na de back-up", 2); await els.heeft("Na de back-up");
await jan.doe(async S => { const t = S.state.transacties.find(t => t.omschrijving === "In de back-up"); await S.wisTransactie(t.id); });
await els.tot(S => !S.state.transacties.some(t => t.omschrijving === "In de back-up"));
await jan.doe((S, k) => S.herstelBackup(k, { vervang: true }), kopie);
check("teruggezet bij iedereen", await els.heeft("In de back-up", 30000));
check("wat er niet in zat is overal weg", await els.tot(S => !S.state.transacties.some(t => t.omschrijving === "Na de back-up"), null, 20000));
await jan.rust(20000);

console.log("alles wissen");
await jan.doe(S => S.wisAlles());
check("ook bij Els leeg, met categorieën", await els.tot(S => !S.state.transacties.length && !S.state.potjes.length && S.state.categorieen.length > 3, null, 40000), await els.doe(S => [S.state.transacties.length, S.state.categorieen.length]));
await jan.rust(20000);
await jan.boek("Nieuw begin", 1); await els.heeft("Nieuw begin");
await els.p.reload(); await els.rust(20000);
check("na herladen niets teruggekomen", await els.doe(S => S.state.transacties.length) === 1, await els.doe(S => S.state.transacties.length));

console.log("uitloggen en weer in");
await els.doe(S => S.Sync.uitloggen());
check("uitgelogd", await els.status("uitgelogd"));
await els.boek("Uitgelogd geboekt", 6); await els.ga("#/start");
check("startscherm zegt het", (await els.tekst()).includes("Je bent uitgelogd"));
await els.ga("#/huishouden");
if (await els.p.locator("[data-vorm=bestaand]").count()) await els.p.click("[data-vorm=bestaand]");
await els.p.fill("#hemail", "els@x.test"); await els.p.fill("#hwoord", "fout-wachtwoord"); await els.p.click("#hform button[type=submit]");
await els.p.waitForSelector(".veld__fout");
check("fout wachtwoord in gewoon Nederlands", (await els.tekst()).includes("klopt niet"), await els.p.innerText(".veld__fout"));
await els.p.fill("#hwoord", "een-lang-woord"); await els.p.click("#hform button[type=submit]");
check("daarna alsnog bij Jan", await jan.heeft("Uitgelogd geboekt", 20000));

console.log("weggaan");
check("laatste beheerder mag niet zomaar weg", (await jan.doe(S => S.Sync.verlaat().then(() => "", e => e.message))).includes("beheerder"));
await kees.ga("#/huishouden"); await kees.p.click("summary:has-text('Stoppen')"); await kees.p.click("[data-verlaat]"); await kees.p.waitForTimeout(200); await kees.ja("Verlaten");
check("Kees is los", await kees.status("uit"));
check("zijn kopie blijft", await kees.doe(S => S.state.transacties.length > 0));
check("Jan ziet hem niet meer", await jan.tot((S, u) => !S.Sync.sync.leden.some(l => l.uid === u), keesUid));
await els.doe(S => S.Sync.verwijderAccount("een-lang-woord"));
check("account van Els weg, telefoon blijft werken", await els.status("uit") && await els.boek("Solo", 1));
await jan.tot(S => S.Sync.sync.leden.length === 1);
await jan.ga("#/start"); await jan.ga("#/huishouden"); await jan.foto("10-binnen");
await jan.doe(S => S.Sync.hefOp());
check("opgeheven", await jan.status("uit"));
check("database is leeg", !(await database("huishoudens")).length && !(await database(`huishoudens/${hid}/gegevens`)).length && !(await database(`huishoudens/${hid}/leden`)).length && !(await database("gebruikers")).length,
  [(await database("huishoudens")).length, (await database(`huishoudens/${hid}/gegevens`)).length, (await database("gebruikers")).length]);
check("Jan heeft alles nog", await jan.doe(S => S.state.transacties.length > 0));

for (const t of [jan, els, kees]) check(`geen fouten bij ${t.naam}`, !t.fouten.length, t.fouten.slice(0, 3).join(" | "));
console.log(`\n${goed} goed, ${mis} mis`);
await browser.close(); process.exit(mis ? 1 : 0);
