/* =====================================================================
   GELDZAKEN — startbedrag, saldo aanpassen, en waarschuwingen kiezen
   =====================================================================
   Je begint zelden met een lege rekening, en een saldo dat niet klopt
   moet je recht kunnen zetten zonder dat je maandcijfers verschuiven.
   En wat je niet wilt zien, hoort uit te kunnen.

   Draaien:  node test/saldo-aanpassen.mjs   (met een server op poort 8123)
   ===================================================================== */
import pw from "playwright";
let goed = 0, mis = 0;
const check = (n, ok, e = "") => ok ? (goed++, console.log(`  ok   ${n}`)) : (mis++, console.log(`  MIS  ${n} — ${typeof e === "string" ? e : JSON.stringify(e)}`));
const browser = await pw.chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const FOTO = process.env.FOTO;
const c = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: FOTO ? 2 : 1, isMobile: true, hasTouch: true, serviceWorkers: "block" });
const p = await c.newPage();
p.setDefaultTimeout(4000);
const fouten = []; p.on("pageerror", e => fouten.push(String(e)));
await p.route("https://**", r => r.abort());
await p.goto("http://127.0.0.1:8123/index.html#/start");
await p.waitForSelector(".tabbalk, nav");
const doe = (f, a) => p.evaluate(`(async()=>{const S=await import("/js/store.js"),B=await import("/js/bereken.js");return (${f})(S,B,${JSON.stringify(a) ?? "undefined"})})()`);
const ga = async h => { await p.evaluate(h => { location.hash = h; }, h); await p.waitForTimeout(350); };
const foto = n => FOTO && p.waitForTimeout(350).then(() => p.screenshot({ path: `${FOTO}/${n}.png`, fullPage: true }));
const rust = async () => { await p.waitForSelector(".dialoog", { state: "detached" }); await p.waitForTimeout(150); };
const ok = async () => { await p.click(".dialoog__voet .knop--primair"); await rust(); };
const saldo = () => doe((S, B) => B.rekeningSaldo(S.state, S.state.rekeningen[0].id));
const reken = () => doe((S, B) => { const o = B.maandOverzicht(S.state, S.state.maand); return [o.inkomsten ?? o.inkomen, o.uitgaven ?? o.variabelTotaal, S.state.transacties.length]; });
await doe(S => S.zetInstelling({ modus: "volledig", thema: "licht" }));

console.log("startbedrag");
check("startscherm wijst de weg", (await p.innerText("#scherm")).includes("Je rekeningen erin zetten"));
await ga("#/rekeningen"); await p.click("#scherm [data-nieuw]");
await p.fill("#rnaam", "Lopende rekening"); await p.fill("#rbegin", "1.234,56"); await foto("r1-nieuw"); await ok();
check("saldo begint met wat je invult", await saldo() === 1234.56, await saldo());
check("zonder boeking", (await reken())[2] === 0);
await doe(S => S.bewaarTransactie(S.legeTransactie({ omschrijving: "Brood", bedrag: 34.56, rekening: S.state.rekeningen[0].id })));
check("boekingen tellen door", Math.abs(await saldo() - 1200) < .001, await saldo());
await ga("#/start"); check("saldo op je startscherm", /Lopende rekening\s*€\s*1\.200/.test(await p.innerText("#scherm")), (await p.innerText("#scherm")).slice(-200));
await foto("r2-start");

console.log("saldo aanpassen");
await ga("#/rekeningen"); const voor = await reken();
await p.click("[data-bijwerken]"); await p.fill("#wsaldo", "1500"); await foto("r3-saldo"); await ok();
check("saldo staat goed", await saldo() === 1500, await saldo());
check("je maandcijfers bleven gelijk", JSON.stringify(await reken()) === JSON.stringify(voor), [voor, await reken()]);
await p.click("[data-bijwerken]"); await p.fill("#wsaldo", "80,10"); await p.click("[data-plusmin]");
check("min zonder mintoets", await p.inputValue("#wsaldo") === "-80,10"); await ok();
check("rood staan kan", await saldo() === -80.1, await saldo());
await p.click("[data-bijwerken]"); await p.fill("#wsaldo", "abc"); await p.click(".dialoog__voet .knop--primair");
check("onzin wordt geweigerd", await p.locator(".dialoog").count() === 1);
await p.fill("#wsaldo", "0"); await ok();
check("nul mag ook", await saldo() === 0, await saldo());
await p.click("[data-bijwerken]"); await p.fill("#wsaldo", "25"); await p.click("input[value=boeking]"); await ok();
check("als correctie komt er wel een boeking", await saldo() === 25 && (await reken())[2] === voor[2] + 1);
await p.click("[data-bewerk]"); await p.fill("#rbegin", "100");
const uitleg = await p.innerText("#rstand"), begin = await doe(S => S.state.rekeningen[0].beginsaldo); await foto("r4-bewerk"); await ok();
const nu = await saldo();
check("bewerken laat het nieuwe saldo vooraf zien", Math.abs(nu - (25 + 100 - begin)) < .001 && uitleg.includes("saldo nu"), [uitleg, nu, begin]);

console.log("waarschuwingen");
await doe(async S => { await S.bewaarCategorie({ ...S.state.categorieen.find(x => x.soort !== "inkomst"), budget: 10 });
  await S.bewaarTransactie(S.legeTransactie({ omschrijving: "Duur", bedrag: 50, categorie: S.state.categorieen.find(x => x.soort !== "inkomst").id })); });
await ga("#/start");
check("budget meldt zich", (await p.innerText("#scherm")).includes("over het budget"));
await ga("#/instellingen"); await foto("r5-instellingen");
await p.click("label:has([data-melding=budget])"); await p.waitForTimeout(300);
await ga("#/start");
check("uitgezet is weg", !(await p.innerText("#scherm")).includes("is over het budget"));
await p.reload(); await p.waitForTimeout(600);
check("ook na herstart", !(await p.innerText("#scherm")).includes("is over het budget"));
check("vraag je ernaar, dan hoor je het nog", await doe((S, B) => B.signalen(S.state, S.state.maand, { alles: true }).some(x => x.groep === "budget")));
await ga("#/instellingen"); await p.click("label:has([data-melding=budget])"); await ga("#/start");
check("en weer aan", (await p.innerText("#scherm")).includes("is over het budget"));
check("geen fouten", !fouten.length, fouten);
console.log(`\n${goed} goed, ${mis} mis`);
await browser.close(); process.exit(mis ? 1 : 0);
