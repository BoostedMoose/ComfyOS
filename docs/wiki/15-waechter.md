# Wächter

Wächter melden, wenn etwas länger außerhalb des Sollbereichs bleibt: ein Raum, der nicht warm wird, obwohl das Fenster zu ist; Luftfeuchte, die im Bad nicht sinkt; ein Gerät ohne Kontakt; ein offenes Fenster, während niemand zuhause ist. Alle Wächter sind in Basic enthalten.

Du findest sie unter *System → Alarm & Wächter*.

## Was ein Wächter meldet

Ein Hinweis kommt erst, wenn der Zustand eine Weile ohne Unterbrechung anhält – beim Heizen zum Beispiel zwei Stunden. Er erscheint

- **am Gerät:** im Gerätefenster oben, mit **Ausblenden**,
- **im Grundriss:** das Gerät ist markiert wie bei einer Störung,
- **auf der Startseite** in der Kachel „Wächter“ direkt neben „Geräte online“ (Antippen zeigt alle Hinweise); in der Widget-Ansicht im Widget „Geräte und Wächter“,
- **unter *System → Alarm & Wächter*** in der eingeklappten Liste „Gerade gemeldet“,
- **im Ereignisprotokoll** (Filter „Wächter“) – auch, wenn er behoben ist,
- **als Push-Nachricht**, wenn der Wächter Push sendet und dieses Gerät Push eingeschaltet hat.

Ein Hinweis verschwindet von selbst, wenn der Zustand etwa zehn Minuten lang wieder passt. Bis dahin kannst du ihn auf allen Geräten

- **ausblenden** – er bleibt versteckt, bis wieder alles passt,
- **löschen** (Papierkorb) oder mit **Alle löschen** alle auf einmal entfernen – hält der Zustand noch an, meldet der Wächter ihn nach seiner Wartezeit neu, mit Push.

## Eingebaute Wächter

| Gruppe | Wächter | Meldet, wenn … |
|---|---|---|
| Heizung | Raum wird nicht warm | die Temperatur deutlich unter dem Soll bleibt – nicht bei offenem Fenster im Raum und nicht bei abgesenktem Soll unter 10 °C |
| | Raum wird zu warm | die Temperatur deutlich über dem Soll bleibt, obwohl das Ventil offen ist (ohne Ventilwert: nur, wenn es draußen kälter ist als das Soll) |
| | Fenster offen beim Heizen | ein Fenster im geheizten Raum offen bleibt – nicht an warmen Tagen |
| | Frostgefahr | ein Raum unter 7 °C fällt |
| Raumklima | Luftfeuchte hoch / Luft zu trocken | die Luftfeuchte über 65 % bzw. unter 30 % bleibt („zu trocken“ ist anfangs aus) |
| Geräte und Sicherheit | Rauchmelder-Alarm | ein Rauchmelder Alarm meldet – sofort |
| | Gerät ohne Kontakt, Batterie schwach, Gerät meldet Fehler | genau das |
| | Fenster offen / Licht an bei Abwesenheit | du auf „Abwesend“ stehst und noch etwas offen oder an ist |
| | Verbindung gestört | ein Plugin seine Verbindung verliert |
| | Heizungsabgleich gestört | der Magenta-Sync der Home Base länger nicht klappt (ohne Push voreingestellt) |

Die Wächter sind die einzige Stelle für Warnungen: Was früher „Handlungsbedarf“ unter „Geräte online“ meldete, melden jetzt sie.

Eingebaute Wächter kannst du ausschalten und anpassen (**Bearbeiten**): Grenzen, Dauer, Gerätetypen oder einzelne Geräte, Push an oder aus. **Zurücksetzen** holt die Ausgangswerte zurück.

## Eigene Wächter

**Eigenen Wächter anlegen** vergleicht einen Wert mit Grenzen – Temperatur, Luftfeuchte, Leistung, Umgebungslicht, Batterie oder Ventil – oder einen Zustand (an/aus, offen/geschlossen, Bewegung, anwesend). Beispiele:

- Gefrierschrank wärmer als −12 °C,
- Waschmaschine zieht seit drei Stunden mehr als 5 W,
- Garagentor länger als 15 Minuten offen.

Ein Wächter gilt für **Gerätetypen** oder für **einzelne Geräte**.

## Ein Gerät abweichen lassen

Im Gerätefenster stehen unter „Wächter“ alle Wächter, die das Gerät beobachten. **Anpassen** wählt für dieses eine Gerät:

- **Wie alle**,
- **Eigene Werte** – etwa ein kühleres Schlafzimmer,
- **Aus** – der Wächter lässt das Gerät in Ruhe.

## Push-Nachrichten

Push schaltest du zuerst unter *System → Benachrichtigungen* für dieses Gerät ein. In der Kachel „Wächter“ stellst du dann ein, ob die Hinweise auf diesem Gerät ankommen. Mehrere Hinweise auf einmal kommen als eine Nachricht.

In der [Demo-Wohnung](README.md#ausprobieren-ohne-eigene-geräte) laufen die Wächter mit, senden aber keine Push-Nachricht.
