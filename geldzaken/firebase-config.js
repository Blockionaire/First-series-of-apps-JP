/* =====================================================================
   GELDZAKEN — instellingen
   =====================================================================
   Zolang `firebase` op null staat werkt de app volledig, maar kun je
   geen huishouden delen. Met een Firebase-project erin kan iedereen die
   deze app gebruikt zijn eigen huishouden maken onder ⚙️ → Samen
   bijhouden. Wie dat niet doet merkt er niets van.

   Zo zet je het aan (uitgebreider in README.md):

     1. Maak op console.firebase.google.com een gratis project.
     2. Voeg een web-app toe (het </> icoontje) en plak het
        firebaseConfig-blok hieronder in plaats van `null`.
     3. Zet Authentication → Sign-in method → E-mail/wachtwoord aan.
     4. Maak een Firestore-database en plak daar firestore.rules in.

   De sleutel hoort openbaar te zijn bij een web-app; hij is geen
   wachtwoord. Wat de gegevens beschermt zijn de regels in
   firestore.rules en de versleuteling in js/kluis.js. Ook de eigenaar
   van het project kan niemands cijfers lezen.
   ===================================================================== */

window.GELDZAKEN_CONFIG = {

  firebase: null,

  /* Voorbeeld van hoe het eruitziet als je het invult:

  firebase: {
    apiKey: "AIza…",
    authDomain: "mijn-geldzaken.firebaseapp.com",
    projectId: "mijn-geldzaken",
    storageBucket: "mijn-geldzaken.firebasestorage.app",
    messagingSenderId: "123456789012",
    appId: "1:123456789012:web:abcdef1234567890"
  },

  */

  /* Meelezen met een andere app
     ---------------------------------------------------------------
     De boodschappenapp van het huisje bewaart zijn bonnen in Firestore.
     Geldzaken kan die meelezen, zodat je ziet wat er deze maand aan
     boodschappen is uitgegeven zonder het over te tikken.

     Dit is een aparte verbinding naast die van je financiën: er wordt
     alleen gelezen, nooit geschreven, en er komen geen boekingen bij.
     Aanzetten doe je in de app onder ⚙️ → Koppelingen.

     Gebruik je een ander project of een andere ruimte voor de
     boodschappen? Pas het dan hieronder aan. */
  koppelingen: {
    boodschappen: {
      naam: "Boodschappen",
      link: "../boodschappen/",
      ruimte: "ovs",
      firebase: {
        apiKey: "AIzaSyB_ekiYsV6RG7YsIK8kVXtghZNu7obHC4g",
        authDomain: "geheime-dienst.firebaseapp.com",
        projectId: "geheime-dienst",
        storageBucket: "geheime-dienst.firebasestorage.app",
        messagingSenderId: "996478249104",
        appId: "1:996478249104:web:205651eb2e539b0cdd5015"
      },
    },
  },
};
