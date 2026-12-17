/* =====================================================================
   GELDZAKEN — een terugkomst van de bank hoort bij wie hem begon
   =====================================================================
   Vroeger werd elke terugkomst met een code van de bank vanzelf
   ingewisseld. Dat maakte het iemand anders makkelijk: stuur een link
   naar de app met een code van je éígen bank erin, en wie hem opent
   heeft ineens jouw rekening in zijn app — en de zijne is weg.

   Nu bewaart de app bij het begin van het koppelen een willekeurig
   kenmerk. Dat gaat ondertekend mee naar de bank en komt mee terug.
   Alleen een terugkomst met precies dat kenmerk, binnen een half uur,
   wordt vanzelf in gebruik genomen. Al het andere staat er als code,
   met een waarschuwing, en jij kiest.

   Draaien:  node test/doorgeven.mjs   (met een server op poort 8123)
   ===================================================================== */

import pw from "playwright";
const { chromium } = pw;
let goed = 0, mis = 0;
const check = (n, ok, e = "") => ok ? (goed++, console.log(`  ok   ${n}`)) : (mis++, console.log(`  MIS  ${n} — ${e}`));

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const APP = "http://127.0.0.1:8123/index.html";

async function nieuw({ ingesteld = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on("pageerror", f => console.log("PAGINAFOUT:", String(f)));
  p.gevraagd = [];
  await p.route("**/dienst.test/**", r => {
    const u = r.request().url();
    p.gevraagd.push({ pad: new URL(u).pathname, lijf: r.request().postData() });
    const lijf = u.endsWith("/sessie") ? { sessie: "sess-" + JSON.parse(r.request().postData()).code }
      : u.endsWith("/rekeningen") ? { rekeningen: [{ id: "a", iban: "NL00RABO0111111111" }], bank: "Rabobank" }
      : u.endsWith("/koppel") ? { url: APP + "?bijdebank=1#/instellingen" }
      : u.endsWith("/loskoppelen") ? { ok: true }
      : { klaar: true, dienst: "v34" };
    r.fulfill({ status: 200, contentType: "application/json",
                headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(lijf) });
  });
  await p.goto(APP + "#/instellingen", { waitUntil: "networkidle" });
  await p.waitForSelector("#bankadres");
  if (ingesteld) {
    await p.fill("#bankadres", "https://dienst.test");
    await p.fill("#bankwoord", "Xq7vTz9mKp2wRb4nHs8dLc6f");
    await p.waitForTimeout(800);
  }
  return p;
}

const bank = p => p.evaluate(async () => {
  const B = await import("./js/bank.js");
  return { sessie: B.bank.sessie, overdracht: B.bank.overdracht, vreemd: B.bank.overdrachtVreemd, wachtOp: B.bank.wachtOp };
});

/* Een volledige lading, zoals de terugkeer van je bank er een is. */
const terug = (p, anker) => p.goto(`${APP}?terug=${Math.random()}${anker}`, { waitUntil: "networkidle" })
  .then(() => p.waitForTimeout(1300));

console.log("\n— zelf begonnen: het kenmerk gaat mee en komt terug —");
let p = await nieuw();
await p.evaluate(async () => (await import("./js/bank.js")).koppelStarten("Rabobank", "NL").catch(() => {}));
await p.waitForTimeout(1500);
const koppel = p.gevraagd.find(v => v.pad === "/koppel");
const nonce = JSON.parse(koppel?.lijf || "{}").nonce;
check("de app stuurt een kenmerk mee", typeof nonce === "string" && nonce.length >= 24, String(nonce));
let b = await bank(p);
check("en onthoudt het, ook na het wegsturen naar de bank", b.wachtOp?.n === nonce, JSON.stringify(b.wachtOp));

await terug(p, `#bankcode=code1&n=${nonce}`);
b = await bank(p);
check("met het eigen kenmerk: vanzelf gekoppeld", b.sessie === "sess-code1", JSON.stringify(b));
check("zonder kaartje om over te dragen", !b.overdracht && (await p.locator("[data-overdracht]").count()) === 0);
check("het kenmerk is opgebruikt", b.wachtOp === null);

console.log("\n— dezelfde link nog eens: niet nog een keer —");
await terug(p, `#bankcode=code2&n=${nonce}`);
b = await bank(p);
check("de koppeling blijft wat hij was", b.sessie === "sess-code1", JSON.stringify(b));
check("de code staat klaar, met waarschuwing", b.overdracht === "c:code2" && b.vreemd === true);

console.log("\n— een link van iemand anders, terwijl je al gekoppeld bent —");
p = await nieuw();
await p.evaluate(async () => {
  const B = await import("./js/bank.js");
  B.bank.sessie = "mijn-sessie"; await B.zetInstellingen({});
});
await terug(p, "#bankcode=van-de-aanvaller");
b = await bank(p);
check("je eigen koppeling blijft staan", b.sessie === "mijn-sessie", JSON.stringify(b));
check("er is niets ingewisseld", !p.gevraagd.some(v => v.pad === "/sessie"));
let tekst = await p.locator("#scherm").textContent();
check("de waarschuwing staat er", /niet begon/.test(tekst) && /iemand anders/.test(tekst), tekst.slice(0, 200));

console.log("\n— met een verkeerd of verlopen kenmerk —");
p = await nieuw();
await p.evaluate(async () => {
  const B = await import("./js/bank.js");
  B.bank.wachtOp = { n: "a".repeat(32), tot: Date.now() + 60_000 }; await B.zetInstellingen({});
});
await terug(p, `#bankcode=c3&n=${"b".repeat(32)}`);
check("verkeerd kenmerk: niet vanzelf", (await bank(p)).sessie === "");
await p.evaluate(async () => {
  const B = await import("./js/bank.js");
  B.bank.wachtOp = { n: "a".repeat(32), tot: Date.now() - 1 }; await B.zetInstellingen({});
});
await terug(p, `#bankcode=c4&n=${"a".repeat(32)}`);
check("verlopen kenmerk: niet vanzelf", (await bank(p)).sessie === "");

console.log("\n— zelf kiezen: hier gebruiken —");
await p.locator("[data-code-hier]").click();
await p.waitForTimeout(400);
check("eerst een vraag", /zelf hier begon/.test(await p.locator(".dialoog").textContent()));
await p.getByText("Ja, ik begon het zelf", { exact: true }).click();
await p.waitForTimeout(1200);
b = await bank(p);
check("dan wel gekoppeld", b.sessie === "sess-c4", JSON.stringify(b));
check("en de code is weg", !b.overdracht);

console.log("\n— een oude link met een kant-en-klare sessie —");
p = await nieuw();
await terug(p, "#bank=sessie-van-een-ander");
b = await bank(p);
check("nooit vanzelf overgenomen", b.sessie === "", JSON.stringify(b));
check("staat er als code om zelf te kiezen", b.overdracht === "s:sessie-van-een-ander" && b.vreemd);

console.log("\n— terug in een browser zonder adres en woord (iPhone) —");
p = await nieuw({ ingesteld: false });
await terug(p, "#bankcode=c5&n=whatever-whatever-1");
b = await bank(p);
check("de code staat klaar om over te dragen", b.overdracht === "c:c5" && !b.vreemd, JSON.stringify(b));
tekst = await p.locator("#scherm").textContent();
check("zonder waarschuwing: dit is de gewone weg", /maar hier in je browser/.test(tekst) && !/niet begon/.test(tekst));
check("en zonder knop om hem hier te gebruiken", (await p.locator("[data-code-hier]").count()) === 0);

console.log("\n— alles vergeten trekt de toestemming in —");
p = await nieuw();
await p.evaluate(async () => {
  const B = await import("./js/bank.js");
  B.bank.sessie = "weg-ermee"; B.bank.rekeningen = [{ id: "a", iban: "NL00", appRekening: "" }];
  await B.zetInstellingen({});
  await B.vergeetAlles();
});
const los = p.gevraagd.find(v => v.pad === "/loskoppelen");
check("eerst ingetrokken bij de bank", !!los && JSON.parse(los.lijf).sessie === "weg-ermee");
check("en daarna niets meer over", await p.evaluate(async () => {
  const B = await import("./js/bank.js");
  return !B.bank.sessie && !B.bank.woord && !B.bank.rekeningen.length;
}));

await browser.close();
console.log(`\n${goed} goed, ${mis} mis`);
process.exit(mis ? 1 : 0);
