/* =====================================================================
   GELDZAKEN — wat er volgens je bank op een rekening staat
   =====================================================================
   De dienst vraagt bij Enable Banking de standen van een rekening op en
   geeft er één terug: de geboekte als die er is, want daar rekent de
   app ook mee. En /rekeningen vertelt nu ook of het een spaarrekening
   is, zodat een nieuwe rekening in de app meteen de goede soort krijgt.

   Draaien:  node test/saldo.mjs   (vanuit de map geldzaken)
   ===================================================================== */

import worker from "../bank/worker.js";
import { generateKeyPairSync } from "node:crypto";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const omgeving = {
  EB_APP_ID: "proef", EB_SLEUTEL: privateKey.export({ type: "pkcs8", format: "pem" }),
  GELDZAKEN_WOORD: "appelmoes", HERKOMST: "https://blockionaire.github.io",
};

let goed = 0, mis = 0;
const check = (n, ok, e = "") => ok ? (goed++, console.log(`  ok   ${n}`)) : (mis++, console.log(`  MIS  ${n} — ${e}`));

/* Enable Banking, nagebootst. */
let standen = [];
const gevraagd = [];
globalThis.fetch = async u => {
  const url = String(u);
  gevraagd.push(url);
  let lijf = {};
  if (url.includes("/balances")) lijf = { balances: standen };
  else if (url.includes("/sessions/")) lijf = {
    accounts_data: [
      { uid: "a", account_id: { iban: "NL12RABO0111111111" }, name: "Betaal", cash_account_type: "CACC" },
      { uid: "b", account_id: { iban: "NL34RABO0222222222" }, name: "Spaar", cash_account_type: "SVGS" },
      { uid: "c", account_id: { iban: "NL56RABO0333333333" }, name: "Iets", cash_account_type: "OTHR" },
    ],
    aspsp: { name: "Rabobank" },
  };
  return new Response(JSON.stringify(lijf), { status: 200, headers: { "Content-Type": "application/json" } });
};

const vraag = async (pad, lijf) => {
  const antwoord = await worker.fetch(new Request(`https://dienst.test${pad}`, {
    method: "POST",
    headers: { Origin: omgeving.HERKOMST, Authorization: "Bearer appelmoes", "Content-Type": "application/json" },
    body: JSON.stringify(lijf),
  }), omgeving);
  return { status: antwoord.status, lijf: await antwoord.json() };
};

const stand = (soort, bedrag, datum = "2026-12-10") =>
  ({ balance_type: soort, balance_amount: { amount: String(bedrag), currency: "EUR" }, reference_date: datum });

console.log("\nSaldo:");
standen = [stand("ITAV", 1900), stand("CLBD", 1770.25), stand("XPCD", 1800)];
let uit = await vraag("/saldo", { sessie: "s1", rekening: "a" });
check("antwoordt", uit.status === 200, JSON.stringify(uit));
check("de geboekte stand wint", uit.lijf.saldo === 1770.25 && uit.lijf.soort === "CLBD", JSON.stringify(uit.lijf));
check("met de dag", uit.lijf.datum === "2026-12-10");
check("bij de goede rekening gevraagd", gevraagd.some(u => u.includes("/accounts/a/balances")));

standen = [stand("OTHR", 5), stand("ITAV", 12)];
uit = await vraag("/saldo", { sessie: "s1", rekening: "a" });
check("zonder geboekte: de beste die er is", uit.lijf.saldo === 12, JSON.stringify(uit.lijf));

standen = [stand("CLBD", -45.5)];
uit = await vraag("/saldo", { sessie: "s1", rekening: "a" });
check("rood staan blijft negatief", uit.lijf.saldo === -45.5);

standen = [];
uit = await vraag("/saldo", { sessie: "s1", rekening: "a" });
check("geen standen: null, geen fout", uit.status === 200 && uit.lijf.saldo === null, JSON.stringify(uit));

uit = await vraag("/saldo", { sessie: "s1", rekening: "../x" });
check("een rare rekening wordt geweigerd", uit.status === 400, String(uit.status));

console.log("\nSoort rekening:");
uit = await vraag("/rekeningen", { sessie: "s1" });
const soort = Object.fromEntries(uit.lijf.rekeningen.map(r => [r.id, r.soort]));
check("CACC is een betaalrekening", soort.a === "betaal");
check("SVGS is een spaarrekening", soort.b === "spaar");
check("iets anders: onbekend", soort.c === "", JSON.stringify(soort));

console.log(`\n${goed} goed, ${mis} mis`);
process.exit(mis ? 1 : 0);
