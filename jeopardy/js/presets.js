import { createEmptyBoard, normalizeState } from './state.js';

export const PRESET_LIST = [
  {
    id: 'physik-sek1',
    label: 'Physik Sek I — Energie, Kraft & Wärme',
    badge: 'Physik',
    description: '5×5-Brett zu Mechanik, Wärmelehre, Elektrizität, Optik und Alltagsmythen inkl. schwerer Finalfrage.',
    build() {
      return normalizeState({
        title: 'Physik Sek I — Energie, Kraft & Wärme',
        teams: [
          { id: 't1', name: 'Tischgruppe 1', color: '#38bdf8', score: 0 },
          { id: 't2', name: 'Tischgruppe 2', color: '#f59e0b', score: 0 },
          { id: 't3', name: 'Tischgruppe 3', color: '#34d399', score: 0 },
          { id: 't4', name: 'Tischgruppe 4', color: '#a78bfa', score: 0 },
        ],
        categories: [
          {
            id: 'c1',
            title: 'Kräfte & Bewegung',
            questions: [
              { points: 100, prompt: 'In welcher SI-Einheit wird die Kraft gemessen?', answer: 'Newton (N).' },
              { points: 200, prompt: 'Ein Fahrradfahrer fährt 18 km in 30 Minuten. Wie groß ist seine Durchschnittsgeschwindigkeit in km/h?', answer: '36 km/h (18 km / 0,5 h).' },
              { points: 300, prompt: 'Worin unterscheiden sich Masse (kg) und Gewichtskraft (N) auf dem Mond?', answer: 'Die Masse bleibt gleich, die Gewichtskraft ist nur etwa ein Sechstel so groß.' },
              { points: 400, prompt: 'Eine Kiste wird mit 40 N nach rechts und gleichzeitig mit 25 N nach links gezogen. Wie groß ist die resultierende Kraft und in welche Richtung wirkt sie?', answer: '15 N nach rechts.' },
              { points: 500, prompt: 'Warum drückt man einen schweren Schrank leichter über Fliesen als über Teppich, obwohl seine Gewichtskraft gleich bleibt?', answer: 'Die Gleitreibungszahl μ ist auf Fliesen deutlich kleiner als auf Teppich (F_R = μ · F_N).' },
            ],
          },
          {
            id: 'c2',
            title: 'Wärme & Teilchen',
            questions: [
              { points: 100, prompt: 'Wie heißt der Übergang vom festen direkt in den gasförmigen Zustand (z. B. bei Trockeneis)?', answer: 'Sublimation.' },
              { points: 200, prompt: 'Welcher Temperatur in Kelvin entsprechen 0 °C (auf eine ganze Zahl gerundet)?', answer: '273 K (genau: 273,15 K).' },
              { points: 300, prompt: 'Warum sind zwischen Eisenbahnschienen oder auf Brücken kleine Dehnungsfugen eingebaut?', answer: 'Metalle dehnen sich bei Erwärmung aus (Wärmeausdehnung); ohne Fugen würden sich die Schienen verziehen.' },
              { points: 400, prompt: 'Was passiert auf Teilchenebene mit der Eigengröße und der Bewegung der Wassermoleküle, wenn Wasser von 20 °C auf 80 °C erwärmt wird?', answer: 'Die Moleküle bewegen sich schneller (höhere mittlere kinetische Energie), ihre Eigengröße und Anzahl bleiben unverändert.' },
              { points: 500, prompt: 'Warum schwimmt Eis auf flüssigem Wasser, obwohl fast alle anderen Feststoffe in ihrer eigenen Schmelze sinken?', answer: 'Dichteanomalie des Wassers: Im offenen Eis-Kristallgitter (Wasserstoffbrücken) brauchen die Moleküle mehr Platz, daher hat Eis eine geringere Dichte als flüssiges Wasser (größte Dichte bei 4 °C).' },
            ],
          },
          {
            id: 'c3',
            title: 'Strom & Magnete',
            questions: [
              { points: 100, prompt: 'Nenne zwei Metalle, die von einem Permanentmagneten stark angezogen werden.', answer: 'Eisen, Nickel, Kobalt (ferromagnetische Stoffe).' },
              { points: 200, prompt: 'Wie unterscheiden sich Reihen- und Parallelschaltung bei zwei gleichen Lampen, wenn eine Lampe herausgedreht wird?', answer: 'In der Reihenschaltung erlischt auch die zweite Lampe; in der Parallelschaltung leuchtet die zweite weiter.' },
              { points: 300, prompt: 'Welche Spannung liegt an einem Widerstand von 20 Ω an, wenn ein Strom von 0,5 A hindurchfließt?', answer: 'U = R · I = 20 Ω · 0,5 A = 10 V.' },
              { points: 400, prompt: 'Warum sind dicke Kupferleitungen für hohe Stromstärken besser geeignet als dünne Drähte?', answer: 'Größerer Querschnitt bedeutet kleineren elektrischen Widerstand – weniger unerwünschte Erwärmung.' },
              { points: 500, prompt: 'Ein Transformator hat primär 200 Windungen (230 V) und sekundär 20 Windungen. Welche Spannung liegt idealisiert sekundär an?', answer: '23 V (U₂ / U₁ = N₂ / N₁ = 1 / 10).' },
            ],
          },
          {
            id: 'c4',
            title: 'Licht & Optik',
            questions: [
              { points: 100, prompt: 'Wie lautet das Reflexionsgesetz für Einfallswinkel α und Ausfallswinkel β?', answer: 'Einfallswinkel = Ausfallswinkel (α = β, jeweils zum Lot gemessen).' },
              { points: 200, prompt: 'Warum sieht man hinter einem undurchsichtigen Gegenstand einen scharfen Kernschatten, wenn eine punktförmige Lampe leuchtet?', answer: 'Licht breitet sich in homogenen Medien geradlinig aus.' },
              { points: 300, prompt: 'Wohin wird ein Lichtstrahl beim Übergang von Luft in Glas gebrochen: zum Lot hin oder vom Lot weg?', answer: 'Zum Lot hin (Glas ist optisch dichter als Luft, Licht wird langsamer).' },
              { points: 400, prompt: 'Welche Linsenform korrigiert Kurzsichtigkeit und warum?', answer: 'Eine Zerstreuungslinse (Konkavlinse), weil das Bild sonst vor der Netzhaut entsteht.' },
              { points: 500, prompt: 'Warum erscheint ein gerader Strohhalm im Wasserglas an der Wasseroberfläche „abgeknickt“?', answer: 'Durch Lichtbrechung an der Grenzfläche Wasser → Luft werden die Strahlen vom Lot weg gebrochen; das Gehirn verlängert sie geradlinig zurück.' },
            ],
          },
          {
            id: 'c5',
            title: 'Alltag & Mythen',
            questions: [
              { points: 100, prompt: 'Stimmt es, dass ein dicker Wollpullover selbst Wärme „produziert“?', answer: 'Nein – er isoliert durch eingeschlossene Luft und verlangsamt die Wärmeabgabe des Körpers.' },
              { points: 200, prompt: 'Warum fasst sich eine Metallklinke im selben Raum kälter an als eine Holztür?', answer: 'Metall leitet Wärme viel besser als Holz und entzieht der Hand schneller Wärme (beide haben Raumtemperatur).' },
              { points: 300, prompt: 'Warum bleibt eine Eiskunstläuferin beim Anziehen der Arme in der Pirouette nicht gleich schnell, sondern dreht schneller?', answer: 'Drehimpulserhaltung: Verringert sich der Abstand der Masse zur Drehachse (Trägheitsmoment sinkt), steigt die Drehgeschwindigkeit.' },
              { points: 400, prompt: 'Warum sinkt eine geschälte Orange im Wasser, während eine ungeschälte Orange schwimmt?', answer: 'Die Schale enthält viele luftgefüllte Poren und senkt die Gesamtdichte unter die Dichte von Wasser.' },
              { points: 500, prompt: 'Ein geschlossener Schnellkochtopf kocht Wasser bei über 100 °C. Warum gart das Essen darin schneller?', answer: 'Durch den höheren Druck im Topf steigt die Siedetemperatur des Wassers (ca. 120 °C); höhere Temperatur beschleunigt das Garen.' },
            ],
          },
        ],
        finalQuestion: {
          prompt: 'Zwei identische Eiswürfel schwimmen bis zum Schmelzen in zwei randvoll mit Wasser gefüllten Gläsern: Glas A enthält reines Süßwasser, Glas B stark salziges Meerwasser. Läuft Glas A, Glas B oder keines von beiden beim Schmelzen über? Begründe physikalisch!',
          answer: 'Glas B (Salzwasser) läuft über! In Glas A verdrängt der schwimmende Eiswürfel exakt das Volumen an Süßwasser, das seiner Masse entspricht – geschmolzen füllt er genau diese Lücke. In Glas B hat Salzwasser eine höhere Dichte als Süßwasser: Das verdrängte Salzwasservolumen ist kleiner als das spätere Schmelzwasservolumen des Süßwasser-Eiswürfels.',
        },
        tiebreaker: {
          prompt: 'Schätz-Stechen: Wie viele Kilometer legt das Licht im Vakuum in genau einer Sekunde ungefähr zurück?',
          answer: 'Rund 300.000 km (genau: 299.792,458 km/s).',
        },
      });
    },
  },
  {
    id: 'mathe-sek1',
    label: 'Mathematik — Terme, Geometrie & Logik',
    badge: 'Mathe',
    description: '5×5-Brett für Sek I mit Kopfrechnen, Gleichungen, Geometrie, Stochastik und Knobel-Finale.',
    build() {
      return normalizeState({
        title: 'Mathematik — Terme, Geometrie & Logik',
        teams: [
          { id: 't1', name: 'Tischgruppe 1', color: '#38bdf8', score: 0 },
          { id: 't2', name: 'Tischgruppe 2', color: '#f59e0b', score: 0 },
          { id: 't3', name: 'Tischgruppe 3', color: '#34d399', score: 0 },
          { id: 't4', name: 'Tischgruppe 4', color: '#a78bfa', score: 0 },
        ],
        categories: [
          {
            id: 'c1',
            title: 'Kopfrechnen & Zahlen',
            questions: [
              { points: 100, prompt: 'Berechne im Kopf: 15 % von 200 €.', answer: '30 €.' },
              { points: 200, prompt: 'Welche Zahl liegt genau in der Mitte zwischen −7 und +5?', answer: '−1.' },
              { points: 300, prompt: 'Ordne der Größe nach (kleinste zuerst): 3/4 ; 0,72 ; 78 %.', answer: '0,72 < 3/4 (0,75) < 78 % (0,78).' },
              { points: 400, prompt: 'Ein Preis steigt erst um 20 % und sinkt danach wieder um 20 %. Landet man beim Ausgangspreis?', answer: 'Nein – man landet bei 96 % (1,2 · 0,8 = 0,96).' },
              { points: 500, prompt: 'Was ist die kleinste positive ganze Zahl, die sowohl durch 6, 8 als auch 10 ohne Rest teilbar ist?', answer: '120 (kgV(6, 8, 10) = 120).' },
            ],
          },
          {
            id: 'c2',
            title: 'Terme & Gleichungen',
            questions: [
              { points: 100, prompt: 'Vereinfache: 3x + 5y − x + 2y.', answer: '2x + 7y.' },
              { points: 200, prompt: 'Löse nach x auf: 4x − 7 = 21.', answer: 'x = 7.' },
              { points: 300, prompt: 'Multipliziere aus: (x − 5)².', answer: 'x² − 10x + 25 (2. Binomische Formel).' },
              { points: 400, prompt: 'Ein Rechteck hat den Umfang 34 cm. Die lange Seite ist 3 cm länger als die kurze. Wie lang sind beide Seiten?', answer: '7 cm und 10 cm (2·(a + a + 3) = 34).' },
              { points: 500, prompt: 'Löse für welche zwei Zahlen x gilt: x² − 5x + 6 = 0.', answer: 'x₁ = 2 und x₂ = 3 (Faktorisierung: (x − 2)(x − 3) = 0).' },
            ],
          },
          {
            id: 'c3',
            title: 'Geometrie',
            questions: [
              { points: 100, prompt: 'Wie groß ist die Innenwinkelsumme in jedem Dreieck?', answer: '180°.' },
              { points: 200, prompt: 'Ein Dreieck hat die Grundseite g = 8 cm und die Höhe h = 5 cm. Wie groß ist der Flächeninhalt?', answer: 'A = ½ · 8 cm · 5 cm = 20 cm².' },
              { points: 300, prompt: 'Wie lang ist die Hypotenuse eines rechtwinkligen Dreiecks mit Katheten 6 cm und 8 cm?', answer: '10 cm (√(36 + 64) = √100 = 10).' },
              { points: 400, prompt: 'Wie verändert sich der Flächeninhalt eines Kreises, wenn man seinen Radius verdoppelt?', answer: 'Er vervierfacht sich (A = π · (2r)² = 4 · πr²).' },
              { points: 500, prompt: 'Ein Würfel hat eine Oberfläche von 150 cm². Wie groß ist sein Volumen?', answer: '125 cm³ (6a² = 150 → a² = 25 → a = 5 cm → V = 5³).' },
            ],
          },
          {
            id: 'c4',
            title: 'Zufall & Daten',
            questions: [
              { points: 100, prompt: 'Wie groß ist die Wahrscheinlichkeit, mit einem fairen 6er-Würfel eine gerade Zahl zu würfeln?', answer: '50 % (3/6 = 1/2).' },
              { points: 200, prompt: 'Fünf Messwerte sind: 4, 7, 7, 10, 12. Wie groß ist das arithmetische Mittel?', answer: '8 (Summe 40 / 5 = 8).' },
              { points: 300, prompt: 'Eine Münze wird zweimal geworfen. Wie groß ist die Wahrscheinlichkeit für mindestens einmal „Zahl“?', answer: '3/4 = 75 % (Gegenereignis zweimal Kopf hat 1/4).' },
              { points: 400, prompt: 'In einer Urne liegen 3 rote und 2 blaue Kugeln. Es wird zweimal OHNE Zurücklegen gezogen. Wie groß ist P(rot, rot)?', answer: '(3/5) · (2/4) = 6/20 = 3/10 = 30 %.' },
              { points: 500, prompt: 'Warum kann sich der Median einer Datenreihe von 5 Zahlen kaum verändern, wenn der größte Wert versehentlich um +1000 vertippt wird?', answer: 'Der Median hängt nur von der Rangordnung (mittlerer Wert auf Platz 3) ab, nicht von der Größe extremer Ausreißer.' },
            ],
          },
          {
            id: 'c5',
            title: 'Knobeln & Muster',
            questions: [
              { points: 100, prompt: 'Welche Zahl setzt die Folge fort: 2, 6, 12, 20, 30, …?', answer: '42 (Differenzen +4, +6, +8, +10, +12).' },
              { points: 200, prompt: 'Schläger und Ball kosten zusammen 1,10 €. Der Schläger kostet genau 1,00 € mehr als der Ball. Was kostet der Ball?', answer: '0,05 € (5 Cent; Schläger 1,05 €).' },
              { points: 300, prompt: 'Wenn 5 Maschinen in 5 Minuten 5 Teile herstellen, wie lange brauchen 100 Maschinen für 100 Teile?', answer: '5 Minuten.' },
              { points: 400, prompt: 'Wie viele Händedrücke gibt es insgesamt, wenn sich in einer Gruppe aus 6 Personen jede Person mit jeder genau einmal die Hand gibt?', answer: '15 Händedrücke (6 · 5 / 2 = 15).' },
              { points: 500, prompt: 'Welche kleinste positive Quadratzahl lässt sich sowohl als Summe zweier positiver Quadratzahlen schreiben?', answer: '25 (= 3² + 4² = 5²).' },
            ],
          },
        ],
        finalQuestion: {
          prompt: 'Auf einer einsamen Treppe mit genau 100 Stufen steht man ganz unten (Stufe 0). Mit jedem Schritt darf man entweder 1 Stufe oder 2 Stufen hochgehen. Wie viele Kombinationen führen zu Stufe 5 – und welches berühmte Zahlenmuster steckt dahinter?',
          answer: '8 Möglichkeiten (1+1+1+1+1, 2+1+1+1 in 4 Varianten, 2+2+1 in 3 Varianten) – dahinter steckt die Fibonacci-Folge (1, 2, 3, 5, 8, …)!',
        },
        tiebreaker: {
          prompt: 'Schnell-Stechen: Wie lautet die nächste Primzahl nach 89?',
          answer: '97 (91 = 7·13, 93 = 3·31, 95 = 5·19).',
        },
      });
    },
  },
  {
    id: 'allgemein-vertretung',
    label: 'Allgemeinwissen & Logik (Vertretungsstunde)',
    badge: 'Allgemein',
    description: 'Buntes 5×5-Brett für jede Klasse — ideal als motivierender Einstieg, Stundenabschluss oder Vertretung.',
    build() {
      return normalizeState({
        title: 'Schul-Quiz: Querbeet & Logik',
        teams: [
          { id: 't1', name: 'Tischgruppe 1', color: '#38bdf8', score: 0 },
          { id: 't2', name: 'Tischgruppe 2', color: '#f59e0b', score: 0 },
          { id: 't3', name: 'Tischgruppe 3', color: '#34d399', score: 0 },
          { id: 't4', name: 'Tischgruppe 4', color: '#a78bfa', score: 0 },
        ],
        categories: [
          {
            id: 'c1',
            title: 'Erde & Welt',
            questions: [
              { points: 100, prompt: 'Welcher Ozean ist der größte der Erde?', answer: 'Der Pazifische Ozean (Pazifik).' },
              { points: 200, prompt: 'Wie heißt die Hauptstadt von Australien?', answer: 'Canberra (nicht Sydney!).' },
              { points: 300, prompt: 'Durch wie viele Zeitzonen erstreckt sich das Festland der USA (ohne Alaska/Hawaii)?', answer: '4 Zeitzonen (Eastern, Central, Mountain, Pacific).' },
              { points: 400, prompt: 'Welcher Fluss führt weltweit mit Abstand am meisten Wasser?', answer: 'Der Amazonas.' },
              { points: 500, prompt: 'Welches Land hat die längste Küstenlinie der Welt?', answer: 'Kanada.' },
            ],
          },
          {
            id: 'c2',
            title: 'Natur & Technik',
            questions: [
              { points: 100, prompt: 'Welches Gas macht rund 78 % unserer Atemluft aus?', answer: 'Stickstoff (N₂).' },
              { points: 200, prompt: 'Wie viele Beine hat eine echte Spinne im Unterschied zu einem Insekt?', answer: '8 Beine (Insekten haben 6).' },
              { points: 300, prompt: 'Wofür steht die Abkürzung „LED“?', answer: 'Light Emitting Diode (Leuchtdiode).' },
              { points: 400, prompt: 'Welches Organ verbraucht im Ruhezustand rund 20 % der gesamten Körperenergie?', answer: 'Das Gehirn.' },
              { points: 500, prompt: 'Welches Element hat das chemische Symbol „W“ und warum?', answer: 'Wolfram (nach dem Mineral Wolframit).' },
            ],
          },
          {
            id: 'c3',
            title: 'Sprache & Kultur',
            questions: [
              { points: 100, prompt: 'Wie nennt man ein Wort, das vorwärts und rückwärts gelesen gleich bleibt (z. B. „OTTO“)?', answer: 'Palindrom.' },
              { points: 200, prompt: 'Welches Land schenkte den USA die Freiheitsstatue?', answer: 'Frankreich.' },
              { points: 300, prompt: 'Aus welcher Sprache stammt ursprünglich das Wort „Algorithmus“?', answer: 'Benannt nach dem persischen Gelehrten al-Chwarizmi (latinisiert über das Arabische).' },
              { points: 400, prompt: 'Wie viele Felder hat ein klassisches Schachbrett?', answer: '64 Felder (8 × 8).' },
              { points: 500, prompt: 'Welcher Maler schnitt sich 1888 einen Teil seines linken Ohrs ab und malte die „Sternennacht“?', answer: 'Vincent van Gogh.' },
            ],
          },
          {
            id: 'c4',
            title: 'Zahlen & Schätzen',
            questions: [
              { points: 100, prompt: 'Wie viele Sekunden hat eine ganze Stunde?', answer: '3.600 Sekunden (60 · 60).' },
              { points: 200, prompt: 'Auf wie vielen Quadratkilometern erstreckt sich ein Fußballfeld ungefähr (ca. 105 m × 68 m): unter 0,01 km² oder über 0,1 km²?', answer: 'Unter 0,01 km² (ca. 7.140 m² = 0,00714 km²).' },
              { points: 300, prompt: 'In welchem Jahr fiel die Berliner Mauer?', answer: '1989 (9. November 1989).' },
              { points: 400, prompt: 'Wie viele Knochen hat ein erwachsener Mensch ungefähr (auf ±10 genau)?', answer: '206 Knochen.' },
              { points: 500, prompt: 'Wie weit ist die Erde im Mittel ungefähr von der Sonne entfernt (in Millionen km)?', answer: 'Rund 150 Millionen km (1 Astronomische Einheit, ca. 149,6 Mio. km).' },
            ],
          },
          {
            id: 'c5',
            title: 'Um die Ecke',
            questions: [
              { points: 100, prompt: 'Was wird nasser, je mehr es trocknet?', answer: 'Ein Handtuch.' },
              { points: 200, prompt: 'Du überholst in einem Rennen den Zweiten. Auf welchem Platz bist du jetzt?', answer: 'Auf dem zweiten Platz.' },
              { points: 300, prompt: 'Ein Bauer hat 17 Schafe. Alle bis auf 9 laufen davon. Wie viele bleiben übrig?', answer: '9 Schafe.' },
              { points: 400, prompt: 'Welcher Monat hat 28 Tage?', answer: 'Alle 12 Monate!' },
              { points: 500, prompt: 'In einem dunklen Raum stehen eine Kerze, ein Gasherd und eine Petroleumlampe. Du hast nur EIN Streichholz. Was zündest du zuerst an?', answer: 'Das Streichholz.' },
            ],
          },
        ],
        finalQuestion: {
          prompt: 'Schweres Logik-Rätsel: Vor euch stehen 3 geschlossene Kisten mit falschen Etiketten: „Äpfel“, „Orangen“ und „Gemischt“. ALLE Etiketten sind garantiert FALSCH. Ihr dürft nur EINE einzige Frucht aus EINER Kiste ziehen (ohne hineinzuschauen). Aus welcher Kiste zieht ihr – und wie ordnet ihr danach alle 3 Kisten eindeutig zu?',
          answer: 'Aus der Kiste mit dem Etikett „Gemischt“! Da dieses Etikett falsch ist, enthält sie rein Äpfel oder rein Orangen. Zieht man z. B. einen Apfel, ist das die reine Apfelkiste. Da die Kiste „Orangen“ nicht Orangen (und nicht mehr Äpfel) sein kann, muss sie „Gemischt“ sein – und die Kiste „Äpfel“ enthält die Orangen.',
        },
        tiebreaker: {
          prompt: 'Schätzfrage: Wie hoch ist der Eiffelturm inklusive Antenne ungefähr (in Metern)?',
          answer: 'Ca. 330 m (seit 2022 mit neuer Funkantenne; lange 324 m).',
        },
      });
    },
  },
  {
    id: 'leer',
    label: 'Leeres Brett (Vorlage zum Selbstbefüllen)',
    badge: 'Vorlage',
    description: 'Frisches 4×4-Brett mit 4 Tischgruppen, bereit für eigene Kategorien und Fragen.',
    build() {
      return createEmptyBoard({
        title: 'Mein Schuljeopardy',
        categoryCount: 4,
        rowCount: 4,
        teamCount: 4,
      });
    },
  },
];

export function getPresetById(id) {
  return PRESET_LIST.find((p) => p.id === id) || PRESET_LIST[0];
}
