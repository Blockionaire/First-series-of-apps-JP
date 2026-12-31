/* =====================================================================
   GELDZAKEN — opnieuw koppelen moet echt een nieuw begin zijn
   =====================================================================
   Iemand koppelde bij de Rabobank, zag de toestemming daar netjes staan
   voor een half jaar, en kreeg in de app toch elke keer "je toestemming
   is verlopen".

   Enable Banking geeft een rekening bij elke koppeling een ander nummer.
   De app hield de nummers van de vórige koppeling vast, vroeg daarmee
   boekingen op, hoorde "verlopen" — over de oude — en gooide daarop de
   nieuwe weg. Opnieuw koppelen bracht je zo steeds op dezelfde plek.

   Hier praat de echte app met de echte dienst, tegen een nagebouwde
   Enable Banking die zich houdt aan wat hun documentatie zegt.

   Draaien:  node test/opnieuwgekoppeld.mjs   (server op poort 8123)
   Ook tegen een oude dienst:  DIENST_OUD=/pad/worker34.mjs node test/…
   ===================================================================== */
import pw from "playwright";
import { generateKeyPairSync } from "node:crypto";
const { chromium } = pw;
const { default: worker } = await import("../bank/worker.js");

let goed = 0, mis = 0;
const check = (n, ok, e = "") => ok ? (goed++, console.log(`  ok   ${n}`)) : (mis++, console.log(`  MIS  ${n} — ${e}`));

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const HERKOMST = "http://127.0.0.1:8123";
const omgeving = {
  EB_APP_ID: "proef", EB_SLEUTEL: privateKey.export({ type: "pkcs8", format: "pem" }),
  GELDZAKEN_WOORD: "geheim", HERKOMST,
};

/* ---- de nagebouwde Enable Banking ---- */
const IBAN = { a: "NL12RABO0111111111", b: "NL34RABO0222222222" };
const NAAM = { a: "Betaalrekening", b: "Spaarrekening" };
const eb = { teller: 0, sessies: {}, storing: null, verzoeken: [] };
const json = (status, lijf) => new Response(JSON.stringify(lijf), { status });
const ebFout = (status, error, message) => json(status, { code: status, error, message });

function ebKoppel() {
  const n = ++eb.teller;
  eb.sessies[`sess-${n}`] = { status: "AUTHORIZED", rek: { [`uid-a${n}`]: "a", [`uid-b${n}`]: "b" } };
  return `sess-${n}`;
}
const vol = (uid, k) => ({ uid, identification_hash: `hash-${k}`, account_id: { iban: IBAN[k] },
                           name: NAAM[k], currency: "EUR", cash_account_type: k === "a" ? "CACC" : "SVGS" });
const GELDIG = new Date(Date.now() + 180 * 86400_000).toISOString();

globalThis.fetch = async (u, o = {}) => {
  const url = new URL(String(u?.url || u));
  const pad = url.pathname;
  eb.verzoeken.push(`${o.method || "GET"} ${pad}`);
  const eigen = eb.storing?.(pad, o);
  if (eigen) return eigen;

  if (pad === "/sessions" && o.method === "POST") {
    const id = ebKoppel();
    return json(200, { session_id: id, aspsp: { name: "Rabobank" }, access: { valid_until: GELDIG },
      accounts: Object.entries(eb.sessies[id].rek).map(([uid, k]) => vol(uid, k)) });
  }
  let m;
  if ((m = pad.match(/^\/sessions\/(.+)$/))) {
    const s = eb.sessies[m[1]];
    if (!s) return ebFout(404, "SESSION_DOES_NOT_EXIST", "No session found matching provided id");
    /* Net als bij de echte: hier staan géén IBAN's en namen in. */
    return json(200, { status: s.status, aspsp: { name: "Rabobank" }, access: { valid_until: GELDIG },
      accounts: Object.keys(s.rek),
      accounts_data: Object.entries(s.rek).map(([uid, k]) => ({ uid, identification_hash: `hash-${k}` })) });
  }
  if ((m = pad.match(/^\/accounts\/([^/]+)\/(\w+)$/))) {
    const s = Object.values(eb.sessies).find(x => x.rek[m[1]]);
    if (!s) return ebFout(404, "ACCOUNT_DOES_NOT_EXIST", "No account found matching provided id");
    if (s.status !== "AUTHORIZED") return ebFout(401, "EXPIRED_SESSION", "Session is expired");
    const k = s.rek[m[1]];
    if (m[2] === "details") return json(200, vol(m[1], k));
    if (m[2] === "balances") return json(200, { balances: [{ balance_type: "CLBD", balance_amount: { amount: "100.00", currency: "EUR" } }] });
    return json(200, { transactions: [{ entry_reference: `ref-${k}`, booking_date: "2026-12-20",
      transaction_amount: { amount: "12.50", currency: "EUR" }, credit_debit_indicator: "DBIT",
      status: "BOOK", creditor: { name: "Winkel " + k }, remittance_information: ["proef"] }] });
  }
  return json(200, {});
};

/* ---- de app, met de dienst erachter ---- */
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
async function start({ oud = true, kaal = false } = {}) {
  Object.assign(eb, { teller: 0, sessies: {}, storing: null, verzoeken: [] });
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on("pageerror", f => { mis++; console.log("  PAGINAFOUT:", String(f)); });
  await p.route("**/dienst.test/**", async r => {
    const q = r.request();
    const uit = await worker.fetch(new Request(q.url(), {
      method: q.method(), headers: { ...(await q.allHeaders()), origin: HERKOMST },
      body: q.postData() || undefined }), omgeving);
    await r.fulfill({ status: uit.status, headers: Object.fromEntries(uit.headers), body: await uit.text() });
  });
  await p.goto(`${HERKOMST}/index.html#/instellingen`, { waitUntil: "networkidle" });
  await p.waitForTimeout(500);
  /* Hoe het erbij stond na een eerdere koppeling: sessie 1 met zijn eigen
     rekeningnummers, elk met een plek in de boekhouding. */
  if (oud) ebKoppel();
  await p.evaluate(async ({ IBAN, oud, kaal }) => {
    const S = await import("./js/store.js"); const B = await import("./js/bank.js");
    await S.bewaarRekening(S.legeRekening({ id: "app-a", naam: "Betaal", iban: IBAN.a, soort: "betaal", standaard: true }));
    await S.bewaarRekening(S.legeRekening({ id: "app-b", naam: "Spaar", iban: "", soort: "spaar" }));
    const id = n => S.state.rekeningen.find(r => r.naam === n).id;
    Object.assign(B.bank, { adres: "https://dienst.test", woord: "geheim", bankNaam: "Rabobank",
      sessie: oud ? "sess-1" : "",
      rekeningen: oud ? [
        { id: "uid-a1", iban: kaal ? "" : IBAN.a, naam: "Betaalrekening", appRekening: id("Betaal") },
        { id: "uid-b1", iban: kaal ? "" : IBAN.b, naam: "Spaarrekening", appRekening: id("Spaar") }] : [] });
    S.meld();
  }, { IBAN, oud, kaal });
  return p;
}
const stand = p => p.evaluate(async () => {
  const B = await import("./js/bank.js"); const S = await import("./js/store.js");
  return { sessie: B.bank.sessie, fout: B.bank.fout, geldigTot: B.bank.geldigTot,
    rek: B.bank.rekeningen.map(r => ({ id: r.id, iban: r.iban, kenmerk: r.kenmerk,
      app: S.state.rekeningen.find(a => a.id === r.appRekening)?.naam || "" })) };
});
const haal = p => p.evaluate(async () => {
  try { const u = await (await import("./js/bank.js")).haalTransacties({ alles: true });
        return { n: u.transacties.length, bron: u.transacties.map(t => t.bron).sort().join() }; }
  catch (e) { return { fout: e.message }; }
});
const koppel = p => p.evaluate(async () => {
  try { await (await import("./js/bank.js")).neemOver("c:nieuwe-code"); return ""; } catch (e) { return e.message; }
});

console.log("\n— de oude koppeling is dood, je koppelt opnieuw —");
let p = await start();
eb.sessies["sess-1"].status = "EXPIRED";
let fout = await koppel(p);
let s = await stand(p);
check("koppelen lukt", !fout && s.sessie === "sess-2", fout || s.sessie);
let uit = await haal(p);
s = await stand(p);
check("ophalen lukt meteen, voor allebei", uit.n === 2, JSON.stringify(uit));
check("met de nummers van de nieuwe koppeling", uit.bron === "uid-a2,uid-b2", uit.bron);
check("de nieuwe koppeling staat er nog", s.sessie === "sess-2", JSON.stringify(s.sessie));
check("elke rekening houdt haar plek in de boekhouding",
  s.rek.map(r => r.app).sort().join() === "Betaal,Spaar", JSON.stringify(s.rek));
check("de geldigheid komt mee", !!s.geldigTot);


console.log("\n— ook als de oude toestemming bij de bank nog leeft —");
p = await start();
fout = await koppel(p);
uit = await haal(p);
check("we halen op met de nieuwe nummers, niet met de oude", uit.bron === "uid-a2,uid-b2", JSON.stringify(uit));

console.log("\n— je zat al vast: nieuwe koppeling, oude nummers in de opslag —");
p = await start();
eb.sessies["sess-1"].status = "EXPIRED"; ebKoppel();
await p.evaluate(async () => { (await import("./js/bank.js")).bank.sessie = "sess-2"; });
uit = await haal(p); s = await stand(p);
check("ophalen herstelt zichzelf", uit.bron === "uid-a2,uid-b2", JSON.stringify(uit));
check("en de koppeling blijft", s.sessie === "sess-2", s.sessie);
check("met de juiste bestemmingen", s.rek.map(r => r.app).sort().join() === "Betaal,Spaar", JSON.stringify(s.rek));

console.log("\n— nummers van heel vroeger, zonder IBAN —");
p = await start({ kaal: true });
eb.sessies["sess-1"].status = "EXPIRED";
await koppel(p); uit = await haal(p); s = await stand(p);
check("wat we via je eigen rekening herkennen blijft gevolgd",
  s.rek.length === 1 && s.rek[0].id === "uid-a2" && s.rek[0].app === "Betaal", JSON.stringify(s.rek));
check("en de koppeling blijft", s.sessie === "sess-2" && uit.n === 1, JSON.stringify(uit));
await p.evaluate(async () => (await import("./js/store.js")).meld());
check("en van de andere zegt de app dat je hem moet kiezen",
  /herkende de app één rekening niet/.test(await p.locator("#scherm").textContent()));
await p.evaluate(async () => { const B = await import("./js/bank.js"); await B.vergeetAlles(); });
check("alles vergeten vergeet ook de rekeningen van vroeger",
  await p.evaluate(async () => { const { bank } = await import("./js/bank.js"); return !bank.vorige.length && !bank.rekeningen.length; }));

console.log("\n— saldo's ophalen met oude nummers —");
p = await start();
eb.sessies["sess-1"].status = "EXPIRED"; ebKoppel();
const saldi = await p.evaluate(async () => { const B = await import("./js/bank.js"); B.bank.sessie = "sess-2"; return B.haalSaldi(); });
s = await stand(p);
check("ook dat herstelt zichzelf", saldi === 2 && s.sessie === "sess-2", JSON.stringify([saldi, s.sessie]));

console.log("\n— een 401 die niet over de koppeling gaat —");
p = await start();
eb.storing = pad => /\/transactions/.test(pad) ? ebFout(401, "UNAUTHORIZED_ACCESS", "Unauthorized access") : null;
uit = await haal(p); s = await stand(p);
check("heet geen verlopen", uit.fout && !/verlopen/i.test(uit.fout), uit.fout);
check("noemt wat Enable Banking zei", /UNAUTHORIZED_ACCESS/.test(uit.fout || ""), uit.fout);
check("en laat de koppeling staan", s.sessie === "sess-1", s.sessie);
eb.storing = null;
uit = await haal(p);
check("daarna werkt ophalen gewoon weer", uit.n === 2, JSON.stringify(uit));

console.log("\n— is het een storing bij het nakijken, dan gooien we niets weg —");
p = await start();
eb.storing = pad => /\/transactions/.test(pad) ? ebFout(401, "EXPIRED_SESSION", "Session is expired")
  : /^\/sessions\//.test(pad) ? ebFout(503, "ASPSP_ERROR", "x") : null;
await haal(p); s = await stand(p);
check("de koppeling staat er nog", s.sessie === "sess-1", s.sessie);

console.log("\n— en is hij écht verlopen, dan zeggen we dat —");
for (const status of ["EXPIRED", "REVOKED"]) {
  p = await start();
  eb.sessies["sess-1"].status = status;
  uit = await haal(p); s = await stand(p);
  check(`${status}: de app laat los en zegt waarom`,
    s.sessie === "" && /opnieuw/.test(uit.fout || "") && (status !== "EXPIRED" || /verlopen/.test(uit.fout)), JSON.stringify([s.sessie, uit]));
  check(`${status}: wat je volgde is onthouden`, s.rek.length === 2);
}

console.log("\n— een bankcode die niet meer mag —");
p = await start();
eb.storing = (pad, o) => pad === "/sessions" && o.method === "POST" ? ebFout(401, "EXPIRED_AUTHORIZATION_CODE", "Authorization code is expired") : null;
fout = await koppel(p); s = await stand(p);
check("zegt dat het om de code ging", /EXPIRED_AUTHORIZATION_CODE/.test(fout), fout);
check("en raakt de koppeling die je had niet aan", s.sessie === "sess-1", s.sessie);

console.log("\n— voor het eerst koppelen, zelf kiezen —");
p = await start({ oud: false });
await koppel(p);
await p.evaluate(async () => (await import("./js/store.js")).meld());
await p.locator("[data-bank-rekening]").click();
await p.waitForTimeout(700);
check("de keuzelijst toont naam en IBAN", (await p.locator("[data-kies]").first().textContent()).includes(IBAN.a));
check("er staat nog niets aangevinkt", await p.locator('[data-kies][aria-pressed="true"]').count() === 0);
for (const id of ["uid-a1", "uid-b1"]) await p.locator(`[data-kies="${id}"]`).click();
await p.getByText("Klaar", { exact: true }).click();
await p.waitForTimeout(500);
uit = await haal(p);
check("en allebei worden opgehaald", uit.n === 2, JSON.stringify(uit));

console.log("\n— de dienst is nog niet bijgewerkt (v34) —");
if (process.env.DIENST_OUD) {
  const nieuw = worker.fetch, oudeDienst = (await import(process.env.DIENST_OUD)).default.fetch;
  worker.fetch = oudeDienst;
  p = await start();
  eb.sessies["sess-1"].status = "EXPIRED";
  await koppel(p); uit = await haal(p); s = await stand(p);
  check("dan blijft de nieuwe koppeling ook staan", s.sessie === "sess-2" && !/verlopen/.test(uit.fout || ""), JSON.stringify([s.sessie, uit]));
  worker.fetch = nieuw;
  await p.evaluate(async () => { const B = await import("./js/bank.js"); const u = await B.haalRekeningen(); await B.kiesRekeningen(u.rekeningen); });
  s = await stand(p); uit = await haal(p);
  check("en na het bijwerken weet hij de bestemmingen nog",
    s.rek.map(r => r.app).sort().join() === "Betaal,Spaar" && uit.n === 2, JSON.stringify(s.rek));
} else console.log("  overgeslagen: geef DIENST_OUD=/pad/worker34.mjs mee");
await browser.close();
console.log(`\n${goed} goed, ${mis} mis`);
process.exit(mis ? 1 : 0);
