# Startseite und Widgets

Die Startseite gibt es in drei Ansichten. Oben schaltest du zwischen **Home**, **Details** und **Widgets** um. Jedes Gerät merkt sich die Wahl: Das Wand-Tablet kann Widgets zeigen, während das Handy bei Home bleibt. Ohne eigene Wahl öffnet die Startseite mit Home – solange noch kein Grundriss gezeichnet ist, mit den Details.

## Ansicht „Details“

Von oben nach unten:

1. **Grundriss** mit Adresse, Wetter und Wetterwarnung, darunter Stromverbrauch und der Schalter **Zuhause/Abwesend**.
2. **Licht & Szenen:** eine Szene fürs ganze Haus, „Alle Lichter an/aus“.
3. **Kennzahlen:** Geräte online mit Gesamtstatus, Hinweise der Wächter, Durchschnittstemperatur, offene Fenster, schwache Batterien und die Pinnwand.
4. **Wiedergabe:** eine Kachel je Lautsprecher.
5. **Raumkarten:** je Raum Temperatur, Lichtschalter, Helligkeit, Szenen, jede Lampe als Zeile und die übrigen Geräte als kleine Kacheln. Im Hintergrund leuchtet das aktuelle Licht des Raums.

Tippst du auf den Kopf einer Raumkarte, öffnet sich die Lichteinstellung des Raums (siehe [Licht und Szenen](06-licht-und-szenen.md)). Raumkarten stehen am großen Bildschirm in 1, 2 oder 3 Spalten. Mit **Anordnen** ziehst du sie an ihren Platz – die Reihenfolge gilt dann auf allen Geräten.

## Ansicht „Home“

Der Grundriss als Schaltzentrale: Der Plan steht groß in der Mitte, drumherum nur Gruß, Datum, Uhr, Wetter, Wind (mit Wettereffekten) und Wetterwarnung als Text (am Handy der Gruß neben den Ansichten, der Rest in einer Zeile darunter; ein Tipp aufs Wetter zeigt Wind und Stundenprognose), die Ansichten mit „Ganzen Grundriss zeigen“ und „Aktualisieren“ und eine Leiste am unteren Rand. Die Kopfzeile entfällt hier; der Punkt links oben zeigt, ob alle Plugins verbunden sind (grün), und führt zu ihnen.

- **Antippen** eines Raums zeigt seine Karte mit Raumlicht, Helligkeit, Szenen und Geräten; Antippen eines Geräts öffnet sein Menü.
- **Die Leiste** zeigt nur, was gerade zählt: Zuhause/Abwesend, Lampen an, offene Fenster, Leistung, Wiedergabe, Probleme. Jede Zahl öffnet ihre Liste mit den Schaltern der Geräte.
- **Schaltzentrale** (das Haus-Symbol oder „Mehr“ in der Leiste): Zuhause/Abwesend, alle Kennzahlen, Ansicht, Ganz zeigen und Vollbild.
- **Automatisch drehen** (*Schaltzentrale → Ansicht*): dreht den Plan um 90°, wenn er so größer auf den Bildschirm passt – praktisch am Handy. Norden, Sonne und Wind drehen mit; jedes Gerät merkt sich die Wahl.
- **Ansicht** (in der Schaltzentrale) blendet Heatmap, Gerätenamen, Wetter und Effekte ein und aus und führt zum Editor.

## Bedienung überall

- Jede Taste, die schaltet oder speichert, zeigt einen drehenden Ring, bis der Befehl durch ist.
- Jeden Dialog schließt du auch, indem du ihn am Griff oben nach unten ziehst – mit Finger, Stift oder Maus.
- Der Helligkeitsregler eines Raums ändert nur die Lampen, die an sind. Ist keine an, schaltet er den Raum ein.

## Widget-Ansicht

![Widget-Ansicht der Demo-Wohnung](../widgets.png)

Hier stellst du die Seite selbst zusammen. Widgets liegen frei auf einem Raster, in jeder Größe.

| Gruppe | Widgets |
|---|---|
| Übersicht | Uhr, Grundriss, Raum, Geräte und Probleme, Fenster und Türen, Anwesenheit, Ereignisse, Verbindungen, Pinnwand |
| Daten | Wetter, Messwert (Zahl, Rundanzeige oder Balken), Stromverbrauch, Heizung |
| Aktionen | Zuhause/Abwesend, Licht, Hausszene, Szenen-Schnellwahl, Gerät, Flow-Knopf, Wiedergabe |
| Gestaltung | Notiz, Überschrift |

**So bearbeitest du die Seite:**

- **Bearbeiten** blendet das Raster ein. Widgets am Griff ziehen, an der Ecke die Größe ändern, auf freies Raster tippen zum Hinzufügen. Die anderen Widgets machen Platz, **Rückgängig** nimmt Schritte zurück.
- Jedes Widget hat Einstellungen für Inhalt, Titel, Stil (Kachel, Glas, Akzent, ohne Rahmen), Farbakzent und Ausrichtung.
- Je Seite wählst du Spaltenzahl, Zeilenhöhe, Abstand und Hintergrund.
- **Mit Vorschlag starten** legt eine erste Seite an, die zu deinem Zuhause passt.

**Handy und großer Bildschirm** haben je eine eigene Anordnung. Ohne eigene Handy-Anordnung leitet ComfyOS sie von der breiten ab. Am großen Bildschirm blendet der Knopf links neben dem Umschalter die Seitenleiste aus.

Widgets finden ihre Geräte über das, was diese können. Ein neu eingerichtetes Plugin taucht deshalb von selbst in den passenden Widgets auf. Das Grundriss-Widget trägt unten links einen Schalter für die **Effekte** (Lampenschein und Schallwellen) – dieselbe Einstellung wie der Knopf der Ansicht „Details“.

## Kopfzeile auf jeder Seite

Oben rechts steht der Zustand aller eingeschalteten Plugins: **Online**, **Verbindet** (kurz nach dem Start) oder **Fehler**. Fährst du mit der Maus darüber, siehst du, welche Dienste dazugehören. Daneben öffnet das Notiz-Symbol die [Pinnwand](14-pinnwand.md) – die Zahl daran zählt, was andere neu eingetragen haben –, und **Aktualisieren** lädt die Seite neu.
