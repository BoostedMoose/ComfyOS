# Alarmanlage

ComfyOS kann dein Zuhause überwachen – auch ohne eigene Sicherheitsgeräte. **Jedes Gerät kann Melder sein:** ein Tür- oder Fensterkontakt und ein Bewegungsmelder, aber auch eine Lampe oder Steckdose, die jemand von Hand schaltet, eine Steckdose, deren Verbrauch steigt, ein Taster, ein Lautsprecher, der zu spielen beginnt, oder ein Rollladen, der sich bewegt. Die Alarmanlage ist in Basic enthalten.

Du richtest sie unter *System → Alarm & Wächter* ein. Sobald ein Melder eingerichtet ist, erscheint oben rechts ein Schild: Antippen schaltet scharf oder unscharf.

> Die Alarmanlage ist eine Hilfe, kein geprüftes Sicherheitssystem. Sie hängt an Strom, WLAN und deinen Geräten – und sie ruft niemanden zu Hilfe.

## Melder

**Kontakte und Bewegungsmelder übernehmen** legt alle auf einmal an; **Melder hinzufügen** wählt einzelne Geräte. Je Melder stellst du ein,

- **was auslöst** – zum Beispiel „wird geöffnet“, „wird geschaltet“ oder „Verbrauch steigt“,
- **in welchen Modi** er zählt,
- ob er **mit Eingangsverzögerung** auslöst (die Haustür) oder sofort (ein Fenster).

Zwei Regeln halten Fehlalarme klein:

- **Nur der Wechsel zählt.** Ein Fenster, das beim Scharfschalten schon offen ist, wird übergangen, bis es einmal zu war – ComfyOS nennt dir beim Scharfschalten, was offen ist.
- **Was ComfyOS selbst schaltet, zählt nicht:** die App, ein Flow, eine Szene, der Heizplan. Schaltet jemand dieselbe Lampe am Wandschalter, zählt es.

## Modi

| Modus | Gedacht für | Voreinstellung |
|---|---|---|
| **Abwesend** | niemand ist da – alle Melder zählen | 60 s Zeit zum Verlassen, 30 s zum Unscharfschalten |
| **Zuhause** | jemand ist da – zum Beispiel nur Türen und Fenster | sofort scharf, 30 s zum Unscharfschalten |
| **Nacht** | alle schlafen – zum Beispiel Türen, Fenster und das Erdgeschoss | sofort scharf, 30 s zum Unscharfschalten |

Je Modus änderst du die beiden Zeiten, schaltest ihn ab, machst ihn **still** (nur die Push-Nachricht, kein Licht, keine Geräte) oder lässt ihn **täglich zu festen Zeiten** scharf und wieder unscharf schalten – etwa „Nacht“ von 23:00 bis 06:00 Uhr.

## Was im Alarm passiert

- eine **Push-Nachricht** an alle Geräte mit Benachrichtigungen (*System → Benachrichtigungen*),
- **Licht an** oder **blinkend** – im ganzen Zuhause oder in gewählten Räumen,
- gewählte **Steckdosen und Lautsprecher** gehen an (eine Sirene an einer Steckdose, Musik in gewählter Lautstärke),
- nach der eingestellten **Dauer** (1–60 Minuten) geht alles in den Zustand von vorher zurück; die Anlage bleibt scharf.

Auf Wunsch löst auch **Sabotage** aus: ein Melder, der den Kontakt verliert. **Probealarm** zeigt dir 20 Sekunden lang, was passieren würde. Gesperrte Geräte bleiben, wie sie sind.

## Scharf und unscharf schalten

- **von Hand:** das Schild oben rechts, die Kennzahl auf der Startseite oder das Widget „Alarmanlage“,
- **mit Zuhause/Abwesend:** „Abwesend“ schaltet in einem Modus deiner Wahl scharf, „Zuhause“ auf Wunsch wieder unscharf,
- **zu festen Zeiten** je Modus,
- **per Flow:** der Baustein „Alarmanlage schalten“ – etwa mit einem Taster neben der Tür. „Alarm auslösen“ macht aus einem Taster einen Notruf-Knopf. Der Baustein „Alarmanlage“ startet Flows, wenn der Alarm beginnt oder endet.

Löst ein Melder mit Eingangsverzögerung aus, öffnet sich der Dialog von selbst und zählt herunter.

## Code

Unter **Code zum Unscharfschalten** legst du 4 bis 8 Ziffern fest; dafür fragt ComfyOS noch einmal nach deinem Passwort. Danach verlangt das Unscharfschalten den Code – auch an einem angemeldeten Wand-Tablet. Nach fünf falschen Eingaben ist das Feld eine Minute gesperrt, danach jedes Mal länger. Flows, Zeiten und „Zuhause“ schalten ohne Code unscharf: Du hast sie so eingerichtet.

Der Code liegt nur als Prüfwert auf dem Gerät und ist in keinem Backup. Nach dem Einspielen eines Backups ist die Anlage unscharf.

## Gut zu wissen

- Die Anlage bleibt nach einem Neustart scharf. Was während eines Ausfalls geschah, holt sie nicht nach.
- Alles steht im Ereignisprotokoll (Filter „Alarmanlage“).
- In der [Demo-Wohnung](README.md#ausprobieren-ohne-eigene-geräte) ist die Anlage fertig eingerichtet: Schalte „Abwesend“ scharf, nach kurzer Zeit meldet der Bewegungsmelder in der Küche. Push-Nachrichten und den Code gibt es dort nicht.
