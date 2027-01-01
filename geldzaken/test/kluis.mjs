/* De versleuteling en de huishoudcode.   Draaien: node test/kluis.mjs */
import { nieuwGeheim, alsCode, vanCode, openKluis, CODE_LENGTE } from "../js/kluis.js";
let goed = 0, mis = 0;
const check = (n, ok, e = "") => ok ? (goed++, console.log(`  ok   ${n}`)) : (mis++, console.log(`  MIS  ${n} — ${e}`));
const zelfde = (a, b) => !!a && !!b && a.join() === b.join();
const faalt = async f => { try { await f(); return false; } catch { return true; } };

let rond = 0, gemist = 0, fouten = 0;
for (let i = 0; i < 200; i++) {
  const g = nieuwGeheim(), code = await alsCode(g);
  if (zelfde(await vanCode(code), g)) rond++;
  const kaal = code.replace(/-/g, "").split("");
  const p = i % CODE_LENGTE;
  kaal[p] = kaal[p] === "7" ? "8" : "7";
  fouten++;
  if (await vanCode(kaal.join(""))) gemist++;
}
check("200 codes heen en terug", rond === 200, rond);
check("een tikfout valt op", gemist <= 2, `${gemist} van ${fouten} glipten erdoor`);

const g = nieuwGeheim(), code = await alsCode(g);
check("vorm van de code", /^([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{4}$/.test(code), code);
check("hele link mag", zelfde(await vanCode(`https://x.test/geldzaken/#/uitnodiging/${code}`), g));
check("kleine letters en spaties mogen", zelfde(await vanCode(" " + code.toLowerCase().replace(/-/g, " ") + "\n"), g));
check("O en I worden 0 en 1", zelfde(await vanCode(code.replace(/0/g, "O").replace(/1/g, "I")), g));
for (const x of ["", null, "onzin", code.slice(0, -1), code + "A", "#/uitnodiging/%E0%A4%A"])
  check(`geweigerd: ${JSON.stringify(x)?.slice(0, 24)}`, await vanCode(x) === null);

const a = await openKluis(g), b = await openKluis(g), ander = await openKluis(nieuwGeheim());
check("zelfde code, zelfde huishouden", a.id === b.id && a.id.length === 22 && a.id !== ander.id);
const v = await a.vak("transacties", "x1");
check("zelfde vakje op beide telefoons", v === await b.vak("transacties", "x1") && v.length === 22);
check("ander huishouden, ander vakje", v !== await ander.vak("transacties", "x1"));
const inhoud = { c: "transacties", id: "x1", r: { omschrijving: "Café ☕", bedrag: 12.5 } };
const dicht = await a.opSlot(v, inhoud);
check("de ander leest hetzelfde", JSON.stringify(await b.vanSlot(v, dicht)) === JSON.stringify(inhoud));
check("niets leesbaars erin", !Buffer.from(dicht).toString("latin1").includes("omschrijving"));
check("twee keer hetzelfde ziet er anders uit", !zelfde([...dicht], [...await a.opSlot(v, inhoud)]));
check("andere code opent het niet", await faalt(() => ander.vanSlot(v, dicht)));
check("verplaatst vakje gaat niet open", await faalt(async () => a.vanSlot(await a.vak("transacties", "x2"), dicht)));
const krom = dicht.slice(); krom[20] ^= 1;
check("gewijzigde inhoud gaat niet open", await faalt(() => a.vanSlot(v, krom)));
console.log(`\n${goed} goed, ${mis} mis`); process.exit(mis ? 1 : 0);
