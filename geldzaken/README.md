# Geldzaken

Een huishoudboekje dat aanvoelt als een app: wat komt er binnen, wat gaat eruit,
wat staat er in de potjes, en hoeveel kun je deze maand nog uitgeven.

Werkt op je telefoon, tablet en laptop. Geen abonnement, geen bank die meekijkt,
geen build-stap — het is een map met bestanden die je in een browser opent.

Met een (gratis) Firebase-project erachter kan iedereen die de app gebruikt een
**huishouden** maken en dat op meer telefoons bijhouden. Wie dat niet doet merkt er
niets van: geen account, geen inlogscherm. Wat de telefoon uit gaat is versleuteld,
ook voor wie het Firebase-project beheert.

---

## Twee manieren van bijhouden

De app kan meebewegen met hoe precies je wilt zijn. Je kiest onder ⚙️, en je kunt
altijd wisselen zonder iets kwijt te raken.

### Op hoofdlijnen (standaard)

Je houdt je **inkomen** bij en verdeelt dat over **potjes**. Losse uitgaven hoef je
niet te boeken: de hypotheek is gewoon een stuk van de taart, want die gaat er toch
elke maand af.

- **Overzicht** — je inkomen groot bovenaan, daaronder een cirkeldiagram met de
  verdeling. Elk potje een stuk, en wat je niet hebt verdeeld blijft grijs. Tik op een
  schijf (of op zijn regel) en hij komt eruit: het midden van de cirkel vertelt dan om
  welk potje het gaat en welk deel van je inkomen dat is. Nog een tik en hij zakt terug.
- **Spaardoelen op je overzicht** — de doelen die nog lopen staan er compact onder, met
  hun voortgang en wat er per maand bij moet.
- **Verdelen** — alle potjes onder elkaar met een bedrag erachter. Bovenin staat
  live wat er nog te verdelen is, dus je hoeft nooit zelf te rekenen. Is er iets
  over, dan zet je dat met één knop in een potje.
- **Drie soorten potjes**, want je wilt per soort iets anders weten:

  | | |
  |---|---|
  | **Vaste last** | Hypotheek, energie, verzekering. Gaat er elke maand af, verder niets bij te houden. Geen saldo. |
  | **Vrij te besteden** | Boodschappen, uitgaan. Bedoeld om op te maken. Boek je wel eens iets, dan zie je wat er déze maand nog over is. |
  | **Sparen** | Vakantie, buffer, onderhoud. Dit bouwt op; het saldo blijft staan. |

- **Een potje kan uit onderdelen bestaan** — "Vaste lasten € 500" zegt weinig; open je
  het potje, dan zie je waar die 500 uit is opgebouwd: hypotheek 300, energie 120,
  verzekeringen 80, met een balkje en het aandeel per onderdeel. Het maandbedrag van
  het potje ís die som, dus je vult nooit twee getallen in die uit elkaar kunnen lopen.
  Op het overzicht verschijnt de opbouw zodra je de schijf van dat potje aantikt.

- **Per maand eruit** — open een potje en je ziet onder elkaar wat er de afgelopen
  maanden werkelijk uitging, met een streepje in de balk waar je maandbedrag zit:
  boven het streepje was het duurder dan bedoeld. Tik een maand aan en hij klapt open
  met de uitsplitsing — bij het gekoppelde potje Boodschappen per winkel, want dat
  weet de boodschappenapp.

- **Inkomen** — salaris, toeslagen, het inkomen van je partner. Eén keer instellen,
  daarna rekent de app er elke maand mee. Een bonus of teruggave boek je los.
- **Cijfers** — hoe je maanden zich tot elkaar verhouden.

### Alles bijhouden

Wil je wél elke boeking invoeren, dan zet je de andere modus aan. Daarmee komen
erbij:

- **Boekingen** — uitgaven, inkomsten, sparen en overboekingen, met zoeken en
  filteren. De categorie wordt geraden uit de omschrijving en de app onthoudt je
  correcties.
- **Startscherm met "nog te besteden"** — inclusief prognose op je uitgeeftempo en
  waarschuwingen bij budgetten die vollopen.
- **Vaste lasten** als aparte posten (per maand, kwartaal, half jaar of jaar), met
  herkenning van boekingen die erbij horen en een maandbedrag voor de
  jaarrekeningen.
- **Budgetten per categorie**.

### In allebei

- **Bankbestand inlezen** — CSV of CAMT (camt.053, het XML-bestand dat elke bank
  aanbiedt). CSV van ING, Rabobank, ABN AMRO en bunq wordt vanzelf herkend; een
  andere bank koppel je zelf in drie klikken. Boekingen die je al hebt staan
  worden herkend en uitgevinkt, dus niets komt dubbel binnen. Op hoofdlijnen hang
  je elke uitgave meteen aan een potje — bij een potje *vrij te besteden* zie je
  daarna precies wat er deze maand nog over is.
- **Je bank rechtstreeks uitlezen** — in plaats van elke maand een bestand downloaden
  kan Geldzaken je afschrift zelf ophalen, via Enable Banking (Rabobank, ING, ABN AMRO
  en zo'n 2500 andere Europese banken). Daar hoort een klein dienstje bij dat je zelf
  neerzet, want de sleutel die je bank daarvoor wil hoort niet in een openbare app:
  zie [`bank/README.md`](bank/README.md). Dat dienstje bewaart niets, kan geen
  betalingen doen en praat alleen met jouw app. Wat binnenkomt gaat eerst door
  hetzelfde nakijkscherm als een CSV, en elke boeking draagt het kenmerk van de bank
  zelf, dus dubbel binnenhalen kan niet.
- **Meelezen met de boodschappenapp** — zet je onder ⚙️ → Koppelingen aan. Geldzaken
  leest dan live mee met de bonnen uit de boodschappenapp van het huisje en laat zien
  wat er deze maand is afgerekend. Hang het aan je potje Boodschappen en je ziet
  meteen wat er nog over is. Er wordt alleen gelezen: er komen geen boekingen bij, dus
  er telt ook niets dubbel als je daarnaast je bankafschrift inleest.
- **Gepland tegenover besteed** — op de Cijfers-tab staat per potje wat je ervoor had
  gezet naast wat er werkelijk uitging, met de overschrijdingen eruit gelicht. Wat aan
  geen enkel potje hangt krijgt een eigen regel, zodat een bankafschrift vol
  ongesorteerde boekingen niet stilletjes verdwijnt.
- **De app leert van je correcties** — zet je een boeking onder een ander potje of een
  andere categorie, dan onthoudt hij dat en staat dezelfde winkel de volgende keer
  vanzelf goed. Bij een boeking van de bank leert hij op de tegenpartij, want die naam
  is schoner dan de omschrijving.
- **Vragen stellen** (💬 rechtsboven) — "hoeveel gaf ik uit aan boodschappen", "wat is er
  nog over", "ga ik over mijn budget". De app rekent het antwoord uit op je eigen
  apparaat: direct, gratis, offline, en er verlaat niets je telefoon. Wie vrijer wil
  kunnen vragen kan Claude aanzetten via zijn eigen dienst; dan gaat er een samenvatting
  in cijfers mee, geen losse boekingen. Zie [`bank/README.md`](bank/README.md).
- **Spaardoelen** met streefbedrag en datum: wat moet er per maand bij, en lig je
  op schema?
- **Rekeningen en vermogen** — bij elke rekening vul je in wat er al op stond. Klopt een
  saldo niet, tik dan op het bedrag: het verschil gaat in het startbedrag, of wordt een
  correctieboeking als je dat liever terugziet.
- **Waarschuwingen per soort uit te zetten** onder ⚙️, voor elk apparaat apart.
- **Privacyknop**: één tik en alle bedragen worden ••••.
- Meerdere personen, back-up als één bestand, CSV-export.
- Werkt volledig offline en is te installeren op je beginscherm.

---

## Beginnen

Open `index.html` in een browser, of zet de map online (GitHub Pages werkt
prima). Je kunt meteen boeken; er staat al een set categorieën klaar.

Op de telefoon: open de app in Safari of Chrome en kies **Zet op beginscherm**.
Daarna opent hij zonder browserbalk en werkt hij ook zonder internet.

Zo staat alles alleen op dít apparaat. Wil je het met iemand delen, lees dan verder.

---

## Samen bijhouden

### Zo werkt het

1. Onder ⚙️ → **Samen bijhouden** tik je op *Huishouden maken* en maak je een account.
   Wat je al had ingevuld gaat mee.
2. Je krijgt een QR-code en een link. Je partner opent die, maakt een eigen account en
   vraagt toegang.
3. Jij ziet de aanvraag op je startscherm, met naam en e-mailadres, en laat diegene toe.
   Vanaf dat moment zien en wijzigen jullie dezelfde boekhouding.

Op de iPhone weten Safari en de app op je beginscherm niets van elkaar. Kopieer daar de
code uit de uitnodiging en plak hem in de app zelf; het scherm legt dat uit.

| Rol | |
|---|---|
| **Kijker** | Ziet alles, verandert niets. |
| **Bewerker** | Mag boekingen, potjes en vaste lasten aanpassen. Kies dit voor je partner. |
| **Beheerder** | Mag dat ook, en mag anderen toelaten, pauzeren en verwijderen. |

Goed om te weten:

- **De bankkoppeling blijft op je eigen telefoon.** Wat je inleest deel je wel. Lezen
  jullie allebei dezelfde gezamenlijke rekening in, dan herkent de app wat er al staat
  aan het kenmerk van de bank.
- **Zonder bereik werk je gewoon door.** Wijzigingen wachten op je telefoon, ook als je
  de app afsluit. Pasten jullie hetzelfde aan, dan telt de laatste wijziging.
- **Donker of licht, bedragen verbergen en op hoofdlijnen of alles** kiest ieder zelf.
- **Bewaar de code van je huishouden.** Alleen daarmee zijn jullie cijfers te openen.
  Raken alle telefoons én de code kwijt, dan kan niemand ze terughalen.
- **Iemand verwijderen** stopt de toegang meteen. Wat al op die telefoon stond blijft
  daar staan.

### Wat de beheerder van de database kan zien

Wel: e-mailadressen, namen, wie bij elkaar horen, en hoeveel onderdelen er zijn en
wanneer ze veranderden. Niet: bedragen, omschrijvingen, potjes, rekeningen, of zelfs maar
wat voor soort onderdeel het is. De sleutel zit in de code van het huishouden, en die
komt niet in de database. In de link staat hij achter het `#`, en dat deel stuurt een
browser niet naar de server.

Wel telt ook hier: wie de bestanden van de app zelf kan aanpassen, kan de app iets
anders laten doen. Je vertrouwt dus wie hem online zet.

### Aanzetten, eenmalig een kwartiertje

> **Neem een nieuw Firebase-project, ook als je er al een hebt.** De regels uit stap 5
> vervangen álle regels van dat project. Draait er een andere app in, de
> boodschappenapp bijvoorbeeld, dan valt die er meteen uit.

1. Ga naar [console.firebase.google.com](https://console.firebase.google.com) en maak
   een nieuw project (Google Analytics mag uit). Het gratis Spark-abonnement is genoeg.
2. Klik op het `</>`-icoontje om een web-app toe te voegen en kopieer het
   `firebaseConfig`-blok.
3. Ga naar **Authentication → Sign-in method** en zet **E-mail/wachtwoord** aan.
4. Ga naar **Firestore Database → Create database**. Kies een locatie in Europa
   (bijvoorbeeld `eur3`) en **production mode**.
5. Open **Firestore Database → Rules**, plak daar de hele inhoud van `firestore.rules`
   en klik op **Publish**. Er hoeft niets in te worden ingevuld.
6. Zet het blok uit stap 2 in `firebase-config.js` op de plek van `firebase: null`.

De sleutel in dat blok hoort openbaar te zijn bij een web-app en is geen wachtwoord. Wat
telt zijn de regels uit stap 5: wie niet is toegelaten kan niets lezen, ook niet als
diegene de app openbreekt of de database rechtstreeks aanroept.

---

## Technisch

- Eén map met losse bestanden, **geen build-stap en geen npm**. Openen in een
  browser en klaar.
- **ES-modules**, geen frameworks en geen externe bibliotheken. De grafieken zijn
  inline SVG.
- **IndexedDB** voor de opslag, niet localStorage: een paar jaar boekingen zijn
  zo tienduizenden regels, en localStorage blokkeert bovendien de pagina bij elk
  schrijfje.
- **Firestore** is een versleutelde kopie bovenop de lokale opslag, geen vervanging, en
  wordt pas geladen als je een huishouden hebt. Elk onderdeel gaat apart op slot
  (AES-GCM, in `js/kluis.js`). Bij het samenvoegen wint de versie met de laatste wijzigingstijd; verwijderen gaat via
  een grafsteen, zodat een ander apparaat een gewiste boeking niet terugzet.
- Alle afgeleide cijfers staan in `js/bereken.js`, op één plek — anders telt het
  startscherm net iets anders op dan het cijferscherm.
- De **service worker** haalt eerst het netwerk op en valt terug op de cache. Zo
  krijg je altijd de nieuwste versie zodra je online bent, en werkt de app
  volledig door als je dat niet bent.
- **Hosting:** GitHub Pages, direct vanuit deze repository.

### Bestanden

```
index.html              de schil
firebase-config.js      jouw instellingen (zonder Firebase: alleen lokaal)
firestore.rules         de beveiliging — hoort in de Firebase Console
manifest.json           voor het installeren op je beginscherm
sw.js                   offline en installeerbaar
css/app.css             alle vormgeving, twee thema's
js/app.js               router en tabbalk
js/store.js             alle gegevens en alle wijzigingen
js/bereken.js           alle afgeleide cijfers
js/db.js                IndexedDB
js/sync.js              inloggen, huishouden en Firestore
js/kluis.js             versleuteling en de huishoudcode
js/qr.js                de QR-code van de uitnodiging, op je eigen telefoon gemaakt
js/views/huishouden.js  het scherm Samen bijhouden
js/koppeling.js         meelezen met de boodschappenapp (Firestore REST)
js/bank.js              je bank uitlezen — praat met bank/worker.js
js/vraag.js             vragen over je cijfers beantwoorden, op je apparaat
js/views/vragen.js      het gespreksvenster
test/vragen.html        testpagina: doen alle vraagvormen het nog?
test/vragen.js          de testvragen zelf — hier zet je er een bij
test/regels.mjs         de toegangsregels, tegen de emulator van Firebase
test/huishouden.mjs     een huishouden op twee telefoons, van begin tot eind
bank/worker.js          het dienstje dat de sleutel bewaart (Cloudflare)
bank/README.md          hoe je dat opzet
js/util.js              opmaak, maanden, dialogen, grafiekjes
js/data/standaard.js    categorieën, potjesvoorstellen, bankprofielen
js/views/overzicht.js   de taart: inkomen en verdeling
js/views/verdelen.js    inkomen over potjes verdelen
js/views/inkomen.js     waar je geld vandaan komt
js/views/*.js           de overige schermen
```

### Hoe een boeking op je rekeningen werkt

```
inkomst      erbij op `rekening`
uitgave      eraf van `rekening`
overboeking  eraf van `rekening`, erbij op `naarRekening`
sparen       hetzelfde, én het potje of doel groeit
opname       hetzelfde, én het potje of doel slinkt
```

Potjes zijn geen aparte bankrekening maar een afspraak met jezelf: het geld staat
gewoon op je betaal- of spaarrekening. Daarom verandert een storting in een potje
zonder tegenrekening je vermogen niet — alleen je bestemming.

---

## Veelgestelde vragen

**De telefoons laten iets anders zien.**
Kijk onder ⚙️ → Samen bijhouden bij *Gelijk houden*. Staat er dat wijzigingen wachten op
verbinding, dan lost dat zichzelf op. Anders legt *Alles nalopen* alles nog eens naast
elkaar.

**Ik heb een nieuwe telefoon.**
Kies daar *Ik heb een uitnodiging*, vul de code van je huishouden in en log in met je
eigen account. Je bent meteen weer binnen.

**Kan ik twee huishoudens uit elkaar houden?**
Ja, ieder huishouden heeft een eigen code en ziet niets van de andere. Per apparaat kun
je er bij één tegelijk horen.

**Wat gebeurt er met een uitgave uit een potje?**
Die telt gewoon mee in je categorieën en in het jaartotaal, maar niet in de
losse uitgaven van deze maand — dat geld was al gereserveerd.

**Welke bankbestanden kan ik uploaden?**
CSV en CAMT (camt.053). Bij CSV herkent de app ING, Rabobank, ABN AMRO en bunq aan
hun kolomnamen; kent hij jouw bank niet, dan wijs je zelf aan welke kolom de datum,
het bedrag en de omschrijving is. CAMT is XML en heeft niets nodig: daar staan
datum, bedrag, tegenpartij en omschrijving met naam en toenaam in, en een
verzamelboeking wordt netjes uit elkaar gehaald. MT940 wordt (nog) niet gelezen.

**Hoe werkt het meelezen met de boodschappenapp?**
Die app bewaart zijn bonnen in Firestore (collectie `ovs_bonnen` in het project
`geheime-dienst`). Geldzaken haalt die op met een gewone `fetch` naar de REST-kant van
Firestore — geen Firebase-SDK, dus niets extra's te laden en het werkt ook op netwerken
waar dat adres dicht staat. Bij het openen van de app, zodra je terugkomt, en verder elke
vijf minuten. Je hoeft er niets voor in te stellen: aanzetten onder ⚙️ → Koppelingen is
genoeg, en dit staat helemaal los van of Geldzaken zelf een cloud heeft. Het bedrag
verschijnt op je overzicht en gaat af van het potje dat je eraan hangt, maar het wordt
géén boeking in Geldzaken — dat is precies waarom er niets dubbel kan tellen. Wil je een
andere app of een andere ruimte meelezen, dan pas je het blok `koppelingen` in
`firebase-config.js` aan.

**Waarom staat mijn hypotheekpotje altijd op nul?**
Dat klopt: een potje van het soort *vaste last* houdt geen saldo bij. Het bedrag
gaat er elke maand af en telt mee in je verdeling, meer valt er niet over te
zeggen. Wil je het toch volgen, zet het potje dan op *sparen* of *vrij te
besteden*.

**Begrijpt de vraagbalk mijn vraag niet?**
Open `test/vragen.html` in je browser. Daar staan alle vraagvormen die de app kent, met
een vinkje of ze het nog doen. Onderaan kun je je eigen vraag intikken: je ziet dan welke
herkenner hem oppakt, en krijgt een regel die je in `test/vragen.js` kunt plakken zodat
hij voortaan meegetest wordt. Een nieuwe vraagvorm maken is één item in de lijst
`HERKENNERS` in `js/vraag.js`.

**Ik zie een oude versie van de app.**
Dat hoort niet meer te gebeuren. Staat de app op je beginscherm, dan sluit je hem
nooit echt af, en dan bleef de oude versie draaien tot de browser toevallig besloot
opnieuw te kijken. De app vraagt nu bij elke start én zodra je terugkomt of er een
nieuwe versie klaarstaat, en ververst dan één keer vanzelf. Zit je toch vast: sluit
de app helemaal af en open hem opnieuw. Op de iPhone veeg je hem daarvoor weg uit
de appwisselaar.

**Ik heb per ongeluk alles gewist.**
Als je een back-up hebt (⚙️ → Back-up downloaden) zet je die terug met
*Terugzetten*. Let op: in een huishouden wis je voor iedereen, en zet je ook voor
iedereen terug.
