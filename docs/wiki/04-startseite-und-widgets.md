# Startseite und Widgets

Die Startseite gibt es in drei Ansichten. Oben schaltest du zwischen **Spatial**, **Klassisch** und **Widgets** um. Jedes Gerät merkt sich die Wahl: Das Wand-Tablet kann Widgets zeigen, während das Handy bei Klassisch bleibt. Unter *System → Einstellungen → Startansicht* legst du fest, womit die Startseite auf diesem Gerät öffnet – oder lässt sie bei der zuletzt genutzten Ansicht. Ohne eigene Wahl öffnet sie mit Klassisch im Vollbild, solange noch kein Grundriss gezeichnet ist, mit der klassischen Seite.

## Ansicht „Klassisch“

Von oben nach unten:

1. **Grundriss** mit Adresse, Wetter und Wetterwarnung, darunter Stromverbrauch und der Schalter **Zuhause/Abwesend**.
2. **Licht & Szenen:** eine Szene fürs ganze Haus, „Alle Lichter an/aus“.
3. **Kennzahlen:** Geräte online, Hinweise der [Wächter](15-waechter.md), Durchschnittstemperatur, offene Fenster, schwache Batterien und die Pinnwand.
4. **Wiedergabe:** eine Kachel je Lautsprecher.
5. **Raumkarten:** je Raum Temperatur, Lichtschalter, Helligkeit, Szenen, jede Lampe als Zeile und die übrigen Geräte als kleine Kacheln. Im Hintergrund leuchtet das aktuelle Licht des Raums.

Tippst du auf den Kopf einer Raumkarte, öffnet sich die Lichteinstellung des Raums (siehe [Licht und Szenen](06-licht-und-szenen.md)). Raumkarten stehen am großen Bildschirm in 1, 2 oder 3 Spalten. Mit **Anordnen** ziehst du sie an ihren Platz – die Reihenfolge gilt dann auf allen Geräten.

## „Klassisch“ im Vollbild

**Vollbild** am Grundriss macht aus der klassischen Seite die Schaltzentrale, **Vollbild verlassen** (oben bei den Ansichten) führt zurück; der Knopf „Klassisch“ öffnet die Form, die du zuletzt genutzt hast. Im Vollbild gilt: Der Plan steht groß in der Mitte, drumherum nur Gruß, Datum, Uhr, Wetter, Wind (mit Wettereffekten) und Wetterwarnung als Text (am Handy der Gruß neben den Ansichten, der Rest in einer Zeile darunter; ein Tipp aufs Wetter zeigt Wind und Stundenprognose), die Ansichten mit „Vollbild verlassen“, „Ganzen Grundriss zeigen“ und „Aktualisieren“ und eine Leiste am unteren Rand. Die Kopfzeile entfällt hier; der Punkt links oben zeigt, ob alle Plugins verbunden sind (grün), und führt zu ihnen.

- **Antippen** eines Raums zeigt seine Karte mit Raumlicht, Helligkeit, Szenen und Geräten; Antippen eines Geräts öffnet sein Menü.
- **Die Leiste** zeigt nur, was gerade zählt: Zuhause/Abwesend, Lampen an, offene Fenster, Leistung, Wiedergabe, Hinweise der Wächter. Jede Zahl öffnet ihre Liste mit den Schaltern der Geräte.
- **Schaltzentrale** (das Haus-Symbol oder „Mehr“ in der Leiste): Zuhause/Abwesend, alle Kennzahlen, Ansicht, Ganz zeigen und Vollbild (nur der Plan, ohne alles andere).
- **Automatisch drehen** (*Schaltzentrale → Ansicht*): dreht den Plan um 90°, wenn er so größer auf den Bildschirm passt – praktisch am Handy. Norden, Sonne und Wind drehen mit; jedes Gerät merkt sich die Wahl.
- **Ansicht** (in der Schaltzentrale) blendet Heatmap, Gerätenamen, Wetter und Effekte ein und aus und führt zum Editor (*System → Grundriss*).

## Ansicht „Spatial“

Dein Zuhause als räumliches Modell auf dunklem Grund – zum Ansehen ebenso wie zum Schalten.

- **Drehen, kippen, zoomen, verschieben:** Mit einem Finger oder der Maus ziehen dreht, zwei Finger oder das Mausrad zoomen. Hineingezoomt verschiebt ein Finger die Ansicht, und zwei Finger drehen sie; mit der Maus verschiebst du mit gedrückter Umschalttaste. „Ansicht zurücksetzen“ zeigt wieder alles.
- **Räume** leuchten in ihrem Licht und ihrer Temperatur. Ein Tipp auf den Namen zeigt Temperatur, Licht und Geräte des Raums.
- **Geräte bedienen:** Ein Tipp wählt ein Gerät und zeigt Zustand und Schnellbedienung (Schalter, Rollladen, Solltemperatur, Wiedergabe). **Details** oder ein zweiter Tipp öffnet denselben Dialog wie im Grundriss – mit Farbe, Effekten, Szenen und allen weiteren Funktionen. Einen Raum öffnet ein Doppeltipp.
- **Leitungen:** Von jedem Gerät läuft eine Leitung zu seinem Hub (Home Base, Hue Bridge, FRITZ!Box …), von dort weiter zu ComfyOS. Die Leitungen liegen am Boden und führen durch Türen und Durchgänge von Raum zu Raum. Jede Geräteart hat eine Leitung – eine für die Lampen, eine für die Heizungen … –, von der die Geräte abzweigen; nur zu Lampen und Rauchmeldern an der Decke steigen sie an der Wand hoch, zu einer Stehlampe geht es vom Boden gerade hinauf. Durch Türen laufen die Leitungen mittig und im rechten Winkel, nie außen ums Haus. In Ruhe sind die Leitungen dunkel; eine Leitung leuchtet auf, solange etwas darauf unterwegs ist. Ein Schaltbefehl wandert als Lichtpunkt zum Gerät, eine Meldung zurück; löst ein Flow aus, pulsiert ComfyOS.
- **Anzeigen am Rand:** Verbrauch und größte Verbraucher, **Klima** (Mittel der Räume, wie viele Heizkörper heizen, wie viele Fenster offen stehen), **Netz** (Meldungen der letzten Minute und jeder Hub mit seinen Geräten), Flows und der Verlauf der letzten Meldungen.
- **Hubs** stehen dort, wo du sie im Grundriss-Editor hingestellt hast ([Grundriss](05-grundriss.md#hubs)). Solange „ComfyOS“ keinen Platz im Plan hat, bleiben die Leitungen aus.
- **Alles aus dem Grundriss** steht an seinem Platz: Möbel und Objekte als schlichte Körper, dazu Treppen, Balkone, Türen und Rollläden. Heatmap, Gerätenamen, Wetter und Effekte schaltest du in der Schaltzentrale unter **Ansicht**. Über einem Objekt an einem Gerät zeigt ein Punkt, ob es läuft (mit der Leistung), ein Ring, dass es aus ist. Hängt ein Board der [Pinnwand](14-pinnwand.md) daran, steht ein Zettel mit der Zahl der offenen Einträge darüber; ein Tipp zeigt sie, „Board öffnen“ öffnet das Board.
- **Lampen** erscheinen in ihrer Form aus dem Grundriss (Pendel, Decke, Stehlampe, Lichtleiste, Spots), ihr Licht fällt entsprechend.
- **Höhen einstellen** (runder Knopf unten links): etwas antippen oder aus der Liste wählen, dann mit − und +, dem Regler oder durch Ziehen mit der Maus die Höhe setzen. **Auf den Boden**, **An die Decke** und **Auf das Möbel** gehen mit einem Tipp. Darunter stellst du die **vertikale Größe** ein – so wird aus einer kurzen Lichtleiste eine senkrechte – und ob eine Lampe nach oben oder unten leuchtet, in einer Gruppe auch jede für sich. **Zurücksetzen** nimmt alles davon zurück, **Fertig** speichert.
- **Wetter:** Regen, Schnee, Wolken, Nebel und Gewitter ums Haus; der Wind zieht seitlich daran vorbei. Boden, Schatten, Sonne und Mond folgen dem Wetter. Ins Haus fällt kein Wetter, im Keller ist es gedämpft.
- **Boden:** Ein dezentes Punkteraster im Tagesring zeigt die Erdoberfläche – der Keller liegt darunter.
- **Kennzahlen auf dem Tagesring:** Was gerade zählt – Licht, offene Fenster, Leistung, Wiedergabe, Hinweise – zieht als kleine Knöpfe langsam um das Zuhause. Ein Tipp lässt Linien zu den betroffenen Geräten einblenden, ihre Leitungen leuchten, und unten steht eine schmale Leiste mit Name und Wert. **Liste** klappt die Geräte zum Schalten auf und wieder zu (am Handy auch durch Herunterziehen), ✕ hebt die Auswahl auf. Geräte auf einem anderen Stockwerk bekommen ihre Linie dorthin; ein Tipp darauf oder „Stockwerk öffnen“ in der Liste bringt dich hin. Das Haus-Symbol öffnet die Schaltzentrale. Wartet ein Update, kreist ein Knopf dafür mit; hat ein Board an einem Objekt offene Einträge, auch die Pinnwand – mit Linien zu ihren Objekten.
- **Der Tagesring als Zeitachse:** Sonnenauf- und -untergang, Wetterwarnungen, die Schaltpunkte des Heizplans und die heute geschriebenen Einträge der Pinnwand stehen an ihrer Uhrzeit auf dem Ring, was heute fällig ist, am Ende des Tages. Ereignisse – eine Tür geht auf, ein Taster, ein Flow – fliegen als Lichtpunkt dorthin und hinterlassen einen Funken, der über drei Stunden verblasst.
- **Mehrere Stockwerke** wählst du über die Knöpfe am Rand – oder du ziehst das Haus auseinander (Knopf darüber, weit herauszoomen oder zwei Finger zusammenführen): Jedes Stockwerk zeigt seine Räume, Möbel, Geräte und Leitungen; jeder Hub führt seine Leitungen in einer Wand senkrecht zu den anderen Stockwerken. Scrollen, Ziehen oder die Pfeiltasten wählen ein Stockwerk; ein Tipp oder Klick auf ein Stockwerk öffnet es, ein Klick daneben oder Enter das gewählte.

![Ansicht „Spatial“ mit auseinandergezogenen Stockwerken](../floors.png)

Auf schwächeren Geräten zeichnet die Ansicht sparsamer; wer im System „Bewegung reduzieren“ eingestellt hat, sieht sie ohne Dauerbewegung.

## Bedienung überall

- Jede Taste, die schaltet oder speichert, zeigt einen drehenden Ring, bis der Befehl durch ist.
- Jeden Dialog schließt du auch, indem du ihn am Griff oben nach unten ziehst – mit Finger, Stift oder Maus.
- Der Helligkeitsregler eines Raums ändert nur die Lampen, die an sind. Ist keine an, schaltet er den Raum ein.

## Widget-Ansicht

![Widget-Ansicht der Demo-Wohnung](../widgets.png)

Hier stellst du die Seite selbst zusammen. Widgets liegen frei auf einem Raster, in jeder Größe.

| Gruppe | Widgets |
|---|---|
| Übersicht | Uhr, Grundriss, Spatial, Raum, Geräte und Wächter, Fenster und Türen, Anwesenheit, Ereignisse, Verbindungen, Pinnwand, Alarmanlage |
| Daten | Wetter, Messwert (Zahl, Rundanzeige oder Balken), Stromverbrauch, Heizung |
| Aktionen | Zuhause/Abwesend, Licht, Hausszene, Szenen-Schnellwahl, Gerät, Flow-Knopf, Wiedergabe |
| Gestaltung | Notiz, Überschrift |

**So bearbeitest du die Seite:**

- **Bearbeiten** blendet das Raster ein. Widgets am Griff ziehen, an der Ecke die Größe ändern, auf freies Raster tippen zum Hinzufügen. Die anderen Widgets machen Platz, **Rückgängig** nimmt Schritte zurück.
- Jedes Widget hat Einstellungen für Inhalt, Titel, Stil (Kachel, Glas, Akzent, ohne Rahmen), Farbakzent und Ausrichtung.
- Je Seite wählst du Spaltenzahl, Zeilenhöhe, Abstand und Hintergrund.
- **Mit Vorschlag starten** legt eine erste Seite an, die zu deinem Zuhause passt.

**Handy und großer Bildschirm** haben je eine eigene Anordnung. Ohne eigene Handy-Anordnung leitet ComfyOS sie von der breiten ab. Am großen Bildschirm blendet der Knopf links neben dem Umschalter die Seitenleiste aus.

Widgets finden ihre Geräte über das, was diese können. Ein neu eingerichtetes Plugin taucht deshalb von selbst in den passenden Widgets auf. Das Grundriss-Widget trägt unten links einen Schalter für die **Effekte** (Lampenschein und Schallwellen) – dieselbe Einstellung wie der Knopf „Effekte“ am Grundriss der Ansicht „Klassisch“.

## Kopfzeile auf jeder Seite

Oben rechts steht der Zustand aller eingeschalteten Plugins: **Online**, **Verbindet** (kurz nach dem Start) oder **Fehler**. Fährst du mit der Maus darüber, siehst du, welche Dienste dazugehören. Daneben öffnet das Notiz-Symbol die [Pinnwand](14-pinnwand.md) – die Zahl daran zählt, was andere neu eingetragen haben –, und **Aktualisieren** lädt die Seite neu.
