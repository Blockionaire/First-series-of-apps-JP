/* =====================================================================
   GELDZAKEN — geld dat tussen je eigen rekeningen gaat
   =====================================================================
   Je bank kent alleen "eraf" en "erbij". Een verhuizing van je betaal-
   naar je spaarrekening werd daardoor een uitgave én een inkomst: je
   inkomen leek groter dan je salaris, je uitgaven hoger, en wat je
   spaarde was nergens te zien.

   Deze proef legt vast hoe de herkenning hoort te werken, zonder
   browser: het is rekenwerk.

   Draaien:  node test/overboeking.mjs   (vanuit de map geldzaken)
   ===================================================================== */

import { herkenVerhuizingen, verhuizingBestaatAl, vermoedelijkeVerhuizingen,
         soortVerhuizing, eigenRekeningen, voegSamen } from "../js/overboeking.js";

let goed = 0, mis = 0;
const check = (naam, ok, extra = "") => {
  if (ok) { goed++; console.log(`  ok   ${naam}`); }
  else { mis++; console.log(`  MIS  ${naam}${extra ? " — " + extra : ""}`); }
};

const BETAAL = "NL12RABO0111111111";
const SPAAR  = "NL34RABO0222222222";
const PARTNER = "NL99INGB0333333333";

const rekeningen = [
  { id: "betaal", naam: "Betaal", soort: "betaal", iban: BETAAL },
  { id: "spaar",  naam: "Spaar",  soort: "spaar",  iban: "nl34 rabo 0222 2222 22" },  // anders geschreven
];

console.log("\nWelke rekeningen zijn van jou:");
const eigen = eigenRekeningen(rekeningen, []);
check("betaal herkend", eigen.get(BETAAL) === "betaal");
check("spaar herkend, ook met spaties en kleine letters", eigen.get(SPAAR) === "spaar");
const metGevolgd = eigenRekeningen([{ id: "x", soort: "betaal", iban: "" }],
  [{ id: "eb", iban: BETAAL, appRekening: "x" }]);
check("een gevolgde rekening telt ook, zonder IBAN in je boekhouding", metGevolgd.get(BETAAL) === "x");

console.log("\nWat voor verhuizing:");
check("naar spaar is sparen", soortVerhuizing("betaal", "spaar", rekeningen) === "sparen");
check("van spaar is opname", soortVerhuizing("spaar", "betaal", rekeningen) === "opname");
check("tussen twee betaalrekeningen is overboeking",
  soortVerhuizing("betaal", "b2", [...rekeningen, { id: "b2", soort: "betaal" }]) === "overboeking");

console.log("\nEén rekening gevolgd — alleen de afschrijving komt binnen:");
let rijen = herkenVerhuizingen([
  { soort: "uitgave", bedrag: 200, datum: "2026-12-01", iban: SPAAR, appRekening: "betaal" },
], { rekeningen });
check("het is een verhuizing", !!rijen[0].verhuizing);
check("van betaal naar spaar", rijen[0].verhuizing?.van === "betaal" && rijen[0].verhuizing?.naar === "spaar");
check("en het heet sparen", rijen[0].verhuizing?.soort === "sparen");
check("geen spiegel", !rijen[0].spiegel);

console.log("\nBeide gevolgd — de verhuizing komt twee keer binnen:");
rijen = herkenVerhuizingen([
  { soort: "uitgave", bedrag: 200, datum: "2026-12-01", iban: SPAAR,  appRekening: "betaal", ref: "a" },
  { soort: "inkomst", bedrag: 200, datum: "2026-12-02", iban: BETAAL, appRekening: "spaar",  ref: "b" },
], { rekeningen });
check("allebei herkend", rijen.every(r => r.verhuizing));
check("allebei van betaal naar spaar", rijen.every(r => r.verhuizing.van === "betaal" && r.verhuizing.naar === "spaar"));
check("de bijschrijving is de spiegel", !rijen[0].spiegel && rijen[1].spiegel === true);

console.log("\nGeen valse koppelingen:");
rijen = herkenVerhuizingen([
  { soort: "uitgave", bedrag: 200, datum: "2026-12-01", iban: SPAAR,  appRekening: "betaal" },
  { soort: "inkomst", bedrag: 150, datum: "2026-12-01", iban: BETAAL, appRekening: "spaar" },
], { rekeningen });
check("ander bedrag: geen spiegel", !rijen[1].spiegel);

rijen = herkenVerhuizingen([
  { soort: "uitgave", bedrag: 200, datum: "2026-12-01", iban: SPAAR,  appRekening: "betaal" },
  { soort: "inkomst", bedrag: 200, datum: "2026-12-20", iban: BETAAL, appRekening: "spaar" },
], { rekeningen });
check("drie weken later: geen spiegel", !rijen[1].spiegel);

rijen = herkenVerhuizingen([
  { soort: "uitgave", bedrag: 200, datum: "2026-12-01", iban: SPAAR, appRekening: "betaal" },
  { soort: "uitgave", bedrag: 200, datum: "2026-12-01", iban: SPAAR, appRekening: "betaal" },
  { soort: "inkomst", bedrag: 200, datum: "2026-12-01", iban: BETAAL, appRekening: "spaar" },
], { rekeningen });
check("twee keer 200 gestort, één keer gezien aan de overkant: één spiegel",
  rijen.filter(r => r.spiegel).length === 1);

rijen = herkenVerhuizingen([
  { soort: "uitgave", bedrag: 50, datum: "2026-12-01", iban: PARTNER, appRekening: "betaal" },
  { soort: "uitgave", bedrag: 30, datum: "2026-12-01", iban: "",      appRekening: "betaal" },
  { soort: "inkomst", bedrag: 2800, datum: "2026-12-01", iban: "NL00WERK0000000000", appRekening: "betaal" },
], { rekeningen });
check("naar iemand anders blijft een uitgave", !rijen[0].verhuizing);
check("zonder IBAN blijft het wat het was", !rijen[1].verhuizing);
check("je salaris blijft inkomen", !rijen[2].verhuizing);

rijen = herkenVerhuizingen([
  { soort: "uitgave", bedrag: 20, datum: "2026-12-01", iban: BETAAL, appRekening: "betaal" },
], { rekeningen });
check("naar dezelfde rekening is geen verhuizing", !rijen[0].verhuizing);

console.log("\nDe andere kant kwam vorige keer al binnen:");
const al = [{ soort: "sparen", rekening: "betaal", naarRekening: "spaar", bedrag: 200, datum: "2026-12-01" }];
check("zelfde verhuizing, dag later: staat er al",
  verhuizingBestaatAl({ soort: "sparen", rekening: "betaal", naarRekening: "spaar", bedrag: 200, datum: "2026-12-02" }, al));
check("ander bedrag: nieuw",
  !verhuizingBestaatAl({ soort: "sparen", rekening: "betaal", naarRekening: "spaar", bedrag: 210, datum: "2026-12-02" }, al));
check("een gewone uitgave valt hier buiten",
  !verhuizingBestaatAl({ soort: "uitgave", rekening: "betaal", bedrag: 200, datum: "2026-12-01" }, al));

console.log("\nWat er al verkeerd in staat:");
const oud = [
  { id: "1", soort: "uitgave", rekening: "betaal", bedrag: 200, datum: "2026-11-20" },
  { id: "2", soort: "inkomst", rekening: "spaar",  bedrag: 200, datum: "2026-11-21" },
  { id: "3", soort: "uitgave", rekening: "betaal", bedrag: 45,  datum: "2026-11-22" },
  { id: "4", soort: "inkomst", rekening: "betaal", bedrag: 2800, datum: "2026-11-25" },
];
const paren = vermoedelijkeVerhuizingen(oud, rekeningen);
check("het paar wordt gevonden", paren.length === 1 && paren[0].af.id === "1" && paren[0].bij.id === "2");
check("als sparen", paren[0]?.soort === "sparen");
check("en de rest blijft buiten schot", paren.length === 1);
check("een inkomst op dezelfde rekening is geen paar",
  vermoedelijkeVerhuizingen([oud[2], { id: "5", soort: "inkomst", rekening: "betaal", bedrag: 45, datum: "2026-11-22" }], rekeningen).length === 0);

const metPartner = [
  { id: "6", soort: "uitgave", rekening: "betaal", bedrag: 75, datum: "2026-11-23", tegenIban: PARTNER },
  { id: "7", soort: "inkomst", rekening: "spaar",  bedrag: 75, datum: "2026-11-23" },
];
check("naar iemand anders (bekende IBAN) is geen verhuizing",
  vermoedelijkeVerhuizingen(metPartner, rekeningen).length === 0);
check("naar je eigen spaar (bekende IBAN) wel",
  vermoedelijkeVerhuizingen([{ ...metPartner[0], tegenIban: SPAAR }, metPartner[1]], rekeningen).length === 1);
check("wat je afwees komt niet terug",
  vermoedelijkeVerhuizingen([{ ...oud[0], geenVerhuizing: true }, oud[1]], rekeningen).length === 0);

console.log("\nSamenvoegen:");
const samen = voegSamen({ ...paren[0], af: { ...oud[0], bankRef: "A1", categorie: "cat-x" },
                                       bij: { ...oud[1], bankRef: "B1" } });
check("één boeking van betaal naar spaar", samen.rekening === "betaal" && samen.naarRekening === "spaar" && samen.soort === "sparen");
check("houdt id en kenmerk van de afschrijving", samen.id === "1" && samen.bankRef === "A1");
check("onthoudt het kenmerk van de bijschrijving", samen.spiegelRef === "B1");
check("zonder categorie", samen.categorie === "" && samen.potje === "");

console.log("\nKenmerk van de spiegel:");
const ronde = herkenVerhuizingen([
  { ref: "X1", soort: "uitgave", bedrag: 50, datum: "2026-12-01", iban: SPAAR, appRekening: "betaal" },
  { ref: "X2", soort: "inkomst", bedrag: 50, datum: "2026-12-01", iban: BETAAL, appRekening: "spaar" },
], { rekeningen });
check("afschrijving draagt het kenmerk van de bijschrijving", ronde[0].spiegelRef === "X2" && ronde[1].spiegel);

console.log(`\n${goed} goed, ${mis} mis`);
process.exit(mis ? 1 : 0);
