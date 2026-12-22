# Änderungen

Was sich in ComfyOS von Version zu Version ändert – für alle, die es benutzen. Jede Version nennt **Neu**, **Verbessert**, **Behoben** und, wenn nötig, **Hinweise** (was du nach dem Update wissen oder tun solltest). Der Abschnitt einer Version ist zugleich der Text ihres GitHub-Release.

## 0.48.0 – 2026-12-22

„Spatial“ lässt sich jetzt auch verschieben, und die weißen Flächen auf dem iPhone haben eine gefundene Ursache.

### Neu

- **„Spatial“ verschieben:** Hast du hineingezoomt, verschiebst du die Ansicht mit einem Finger, so wie den Grundriss. Mit zwei Fingern drehst und kippst du sie: gegeneinander drehen oder beide zusammen ziehen. Mit der Maus verschiebst du mit gedrückter Umschalttaste.

### Verbessert

- **Zoomen in „Spatial“** geht auf die Stelle zwischen deinen Fingern oder unter dem Mauszeiger zu statt immer auf die Mitte.

### Behoben

- **Weiße Flächen in „Spatial“ auf dem iPhone:** Leuchtete eine Lichtleiste in einen großen Raum oder durch eine Tür, wurde der Boden dort weiß, wo ihr Licht zu Ende war.
- **Nach dem Zoomen mit zwei Fingern** reagierte „Spatial“ nicht mehr, solange noch ein Finger auflag.
- **Lampen, die nach oben und nach unten leuchten:** Teilen sich zwei Lampen einer Gruppe eine Leuchte, etwa eine lange Hängelampe über dem Tisch, war ihr Licht in der Mitte geteilt – die eine Hälfte in der einen Farbe, die andere in der anderen. Jetzt leuchtet jede über die ganze Länge: die untere auf Tisch und Boden, die obere zur Decke. Im Grundriss zeigt die Leuchte die Farbe der oberen Lampe und der Boden das Licht der unteren.

### Hinweise

- Hineingezoomt dreht ein Finger die Ansicht nicht mehr, sondern verschiebt sie. In der Gesamtansicht dreht er wie bisher.
- Wohin eine Lampe der Gruppe leuchtet, stellst du in „Spatial“ unter **Höhen einstellen** ein. Ohne diese Einstellung liegen die Farben wie bisher nebeneinander.

## 0.47.0 – 2026-12-22

Ein neues Symbol für deine Lampen, und der KI-Assistent zeigt, woran er gerade arbeitet.

### Neu

- **Spots (3er, rund):** drei Strahler auf einer runden Deckenplatte, jeder schaut in eine andere Richtung. Im Grundriss und in „Spatial“ wirft jeder Spot seinen eigenen Lichtkegel; ziehst du das Symbol breiter, wird die Platte länglich und die Spots rücken auseinander. Licht nach oben stellt die Spots auf die Platte.
- **KI-Assistent mit Live-Rückmeldung:** Während du wartest, zeigt das Fenster jeden Schritt („Frage gesendet“, „Schaltet: Licht Küche“ …). Bei einem lokalen Modell siehst du die Antwort, während sie entsteht, und seine Gedanken, falls das Modell welche zeigt.

### Verbessert

- **Pinnwand in „Spatial“:** Sie kreist jetzt immer als Symbol auf dem Tagesring, so wie sie in der klassischen Ansicht immer oben in der Kopfzeile steht.
- **Schnellere Antworten mit einem lokalen Modell:** Der KI-Assistent schickt seine Anweisungen jetzt so, dass das Modell sie von einer Frage zur nächsten wiederverwenden kann. Uhrzeit und Gerätezustände stehen dafür bei der Frage selbst.

### Behoben

- **Weiße Flächen in „Spatial“ auf dem iPhone:** Das Licht der Lampen erschien dort als harte weiße Fläche statt als weicher Schein, in der Ansicht und im Widget.
- **Symbole auf dem Tagesring** verdecken sich auf schmalen Bildschirmen nicht mehr gegenseitig.

## 0.46.0 – 2026-12-22

Feinschliff für deine Lampen: schlankere Lichtleisten, Licht nach oben oder unten und Größe auch in der Höhe.

### Neu

- **Licht nach oben oder unten:** In „Spatial“ unter **Höhen einstellen** legst du für jede Lampe fest, wohin sie leuchtet – in einer Gruppe für alle zusammen oder einzeln.
- **Vertikale Größe:** An derselben Stelle ziehst du Möbel und Lampen in die Höhe. Eine Lichtleiste, die im Grundriss nur ein Punkt ist, wird so zur senkrechten Leiste.
- **An die Decke** setzt etwas mit einem Tipp ganz nach oben, so wie **Auf den Boden** nach unten.
- **KI-Assistent in „Spatial“:** Sein Symbol kreist jetzt mit auf dem Tagesring. Im Vollbild des Grundrisses steht es unten in der Leiste.

### Verbessert

- **Lichtleisten sind halb so dick** und lassen sich viel schmaler und kürzer ziehen, in feineren Schritten.
- **Ausgeschaltete Lichtleisten** sind heller und damit besser zu erkennen.

## 0.45.0 – 2026-12-22

Grundriss und „Spatial“ sind jetzt aus einem Guss: derselbe Look, dieselben Möbel, dasselbe Licht. Dazu weckt ComfyOS deinen Computer auf.

### Neu

- **Der Grundriss im Look von „Spatial“** – in der Ansicht, im Vollbild, im Widget und im Editor: feine Linien, ruhige Möbel, und Lampen leuchten aus einem Punkt in ihrer Farbe. Der Plan zeigt auch die Datenleitungen zu deinen Hubs.
- **23 neue Symbole:** Aquarium, Couchtisch, Dusche, Heizkörper, Hundebett, Kamin, Kleiderschrank, Kochinsel, Kommode, Kratzbaum, Küchenzeile, Monstera, Nachttisch, Pendelleuchte, Regal, Stehlampe mit Dreibein, Stuhl, Sukkulente, Tischlampe, Toilette, Trockner, Wandleuchte und Waschbecken. Alle bisherigen sind neu gezeichnet, die Auswahl ist nach Gruppen geordnet.
- **Aquarium mit Fischen:** In „Spatial“ schwimmen sie. Hängt das Aquarium an einem Stecker, leuchtet es, solange er an ist.
- **Gruppen als echte Leuchte:** Eine Gruppe mit eigenem Symbol, etwa „Spots“, erscheint in beiden Ansichten als diese Leuchte. Größe, Drehung, Breite und Höhe stellst du wie bei einem Gerät ein (Pro).
- **„Spatial“ zeigt jetzt alles aus dem Grundriss:** Treppen, Balkone, Türflügel, Rollläden, Gerätesymbole, Hinweise wie schwache Batterie oder Schloss, Heatmap und Gerätenamen. Heatmap, Namen, Wetter und Effekte schaltest du in der Schaltzentrale unter **Ansicht**.
- **Höhen einstellen** ersetzt „Lampen ausrichten“ und gilt für alles im Plan: Geräte, Gruppen, Möbel und Hubs. **Auf den Boden** und **Auf das Möbel** setzen etwas mit einem Tipp ab, **Zurücksetzen** und **Alle zurücksetzen** stellen die automatische Höhe wieder her.
- **„Spatial“ gehört jetzt zu Basic,** Ansicht und Widget. Pro bleiben darin Heatmap, Wettereffekte und weitere Stockwerke, wie im Grundriss.
- **Widget „Spatial“:** dein Zuhause in 3D auf der Widget-Seite, auf Wunsch mit Heatmap und Wetter.
- **Computer aufwecken** (Wake on LAN) mit dem Plugin „Netzwerk“: Der Computer erscheint als Gerät mit „An“ und „Aus“ und lässt sich überall aufwecken, auch per Flow (**Gerät steuern → Computer aufwecken**).

### Verbessert

- **Eigenes Sprachmodell im Heimnetz leicht einrichten:** Im Plugin „KI-Assistent“ genügt die Adresse des Computers. ComfyOS findet die Modelle von Ollama, LM Studio, llama.cpp und anderen, testet, ob das gewählte antwortet und schalten kann, und sagt sonst, woran es liegt. Ist der Computer aus, bietet der Assistent an, ihn aufzuwecken.
- **Alarmanlage und Wächter haben einen eigenen Reiter:** *System → Alarm & Wächter*, am Handy kurz „Alarm“. Das Schild oben rechts und „Wächter einstellen“ führen direkt dorthin.
- **Symbole in die Länge ziehen** verzerrt nichts mehr: Ein breiteres Sofa bekommt mehr Kissen, ein längerer Tisch mehr Stühle, eine längere Schiene mehr Spots.
- **Kleine Dinge stehen auf Möbeln:** Kaffeemaschine oder Tischlampe stehen in „Spatial“ von selbst auf dem Tisch oder Schrank darunter.
- **„Spatial“ läuft in Firefox deutlich flüssiger,** auch bei Regen.
- **Gerätenamen im Grundriss** überlappen sich nicht mehr: Es stehen so viele da, wie Platz haben, beim Vergrößern kommen die übrigen dazu.
- In kleinen Grundriss-Widgets verdecken die Knöpfe die Wohnung nicht mehr.
- Geräte im Plugin „Netzwerk“ lassen sich nachträglich bearbeiten.

### Behoben

- Lampen am Zwischenstecker blendeten in „Spatial“ als ganze leuchtende Scheibe. Ihr Licht kommt jetzt aus einem Punkt wie bei jeder anderen Lampe.

### Hinweise

- **Ausschalten kann ComfyOS einen Computer nicht.** Wake on LAN muss im BIOS/UEFI und im Betriebssystem eingeschaltet sein und braucht in der Regel ein Netzwerkkabel.
- Gehst du auf eine ältere Version zurück, verliert der Grundriss beim nächsten Speichern dort die neuen Höhen und die Größen der Gruppen.

## 0.44.0 – 2026-12-21

Eine Alarmanlage für jedes Zuhause – auch ohne eigene Sicherheitsgeräte. Und Lampen an einer Steckdose leuchten jetzt auch in „Spatial“.

### Neu

- **Alarmanlage** (*System → Alarmanlage*, in Basic enthalten). Du schaltest in drei Modi scharf – **Abwesend**, **Zuhause**, **Nacht** – und legst fest, welche Melder in welchem Modus zählen.
- **Jedes Gerät kann Melder sein:** Tür- und Fensterkontakte, Bewegungs- und Rauchmelder, aber auch eine Lampe oder Steckdose, die jemand von Hand schaltet, eine Steckdose, deren Verbrauch steigt, ein Taster, ein Lautsprecher oder ein Rollladen. Was ComfyOS selbst schaltet, löst nie aus.
- **Zeit zum Verlassen und zum Unscharfschalten** je Modus. Die Haustür löst mit Verzögerung aus, ein Fenster sofort. Was beim Scharfschalten schon offen ist, wird genannt und übergangen, bis es einmal zu war.
- **Im Alarm:** Push-Nachricht, Licht an oder blinkend, gewählte Steckdosen und Lautsprecher an – zum Beispiel eine Sirene. Nach der eingestellten Dauer steht alles wieder wie vorher, die Anlage bleibt scharf. Ein Modus kann auch still sein (nur die Push-Nachricht).
- **Von selbst scharf:** mit „Abwesend“, täglich zu festen Zeiten oder per Flow. Neue Bausteine **Alarmanlage** (Auslöser und Bedingung) und **Alarmanlage schalten** (scharf, unscharf, Alarm auslösen – etwa als Notruf-Knopf).
- **Code zum Unscharfschalten** (4–8 Ziffern, optional) – auch am angemeldeten Wand-Tablet. Nach fünf falschen Eingaben ist das Feld gesperrt.
- **Überall im Blick:** ein Schild oben rechts, eine Kennzahl in „Klassisch“ und „Spatial“, das Widget „Alarmanlage“ und der Filter „Alarmanlage“ im Ereignisprotokoll. **Probealarm** zeigt 20 Sekunden lang, was passieren würde; auf Wunsch löst auch ein Melder ohne Kontakt aus (Sabotage).
- **Leuchtende Objekte in „Spatial“:** Lampen, Lichterketten und Kerzen ohne eigene Steuerung leuchten jetzt auch in „Spatial“, solange das Gerät an ist, an dem sie hängen – in ihrer Lichtfarbe und Helligkeit, Kerzen flackern, Lichterketten funkeln.

### Behoben

- **Lichtbänder in „Spatial“:** Eine Lampe, die im Grundriss ein anderes lang gezogenes Symbol trägt – etwa ein Lichtband, gezeichnet als „Soundbar“ –, erschien in „Spatial“ als einzelner Punkt. Jetzt ist sie dort ein Lichtband in voller Länge, und ihr Licht fällt wie im Grundriss.

### Hinweise

- Die Alarmanlage ist aus, bis du einen Melder einrichtest; bis dahin ändert sich nichts.
- Sie ist eine Hilfe, kein geprüftes Sicherheitssystem: Sie hängt an Strom, WLAN und deinen Geräten und ruft niemanden zu Hilfe.
- Der Code steht in keinem Backup. Nach dem Einspielen eines Backups ist die Anlage unscharf.

## 0.43.0 – 2026-12-21

Feinschliff an „Spatial“: geradere Leitungen, die Bedienung des Grundrisses und Wind, der ums Haus zieht.

### Neu

- **Details wie im Grundriss.** „Details“ beim gewählten Gerät, Raum oder einer Gruppe öffnet denselben Dialog wie im Grundriss – mit Farbe, Effekten, Szenen und allen weiteren Funktionen. Ein zweiter Tipp oder Enter öffnet ihn direkt, einen Raum ein Doppeltipp.
- **Schnellbedienung in der Anzeige:** Schalter, Rollladen auf/anhalten/zu, Solltemperatur −/+ und Wiedergabe/Pause; dazu Hinweise wie schwache Batterie und das Schloss gesperrter Geräte.
- **Punkteraster am Boden.** Ein dezentes Raster im Tagesring zeigt die Erdoberfläche – so siehst du, welches Stockwerk das Erdgeschoss ist und dass der Keller darunter liegt.

### Verbessert

- **Geradere Leitungen:** lange gerade Strecken, deutlich weniger Knicke, keine Versätze mehr hinter Türen. Bündel bleiben auf ihrer Strecke gleich breit und verzweigen erst kurz vor den Geräten.
- **Lampenhöhe:** Eine Lampe unter 1,50 m steht auf einem Stiel, ihre Leitung endet auf ihrer Höhe statt an der Decke. Ab 1,50 m hängt sie wie bisher.
- **Lichtleisten** sehen aus wie im Grundriss: gleiche Länge, Breite, Richtung, Farbverlauf und Lichtschein. Lang gezogene Deckenleuchten und Spots haben ebenfalls ihre Maße aus dem Grundriss.
- **Wind** zieht seitlich ums Haus statt darüber hinweg; Regen, Schnee und Blätter folgen ihm.
- **Im Keller** bleibt das Wetter sichtbar, gedämpft auf etwa ein Viertel.
- Die Anzeige eines Geräts ist kompakter; nach dem Schließen eines Dialogs bleibt die Auswahl erhalten.

### Behoben

- Nach einem Stockwerkwechsel stand der Niederschlag kurz eine Etage zu hoch oder zu tief.

## 0.42.0 – 2026-12-21

Die Ansicht „Spatial“ wird wohnlich: Möbel und Objekte stehen im Raum, Lampen haben ihre Form und ihre Höhe, ums Haus ist Wetter, und die Pinnwand ist mit dabei. Die Datenleitungen nehmen neue Wege durchs Haus.

### Neu

- **Möbel und Objekte im Raum.** „Spatial“ zeigt Möbel, Plan-Symbole und Objekte an ihrem Platz – schlicht als Körper in passender Höhe: der Tisch flach auf vier Beinen, der Kühlschrank hoch, das Sofa mit Lehne, das Bett mit Kissen. Ziehst du das Haus auseinander, stehen sie auch auf den anderen Stockwerken.
- **Objekte zeigen, ob sie laufen.** Hängt ein Objekt an einem Gerät, steht darüber ein Zeichen: ein gefüllter Punkt mit der aktuellen Leistung, wenn es an ist, ein Ring, wenn es aus ist, ein gestrichelter Ring ohne Kontakt. Ein Tipp auf das Objekt zeigt das Gerät mit seinem Schalter.
- **Zettel der Pinnwand.** Hängt ein Board an einem Objekt – die Einkaufsliste am Kühlschrank –, steht in „Spatial“ ein kleiner Zettel darüber mit der Zahl der offenen Einträge; gefüllt, wenn etwas neu ist. Ein Tipp zeigt die offenen Einträge, „Board öffnen“ öffnet das Board. Von privaten Notizen erscheint nur der Titel.
- **Lampen in ihrer Form.** Pendelleuchte, Deckenleuchte, Stehlampe, Lichtleiste und Spot-Schienen erscheinen in „Spatial“ so, wie sie im Grundriss festgelegt sind, und ihr Licht fällt entsprechend: Eine Lichtleiste wirft einen langgezogenen Lichtfleck mit ihren Farben entlang der Leiste, jeder Spot seinen eigenen Lichtkegel. Je tiefer eine Lampe hängt, desto kleiner ihr Lichtfleck.
- **Lampen ausrichten.** Mit dem runden Knopf unten links in „Spatial“ stellst du die Höhe einzelner Lampen zwischen Boden und Decke ein: Lampe antippen oder aus der Liste wählen, dann mit − und + in 5-cm-Schritten, mit dem Schieberegler oder durch Ziehen mit Maus oder Stift. „Fertig“ speichert die Höhen im Grundriss, „Abbrechen“ verwirft sie, „Zurücksetzen“ gibt einer Lampe ihre Standardhöhe zurück. Der Knopf erscheint, sobald das gezeigte Stockwerk Lampen hat.
- **Wetter in „Spatial“.** Regen, Niesel, Schneeregen, Schnee und Hagel fallen um das Haus und lehnen sich in den Wind; über dem Dach hören sie auf, ins Haus regnet es nicht. Am Boden spritzen Tropfen, in Pfützen ziehen Ringe. Wind mit Böen treibt Windlinien, Blätter und Schneetreiben über das Haus, Wolken ziehen über die Szene und werfen bei Sonne Schatten, Nebel wird mit der Tiefe dichter. Bei Gewitter blitzt es, ab und zu schlägt ein Blitz neben dem Haus ein.
- **Der Boden zeigt das Wetter:** nasser Boden mit Pfützen (in klarer Nacht mit Sternen darin), liegender Schnee, Raureif mit Glitzern und – wenn im Grundriss „Schatten“ an ist – der Schatten des Hauses nach dem Sonnenstand.
- **Sonne und Mond** stehen an ihrem echten Platz am Himmel, der Mond in seiner Phase. Ihr Licht fällt durch die Fenster auf den Boden der Räume; ein Rollladen verkürzt den Lichtfleck. Ein Keller zeigt kein Wetter – wie im Grundriss.
- **Satelliten reichen in andere Stockwerke.** Liegen Geräte eines Satelliten auf einem anderen Stockwerk, führt seine Linie zu ihrem Platz dort; das Stockwerk wird hervorgehoben und das Gerät mit Name und Stockwerk beschriftet. Ein Tipp darauf – oder auf „Stockwerk öffnen“ in der Liste – bringt dich hin, der Satellit bleibt dabei gewählt. Die Liste nennt die Geräte nach Stockwerken geordnet.
- **Die Pinnwand auf dem Tagesring.** Einträge, die heute geschrieben wurden, stehen als Nadel zu ihrer Uhrzeit auf dem Ring; was heute fällig ist, steht gesammelt am Ende des Tages. Private Notizen erscheinen dort nur als „Private Notiz“.
- **Die Pinnwand als Satellit.** Hat ein Board an einem Objekt offene Einträge, kreist die Pinnwand als Satellit mit – auch wenn nichts neu ist. Ein Tipp zieht Linien zu den Objekten, auch auf anderen Stockwerken; die Liste zeigt jedes Board mit Offenem, Neuem und seinem Platz, ein Tipp auf ein Board öffnet es.

### Verbessert

- **Ein Satellit lässt die Szene frei.** Wählst du einen Satelliten, siehst du sofort seine Linien und die leuchtenden Datenleitungen; unten steht nur eine schmale Leiste mit Symbol, Name, Wert, „Liste“ und ✕. „Liste“ klappt die Geräteliste auf und wieder zu – am Handy auch durch Herunterziehen. Ob sie offen ist, bleibt gemerkt, solange der Satellit gewählt ist, auch auf dem Weg in ein anderes Stockwerk. Die Szene rückt nur noch zur Seite, wenn die Liste offen ist, und kein Satellit verschwindet unter der Leiste. Mit der Tastatur steht der Fokus nach der Wahl auf „Liste“, Escape hebt die Auswahl auf.
- **Linien blenden weich ein.** Die Linien eines Satelliten zu seinen Geräten blenden nacheinander ein – die nächste zuerst – und beim Abwählen wieder aus, statt dass Punkte über sie wandern.
- **Jeder Hub führt seine Leitungen selbst durchs Haus.** Das gemeinsame Rückgrat an einer Wand ist ersetzt: Stehen Geräte oder ComfyOS auf einem anderen Stockwerk, läuft die Leitung vom Hub zur Wand, die einer seiner Seiten am nächsten liegt, und dort senkrecht in der Wand nach oben oder unten. Fehlt in einem Stockwerk an dieser Stelle eine Wand, läuft sie unter der Decke oder über den Boden zur nächsten Wand – nie frei durch den Raum.
- **Mittig und gerade durch Türen.** Leitungen gehen mittig und im rechten Winkel durch Türen und Durchgänge – auch durch Türen in schrägen Wänden. Mehrere Leitungen liegen dort eng gebündelt um die Mitte.
- **Engere Bündel.** Parallele Leitungen liegen etwa halb so weit auseinander wie bisher und brauchen viel weniger Platz.
- Die Leitung einer Stehlampe führt nicht mehr über die Decke, sondern von der Lampe gerade hinunter zum Boden.
- Ziehst du das Haus auseinander, zeigen die Lampen der anderen Stockwerke ihre Form vereinfacht: Lichtleisten als Linie, Spots als Punkte auf ihrer Schiene, Stehlampen auf ihrem Fuß.
- Die anderen Stockwerke werden in ruhigen Momenten vorbereitet – das Auseinanderziehen und die Linien in andere Stockwerke sind dann sofort da.
- Die Wetter-Vorschau gilt jetzt auch für „Spatial“. Sparsame Geräte zeigen eine schlankere Fassung, „Bewegung reduzieren“ ein ruhiges Bild des Wetters.
- Das Demo-Haus hat jetzt Sofa, Esstisch, Bett und einen Schreibtisch mit der Pinnwand „Familie“, eine Spot-Schiene in der Küche, eine Lichtleiste am Badspiegel und eine tiefer gehängte Pendelleuchte über dem Esstisch; die Aufgaben „Haushalt“ hängen an der Waschmaschine im Keller, eine davon ist heute fällig.

### Behoben

- Sind die Stockwerke auseinandergezogen, ging ein Klick zum Öffnen manchmal ins Leere oder traf ein anderes Stockwerk. Die wahrscheinlichen Ursachen sind behoben: Ein Klick auf ein Stockwerk öffnet jetzt dieses, ein Klick daneben – auch auf den Hinweis am unteren Rand – das gerade gewählte. Der Hinweis sagt es.
- Steht ein Gerät oder ein Hub direkt an oder knapp hinter der Außenwand (etwa ein Fensterkontakt), läuft seine Leitung nicht mehr außen ums Haus.
- Türen, die im Grundriss aus mehreren Stücken gezeichnet sind, lassen die Leitungen jetzt mittig durch, statt sie am Türrahmen durch die Wand zu führen.

### Hinweise

- Die Höhen aus „Lampen ausrichten“ stehen im Grundriss. Gehst du auf eine ältere Version von ComfyOS zurück, verwirft sie die Höhen beim nächsten Speichern des Grundrisses.
- Lampen in einer Gruppe und Lampen an einem Fenster haben noch keine eigene Höhe.

## 0.41.0 – 2026-12-21

Große Durchsicht: Alle Teile von ComfyOS und alle Plugins wurden systematisch auf Fehler geprüft – die Plugins gegen die öffentlichen Beschreibungen ihrer Geräte und Protokolle. Diese Version behebt, was dabei gefunden wurde.

### Neu

- **Stockwerke auseinanderziehen.** In „Spatial“ zieht der Knopf über der Stockwerksauswahl das Haus auseinander – ebenso weit herauszoomen oder zwei Finger zusammenführen. Jedes Stockwerk zeigt dann seine Räume, sein Licht, seine Geräte und Leitungen; mit Scrollen, Ziehen oder den Pfeiltasten wählst du eines, ein Tipp öffnet es, und das Haus schließt sich wieder um dieses Stockwerk. Wände, Licht und Leitungen wachsen dabei weich herein.
- **Ein Rückgrat durchs Haus.** Stehen ein Gerät und sein Hub auf verschiedenen Stockwerken, laufen ihre Leitungen in „Spatial“ an einer Wand zusammen und von dort – eine Leitung je Hub – senkrecht durch die Stockwerke – auf dem Stockwerk des Hubs führen sie weiter zum Hub. Signale wandern sichtbar durch das ganze Haus.
- **Der Tagesring zeigt den Tag.** Auf dem Ring um das Zuhause steht jetzt, was heute seine Zeit hat: Sonnenauf- und -untergang mit Uhrzeit, Wetterwarnungen als Bogen über ihre Stunden, die Schaltpunkte deines Heizplans als Striche – der nächste mit Uhrzeit und Temperatur.
- **Ereignisse fliegen zum Ring.** Öffnet sich eine Tür, meldet sich ein Bewegungsmelder, drückt jemand einen Taster oder startet ein Flow, fliegt ein Lichtpunkt vom Gerät auf den Tagesring und verglüht dort zur aktuellen Uhrzeit. Zurück bleibt ein Funke, der über drei Stunden verblasst – so füllt sich der Ring mit dem Tag.
- **Kennzahlen je Stockwerk.** Sind die Stockwerke auseinandergezogen, steht neben jedem, wie viele Lampen dort an und wie viele Fenster offen sind.
- **Update als Satellit.** Wartet eine neue Version, kreist in „Spatial“ ein Knopf dafür mit; ein Tipp führt zum Update.
- **Kennzahlen kreisen um das Zuhause.** Die Leiste am unteren Rand von „Spatial“ ist verschwunden: Licht, offene Fenster, Leistung, Wiedergabe und Hinweise ziehen als kleine Knöpfe auf dem Tagesring um das Zuhause. Ein Tipp auf einen Knopf zieht Linien zu den betroffenen Geräten, lässt ihre Leitungen leuchten und listet sie zum Schalten auf; „Alle anzeigen“ öffnet die gewohnte Liste. Das Haus-Symbol führt zur Schaltzentrale.
- Die Demo-Wohnung ist jetzt ein Haus mit Keller, Erdgeschoss, Obergeschoss und Dachgeschoss.
- Tür- und Fensterkontakte (Hue Secure) an der Hue Bridge erscheinen in ComfyOS und melden offen/geschlossen und den Batteriestand sofort.
- Das Drehen am Hue Tap Dial löst in Flows „Drehen nach rechts“ bzw. „Drehen nach links“ aus.
- Mit Pro zeigt der Temperatur- und Heizverlauf auch die letzten 31 Tage.
- Rollläden an der FRITZ!Box lassen sich mit Auf, Zu und Stopp bedienen, und der Flow-Baustein „Temperatur“ stellt FRITZ!DECT-Heizkörperregler auch um einen Betrag wärmer oder kälter.
- Matter-Geräte lassen sich mit dem Text des QR-Codes („MT:…“) koppeln; Matter-Wandschalter und -Wanddimmer erscheinen als Geräte.
- Wassermelder über MQTT werden erkannt, und eigene MQTT-Geräte können ihren Zustand mit anderen Werten melden, als sie Befehle annehmen (z. B. Shelly Plus).
- Neuer Wächter **„Heizungsabgleich gestört“**: Er meldet, wenn der Magenta-Sync der Home Base länger als 30 Minuten nicht klappt (anfangs ohne Push).

### Verbessert

- **Warnungen nur noch von den Wächtern.** „Handlungsbedarf“ und das Warnsymbol unter „Geräte online“ sind verschwunden – auf der klassischen Startseite, in der Leiste und der Schaltzentrale des Vollbilds und unter den Kennzahlen von „Spatial“. Was dort stand (Geräte ohne Kontakt, schwache Batterien, Fehler, Rauchmelder-Alarm, offene Fenster bei Abwesenheit), melden die Wächter in ihrer Kachel „Wächter“ – jeweils nach ihrer Wartezeit, die du unter *System → Wächter* einstellst (ein Gerät ohne Kontakt etwa nach einer Stunde). „Geräte online“ bleibt als einfache Zahl; in der Schaltzentrale listet sie alle Geräte.
- Das Widget „Geräte und Probleme“ heißt jetzt **„Geräte und Wächter“** und zeigt neben den erreichbaren Geräten die Hinweise der Wächter; ein Tipp öffnet sie.
- Ein offenes Fenster bei Abwesenheit erscheint jetzt auch als Hinweis am Fensterkontakt und im Grundriss.

- **Aufgeräumte Leitungen in „Spatial“.** Alle Leitungen liegen jetzt auf einem gemeinsamen Raster und laufen nur noch waagerecht, senkrecht oder im 45°-Winkel. Leitungen mit demselben Weg liegen dicht nebeneinander als ein Band; wer weiter vorn nach links abbiegt, liegt links – so trennen sie sich, ohne sich zu kreuzen. In einer Tür rückt das Band zusammen.
- **Leitungen halten Abstand zu Wänden.** Keine Leitung läuft mehr an einer Wand entlang. Die Leitung einer Deckenlampe oder eines Rauchmelders fährt gerade auf die Wand zu und steigt dort zur Decke.
- **Licht wie im Grundriss.** In „Spatial“ fällt das Licht der Lampen jetzt wie im Grundriss: Wände werfen Schatten, durch offene Türen und Durchgänge fällt ein Lichtkegel in den nächsten Raum, durch Fenster dringt es gedämpft. Farben, Farbverläufe, Helligkeit und laufende Lichteffekte stimmen überein, und ein Wechsel blendet weich über.
- **Licht im Raum.** Das Licht füllt in „Spatial“ auch die Luft zwischen Boden und Lampe und färbt die Wände, die die Lampe sieht.
- Die Wände in „Spatial“ laufen nach oben weich aus.

- Die Sperre nach mehreren falschen Anmeldungen lässt sich nicht mehr mit gleichzeitigen Anfragen umgehen.
- Ein nachgerüstetes Plugin wird nur noch nach Eingabe des ComfyOS-Passworts freigegeben, auch wenn sein Manifest fehlerhaft war oder es vorher ausgeschaltet wurde.
- Lehnt die Telekom-Cloud den Zugang dauerhaft ab, sendet der Magenta-Sync dein Telekom-Passwort nicht mehr bei jedem Abgleich erneut.
- Die Anwesenheit über die FRITZ!Box meldet sich jetzt mit demselben Benutzer an wie das Smart Home und versucht es nach einer Ablehnung erst nach einer Pause wieder, statt die Box mit Fehlanmeldungen zu fluten.
- Zieht die Hue Bridge auf eine neue Adresse um, musst du beim Übernehmen der Adresse die Link-Taste erneut drücken – der gespeicherte Schlüssel geht nie an eine andere Adresse.
- Der KI-Assistent gibt den Ortsnamen deiner Adresse auch dann nicht an den KI-Anbieter weiter, wenn das Wetter nicht abrufbar ist.
- Sonnenauf- und -untergang, die Plugins wie der KI-Assistent bekommen, verraten deinen Ort nicht mehr genauer als auf etwa 100 km.

### Behoben

**Plugins allgemein**

- Ein fehlerhaftes Plugin-Manifest bringt die Plugin-Übersicht nicht mehr zum Absturz, sondern erscheint als Plugin mit Fehler.
- Schnell hintereinander gespeicherte Plugin-Einstellungen lassen eine Verbindung (z. B. MQTT) nicht mehr getrennt zurück.
- Während Matter neu startet, melden die Knöpfe der Matter-Kachel „läuft gerade nicht“ statt eines Serverfehlers.
- Werden die Plugin-Einstellungen insgesamt zu groß, wird die neue Einstellung abgelehnt; die gespeicherten Einstellungen aller Plugins gehen nicht mehr verloren.
- Ein hängendes Plugin hält den Start von ComfyOS, Szenen und Flows nicht mehr auf.
- Nach dem Reparieren eines Plugin-Manifests genügt „Neu suchen“, ein Neustart ist nicht mehr nötig.
- Ein Beiprogramm, das ständig Fehler ausgibt, füllt das Ereignisprotokoll nicht mehr im Sekundentakt.

**Home Base und Magenta**

- Lichtsensoren, Temperatursensoren und Schalter von Hue, die über die Home Base kommen, erscheinen nicht mehr als Lampen, und „Licht aus“ schaltet sie nicht mehr.
- Hue-Farblampen an der Home Base zeigen ihren Zustand wieder richtig und starten beim Einschalten keine Farbschleife mehr.
- Eine gelöschte Heizroutine kommt nicht mehr zurück, wenn die Telekom-Anmeldung gerade fehlschlägt.
- Ist das Netz beim Start kurz weg, wartet der Magenta-Sync nicht mehr 30 Minuten und rät nicht mehr fälschlich, die Zugangsdaten zu prüfen.
- „Wiederverbinden“ meldet bei Geräten im Zustand „unbekannt“ nicht mehr sofort Erfolg, bevor das Gerät zurückgesetzt wurde.
- Die Kachel der Home Base zeigt nicht mehr „Online“, wenn die Home Base nicht mehr erreichbar ist.
- Einzelne Hue-Bewegungsmelder an der Home Base werden wieder mit dem Hue-Plugin zu einem Gerät zusammengeführt, statt als „fehlt“ zu erscheinen.

**FRITZ!Box**

- Rollläden an der FRITZ!Box lassen sich jetzt auch mit Auf, Zu und Stopp (Kachel, Gerätefenster, Flow „Rollladen“) bedienen.
- Der Flow-Baustein „Temperatur“ kann FRITZ!DECT-Heizkörperregler jetzt auch um einen Betrag wärmer oder kälter stellen.
- Farbige FRITZ!DECT-Lampen bekommen nach dem Ende einer Szene und beim Wiederherstellen eines Raums wieder ihre vorherige Farbe.
- Dimmbare FRITZ!-Lampen ohne Farbe schalten jetzt auch in Szenen und im Flow „Licht einstellen“, statt den ganzen Befehl abzulehnen.
- FRITZ!-Lampen, die nur die Farbvorgaben der Box annehmen, bekommen jetzt die nächstliegende Vorgabefarbe, statt den Farbbefehl abzulehnen.
- Ein Gerät, das du in der FRITZ!Box gelöscht hast, gilt nach der eingestellten Wartezeit als abwesend, statt für immer „zu Hause“ zu bleiben.
- Ein in der FRITZ!Box ausgeschalteter Heizkörperregler bleibt aus, wenn du ihn weiter herunterregelst, und Ventil- oder Montagefehler des Reglers werden als Problem am Gerät angezeigt.
- Geschaltete FRITZ!-Geräte springen in der Oberfläche nicht mehr kurz auf den alten Wert zurück, solange die Box den Befehl noch überträgt.
- HAN-FUN-Bewegungsmelder an der FRITZ!Box erscheinen als Bewegungsmelder, Wasser-, Glasbruch- und Erschütterungsmelder als Sensoren mit Alarm, statt als offenes Fenster.

**Hue**

- Bei Hue-Leuchten mit mehreren Lichtteilen (z. B. Spots und Mittellicht) behält jedes Teil seinen eigenen Namen, und beide zeigen sofort, wenn die Bridge die Leuchte nicht mehr erreicht.
- Ein Tastendruck an einem Hue-Schalter geht nicht mehr verloren, wenn die Bridge gleichzeitig ein neues Gerät meldet.
- Eine Hue-Lampe auf kleinster Dimmstufe zeigt 1 % statt „an, 0 %“.

**Sonos**

- Ein ausgeschalteter oder schlafender Sonos-Lautsprecher verschwindet nicht mehr aus der Geräteliste, sondern bleibt als „antwortet nicht“ stehen, bis er wieder da ist.
- „Mitspielen bei …“ in der Sonos-Kachel bietet keine Räume der eigenen Gruppe mehr an.
- Ein Sonos-Subwoofer an einem Stereopaar oder einem einzelnen Lautsprecher heißt jetzt „(Subwoofer)“ statt „(Box 3)“.
- Nach dem Ende von „Ton vom Browser“ steht der Sonos-Raum wieder auf der Musik von vorher (pausiert), statt auf der beendeten Übertragung zu bleiben.

**MQTT**

- Geräte aus Zigbee2MQTT mit eingeschalteter Home-Assistant-Anbindung (Kontakte, Bewegungsmelder, Thermostate, Steckdosen, Rollläden) erscheinen wieder, statt als „nicht unterstützt“ zu gelten.
- Ein Zigbee2MQTT-Gerät, dessen Home-Assistant-Beschreibung ComfyOS nicht lesen kann, kommt jetzt aus der Geräteliste von Zigbee2MQTT, statt zu fehlen.
- Rollläden mit Motorstatus und Lüfter mit Modus-Stufen aus Zigbee2MQTT lassen sich wieder steuern.
- Ein MQTT-Broker, der die Verbindung immer wieder sofort trennt, füllt das Ereignisprotokoll nicht mehr, und sehr große Nachrichten (über 4 MiB) trennen die Verbindung nicht mehr.
- Eigene MQTT-Geräte können ihren Zustand mit anderen Werten melden, als sie Befehle annehmen (z. B. Shelly Plus: „true“/„false“ melden, „on“/„off“ schalten).
- Der Hinweis in der MQTT-Kachel erklärt jetzt richtig, dass Zigbee2MQTT und Tasmota von selbst gefunden werden.
- Wassermelder (z. B. von Aqara, Tuya, IKEA) über MQTT werden erkannt und melden Alarm.
- Tasmota-Sensoren zeigen ihre Werte direkt nach dem Start statt erst nach einigen Minuten, und die Helligkeit in Lux wird gelesen.
- MQTT-Geräte, die entfernt wurden, während ComfyOS nicht verbunden war, verschwinden nach dem Wiederverbinden.

**Matter**

- Ein gesperrter oder abgelehnter Rollladen-Befehl über Matter legt die Matter-Funktion nicht mehr bis zum Neustart lahm, sondern wird dem Controller als Fehler gemeldet.
- Matter-Geräte lassen sich jetzt auch mit dem Text des QR-Codes („MT:…“) koppeln.
- Matter-Befehle, die kurz hintereinander an dasselbe Gerät gehen (etwa „Stopp“ direkt nach „Hoch“), erreichen jetzt alle das echte Gerät und beachten die Gerätesperre.
- „Wärmer“, „kälter“ und schrittweise Farbänderungen aus Matter-Controllern schalten jetzt die echte Lampe und beachten die Gerätesperre.
- Matter-Wandschalter und -Wanddimmer (Matter 1.4) erscheinen jetzt als Geräte in ComfyOS.
- Das Koppeln eines Matter-Geräts meldet sein Ergebnis jetzt zuverlässig, auch wenn das Gerät erst spät gefunden wird.
- Befehle an „Alle Lichter“, Raumlicht und Szenen über Matter melden auch bei vielen Lampen keine Zeitüberschreitung mehr.
- Ist das Matter-Beiprogramm abgestürzt, zeigt die Kachel das jetzt an, statt die Geräte bis zum Neustart als erreichbar zu führen.
- Scheitert das Entfernen eines Matter-Geräts, kommt die Meldung jetzt sofort statt nach 40 Sekunden.

**KI-Assistent**

- Haben mehrere Geräte denselben Namen (etwa „Deckenlampe“ in jedem Raum), schaltet der KI-Assistent bei verschleierten Namen nicht mehr versehentlich die falsche, und Rückfragen nennen den Raum.
- Antworten von Claude und ChatGPT brechen bei längeren Fragen seltener leer oder gekürzt ab.
- Ein Flow mit „KI fragen“ endet rechtzeitig mit einer verständlichen Meldung, die nennt, was schon geschaltet wurde, statt kommentarlos abgebrochen zu werden.
- Eine sehr lange Antwort des KI-Assistenten blockiert die nächste Frage nicht mehr.
- Eine falsch eingetragene Adresse des lokalen Modells führt jetzt zu einem Hinweis statt zu einem internen Fehler.

**Anwesenheit im Netzwerk**

- Ein neu eingetragenes Gerät in der Anwesenheit im Netzwerk gilt nicht mehr sofort als abwesend, wenn es beim ersten Versuch nicht antwortet – so lösen keine falschen „kommt nach Hause“-Abläufe mehr aus.

**Startseite**

- Wenn die Widget-Ansicht nicht geladen werden kann, erscheint jetzt ein Hinweis mit „Erneut versuchen“ statt der leeren Startansicht, über die man versehentlich alle gespeicherten Seiten überschreiben konnte.
- Ein ausgeblendeter Gerätefehler bleibt jetzt ausgeblendet, solange das Gerät ihn meldet, statt nach spätestens 30 Sekunden wieder aufzutauchen.
- Schlägt das Schalten oder Dimmen einzelner Lampen fehl, zeigt die Startseite sofort wieder ihren echten Zustand.
- In der Ansicht „Spatial“ setzt „Ganz zeigen“ die Ansicht jetzt zurück, und „Ansicht“ zeigt nur noch, was dort wirkt.
- In der Ansicht „Spatial“ erscheint das Wetter oben jetzt, sobald es geladen ist, und bleibt aktuell.
- „Herauslösen“ erscheint im Gruppendialog nur noch dort, wo es wirkt, und funktioniert jetzt auch im Grundriss-Widget.
- Der Lautsprecher im Gerätedialog zeigt Titel, Lautstärke und Wiedergabe jetzt live, auch wenn sie anderswo geändert werden.
- Der Verlauf im Dialog „Stromverbrauch“ zeigt bei schnellem Umschalten immer den gewählten Zeitraum.
- Filter und die Umschaltung Kacheln/Liste unter „Geräte“ lassen den Grundriss jetzt unverändert, statt ihn neu aufzubauen und den Zoom zurückzusetzen.
- Geräte-Kacheln, Gerätezeilen und die Filter der Startseite lassen sich jetzt auch mit der Tastatur erreichen und öffnen.
- Lehnt ein Gerät unter „Weitere Funktionen“ einen Wert ab, zeigt das Feld wieder den gültigen Wert.
- In der Vollbild-Ansicht zählt ein Wächter-Hinweis nicht mehr zusätzlich als „Problem“.
- Einheitliche Begriffe: „Kein Kontakt“ statt „Offline“, „Anhalten“ statt „Stop“; der Hinweis im leeren Raum nennt den Weg über System → Grundriss.

**Widgets, Licht und Heizung**

- Das Wetter-Widget sagt jetzt, warum es kein Wetter zeigt (ausgeschaltet, Ort nicht gefunden, Dienst nicht erreichbar), statt endlos „Wetter wird geladen …“ anzuzeigen.
- Der Lichtdialog eines Raums baut sich bei Live-Meldungen nicht mehr ständig neu auf, behält den Tastaturfokus und zeichnet das Farbrad nicht mehr dauernd neu.
- Schlägt das Starten oder Beenden einer Szene fehl, zeigt ComfyOS wieder die Szene an, die wirklich läuft; ein hängender Szenenbefehl gibt nach einer Minute auf.
- „Duplizieren“ meldet jetzt, wenn eine Widget-Seite voll ist, statt die Kopie beim nächsten Laden still zu verlieren.
- Das Pinnwand-Widget zählt Karten in der letzten Kanban-Spalte nicht mehr als offen.
- Das Grundriss-Widget ohne Grundriss führt mit „Grundriss zeichnen“ direkt zum Editor.
- Die Widgets für Ereignisse, Stromverlauf und Flows zeigen einen Ladefehler an, statt leer zu wirken.
- Die Auswahl-Chips im Heizplan und die Raumauswahl im Szenen-Studio lassen sich jetzt per Tastatur bedienen.
- Lampen, die sich nur schalten lassen, zeigen einen zutreffenden Hinweis statt eines Verweises auf die Hue Bridge.
- Heizpläne lassen sich jetzt auch auf älteren iPads (Safari 13) aus einer Datei importieren.

**Grundriss**

- Mehrere Grundriss-Widgets auf einer Seite (eins je Stockwerk) zeichnen jetzt jeweils ihren eigenen Gebäudeschatten, ihre Geräteschatten und ihre Balkone, statt die des ersten Widgets zu übernehmen.
- Ein angedocktes Gerät (Fensterkontakt, Thermostat), das du mit „Vom Plan nehmen“ oder „Löschen“ entfernst, landet wieder unter „Nicht platziert“ und beeinflusst Fenster und Heatmap nicht mehr.
- Rückgängig nach zwei schnell aufeinanderfolgenden Verschiebungen im Grundriss-Editor stellt wieder einen sauberen Zustand her, statt das Gerät irgendwo auf dem halben Weg abzulegen.
- Ein geschlossener Umriss mitten in einem Raum (Säule, Schacht, Raum im Raum) übernimmt nicht mehr Namen und Verknüpfung des umgebenden Raums und lässt sich antippen und auswählen.
- Ein Doppeltipp auf die Startecke eines mit „Raum“ gezeichneten Raums löscht jetzt diese Ecke; der Raum bleibt geschlossen und behält Namen und Verknüpfung.
- Der Schalter „Namen“ über dem Grundriss bleibt jetzt zuverlässig so, wie du ihn gestellt hast.
- Beim Umbenennen eines verknüpften Raums im Grundriss-Editor springt der Cursor nicht mehr mitten im Wort aus dem Feld.
- Im Grundriss-Editor platziert ein Rechtsklick kein Gerät mehr und beginnt keine Zeichnung mehr; langes Halten mit dem Finger beim Zeichnen verwirft die Wände nicht mehr.
- Wenn du eine Wand löschst, verschwinden die Türen, Fenster und Heizkörper darauf mit ihr, statt frei im Plan stehen zu bleiben.
- „Geräte verteilen“ meldet jetzt richtig, wenn schon alle Geräte platziert sind, statt pauschal auf fehlende Home-Base-Räume zu verweisen.

**Spatial**

- In der Ansicht „Spatial“ springt die Kamera nicht mehr alle 30 Sekunden auf die Startansicht zurück, und Punkte, die gerade unterwegs sind, verschwinden nicht mehr.
- Raumnamen in „Spatial“ verlieren den Tastaturfokus nicht mehr, und ein Tippen darauf geht nicht mehr verloren, wenn gerade ein Gerät meldet.
- Wenn du in „Spatial“ ein Gerät, eine Gruppe oder einen Hub antippst, bleiben Zoom und Ausschnitt erhalten, statt herauszuzoomen.
- In „Spatial“ steigen die Datenleitungen zu einem Hub in einem anderen Stockwerk jetzt im Raum darunter auf, statt durch die Haustür und quer durchs Haus zu laufen.
- Bei einer Gruppe, deren Geräte an verschiedenen Hubs hängen, laufen Meldungen in „Spatial“ jetzt zum richtigen Hub und werden dort unter „Netz“ gezählt.
- Das Gruppensymbol in „Spatial“ wechselt seine Farbe jetzt zusammen mit dem Licht, sobald der Befehl angekommen ist.
- Leitungen in „Spatial“ schneiden keine Wände mehr – auch keine schrägen: Sie laufen durch Türen und Durchgänge und queren eine Wand nur dort, wo gar keine Tür in den Raum führt.
- Das Licht der Lampen scheint in „Spatial“ nicht mehr durch Wände, und das Dreieck unter jeder Lampe ist weg.
- Die Ansicht „Spatial“ zuckt nicht mehr: Beim Antippen, Ziehen und Zoomen bleibt sie stehen, wo sie ist, statt zurückzuschwingen; beim Öffnen und nach einer Pause gibt es keinen Ruck mehr.
- „Spatial“ ist auf dem Handy scharf gezeichnet – auch auf Geräten der Stufe „sparsam“.

**Flow-Editor**

- Schlägt das Speichern im Flow-Editor fehl, gehen deine Änderungen beim Verlassen nicht mehr still verloren: ComfyOS versucht es erneut und fragt nach, bevor es sie verwirft.
- Escape im Flow-Editor hebt zuerst nur die Auswahl auf und schließt den Editor erst beim nächsten Druck.
- Die Beschreibung eines Flows hat jetzt ein eigenes Textfeld mit bis zu 1000 Zeichen und lässt sich auch wieder ganz löschen.
- Im Baustein „Gerätestatus“ bleibt die gewählte Eigenschaft samt Schwellwert erhalten, wenn du ein anderes Feld änderst.
- Nach einer Unterbrechung der Verbindung (Handy im Ruhezustand, Neustart) zeigen Flow-Liste und Editor Wartezeiten und Zustände wieder aktuell an.
- Der Flow-Import aus einer Datei funktioniert jetzt auch auf älteren iPads (iPadOS 13).
- Die Flow-Benachrichtigung „Als Hinweis in der geöffneten App“ erscheint jetzt auf jeder Seite, nicht nur auf Startseite, Licht und Flow.
- Kopieren mit Strg+C im Flow-Editor gibt jetzt gleich „Einfügen“ frei und meldet sich als normale Bestätigung statt als Warnung.
- Bausteine aus der Palette und der ▶-Knopf auf einer Karte lassen sich jetzt auch per Tastatur (Enter/Leertaste) nutzen.
- Der Baustein „Play“ als Bedingung zeigt keine überflüssige Beschriftung mehr und heißt auf der Karte „per Play gestartet“.
- Ein fehlgeschlagener Testlauf über ▶ meldet seinen Fehler nur noch einmal.
- Die Flow-Seite spricht jetzt durchgehend von „Flows“ statt von „Automatisierungen“.

**Flows**

- Eine langsame Aktion in einem Flow (etwa „KI fragen“ oder ein HTTP-Aufruf) hält die Auslöser der anderen Flows nicht mehr auf.
- Der Flow-Baustein „HTTP-Aufruf“ bricht nach 15 Sekunden mit „Zeitüberschreitung“ ab, statt bei einem hängenden Ziel endlos zu warten.
- Schaltet ein Flow einen Raum oder „Alle Lampen“ und ist keine Lampe erreichbar, meldet er jetzt einen Fehler (und löst „Flow-Fehler“ aus), statt still „0 Geräte an“ zu melden.
- Zeitpunkt-Auslöser in der Stunde der Zeitumstellung (z. B. 02:30) feuern jetzt genau einmal: im Herbst nicht mehr doppelt, im Frühjahr nicht mehr gar nicht.
- Ein Zeitpunkt-Auslöser geht nicht mehr verloren, wenn ComfyOS kurz vorher neu gestartet wurde.
- Der Auslöser „Intervall“ hält seinen Takt: „alle 10 s“ wird nicht mehr zu etwa alle 12 s.
- „Szene beenden“ mit nur einzelnen Lampen meldet jetzt „zum Beenden Räume oder Gruppen wählen“, statt still nichts zu tun.

**Szenen und Heizpläne**

- Eine Änderung am Heizplan oder an Zuhause/Abwesend, die du machst, während gerade ein Abgleich mit der Magenta-App läuft, geht nicht mehr verloren.
- Eine dynamische Szene färbt nach dem Beenden oder nach einem Szenenwechsel keine Lampen mehr nach.
- Eine Szene, die du auf eine einzelne Lampe legst, bleibt jetzt bestehen, auch wenn im Raum eine dynamische Szene läuft.
- Wer einen Raum ausschaltet, beendet damit auch Gruppen-Szenen des Grundrisses in diesem Raum; sie schalten die Lampen beim späteren Beenden nicht wieder ein.
- Ein Lichteffekt mit „Farbe der Szene“ nimmt jetzt für jede Lampe genau die Farbe, die sie in der Szene hat, auch mit gespeicherter Raumvariante.
- Der Import von Heizplänen versteht jetzt auch Tagesbereiche mit Leerzeichen wie „Mo - Fr“.

**Geräte und Live-Anzeige**

- Entfernte Geräte lösen keine Live-Meldungen, Protokolleinträge oder Flow-Auslöser mehr aus.
- Eine Seite, die mit den Live-Meldungen nicht mitkam, lädt jetzt sofort neu und nicht erst nach einer Pause.
- Änderungen an Geräten, deren Plugin kurz nicht antwortete, erscheinen jetzt sofort, sobald es wieder antwortet.
- Dynamische Szenen wie „Polarlicht“ und „Kerzenschein“ laufen jetzt auch in der Demo-Wohnung.
- Bei verknüpften Geräten (z. B. ein Hue-Bewegungsmelder an der Home Base) zeigt ComfyOS jetzt Batterie, Leistung und Störungen des direkt angebundenen Geräts.
- Die Liste der externen Verbindungen nennt jetzt auch die Push-Nachricht, wenn eine neue ComfyOS-Version gefunden wird.
- Ein Gerät, das zusätzlich über einen Hub verknüpft ist, behält Übernahme, Raum und Namen, auch wenn die Verknüpfung später endet.
- Die Demo-Wohnung wird wieder frisch angelegt und lässt sich starten, auch wenn frühere Demo-Sitzungen anderswo abgemeldet wurden oder abgelaufen sind.

**Verläufe, Backup und Wetter**

- Verlauf, Verbrauch und Ereignisprotokoll laden bei langen Aufzeichnungen deutlich schneller, und ComfyOS bleibt währenddessen bedienbar.
- Bei sehr vielen Messwerten gehen die Aufzeichnungen des laufenden Monats nicht mehr verloren.
- Schlägt das Wiederherstellen eines Backups mittendrin fehl (z. B. bei voller Speicherkarte), bleibt der bisherige Stand vollständig erhalten.
- Nach dem Wiederherstellen eines Backups gelten die Flow-Variablen aus dem Backup und nicht mehr die alten.
- Regen und Schnee auf dem Grundriss zeigen jetzt die tatsächliche Stärke; bisher wirkten sie etwa viermal zu schwach.
- Der Stromverbrauch in kWh ist in der 7- und 31-Tage-Ansicht nicht mehr überhöht und passt zur 24-Stunden-Ansicht.

**Update, Push und Wächter**

- Abgelaufene Push-Anmeldungen von Browsern werden jetzt sofort entfernt und belegen keinen Platz mehr.
- Bricht ein Update ab, entfernt ComfyOS auch die neu hinzugekommenen Dateien wieder und meldet verständlich, ob der alte Stand wiederhergestellt ist.
- Ein zweites Update, das gestartet wird, während eines läuft, wird abgelehnt, statt die Installation zu stören.
- Wächter-Benachrichtigungen lassen sich jetzt auch dann abschalten, wenn früher schon viele Browser sie abgeschaltet hatten.
- Die Push-Nachricht eines Wächters nennt bei Geräten mit eigener Wartezeit jetzt die richtige Dauer.
- Ein abgebrochener Upload eines Update-Pakets hinterlässt keine halbe Datei mehr in der Paketliste.

**System und Einstellungen**

- Nach dem Besuch des Grundriss-Editors unter System löschen Entf/Rücktaste und Strg+Z auf anderen Seiten nichts mehr im Grundriss, und der Reiter „Plugins“ aktualisiert sich wieder live.
- Schalter, „Neu suchen“ und „Speichern“ in den Plugin-Kacheln funktionieren auch beim zweiten Besuch des Reiters „Plugins“ wieder, und Flow merkt sich wieder, welche Gruppen auf- oder zugeklappt sind.
- Die Systemseite öffnet wieder, während das Serversetup läuft. „Dienst einrichten“ zeigt dabei Fortschritt und Protokoll bis zum Ende.
- Nach „Zum Update“ springt die Systemseite nicht mehr bei jeder Einstellung zurück zur Update-Kachel.
- Das Passwort des Umzugspakets wird verdeckt eingegeben, und nach dem Schließen des Dialogs lässt sich dasselbe Paket erneut wählen.
- Die Pinnwand zeigt nach einem Neustart oder einer Verbindungslücke wieder alle Einträge, auch auf einem Wand-Tablet, das nie in den Hintergrund geht.
- Lizenzdateien lassen sich auch auf älteren iPads (iPadOS 13) laden.
- „Angaben kopieren“ auf der Diagnoseseite funktioniert auch über http://comfyos/.
- Der Export des Umzugspakets lädt die Datei jetzt auch in Safari zuverlässig herunter.
- Schlägt das Umschalten von HTTPS, der automatischen Update-Suche oder der Zuordnung Zuhause/Abwesend fehl, zeigt der Schalter wieder den gültigen Zustand.
- Die Filter auf der Seite „Ereignisse“ reagieren sofort und lassen sich per Tastatur bedienen; ein fehlgeschlagenes Löschen eines Logs wird jetzt gemeldet.
- Der Hinweis zu HTTPS empfiehlt jetzt eindeutig das Einschalten.

**Bedienung**

- Der Knopf „Automatisch“ erscheint nur noch beim Anordnen der Kacheln, ein versehentlicher Tipp löscht deine eigene Anordnung also nicht mehr.
- Hinweise legen sich in der Ansicht „Grundriss“, im Vollbild-Grundriss und im Flow-Editor nicht mehr über die Kapsel und die Werkzeugknöpfe.
- Der Knopf zum Ausblenden eines Hinweises im Geräte-Dialog ist leichter zu treffen und zeigt bei Tastaturbedienung einen Fokusrahmen.
- Im Dialog „Schaltzentrale“ ragt die Beschriftung „Ganz zeigen“ auf schmalen Handys nicht mehr aus ihrem Knopf.
- Die Rollladen-Knöpfe Öffnen, Anhalten und Schließen in einer Gerätekachel stehen etwas weiter auseinander und lassen sich sicherer treffen.

**Anleitung**

- Die Anleitung „Erste Schritte“ zeigt den richtigen Weg zum Grundriss-Editor (System → Grundriss).
- README und Wiki sagen jetzt klar: Wetter und Warnungen laden aus dem Internet, sobald du eine Adresse einträgst, und lassen sich abschalten.

### Hinweise

- **Hue Bridge mit neuer Adresse:** Wenn du die Adresse der Bridge änderst, musst du die Link-Taste erneut drücken.
- **Flows:** Der Baustein „HTTP-Aufruf“ bricht nach 15 Sekunden ab. Schaltet ein Flow einen Raum oder „Alle Lampen“ und ist keine Lampe erreichbar, gilt das jetzt als Fehler und löst „Flow-Fehler“ aus.
- **Stromverbrauch:** Die kWh-Werte der 7- und 31-Tage-Ansicht fallen niedriger aus als bisher – die alten Werte waren zu hoch.
- **Wettereffekte:** Regen und Schnee auf dem Grundriss wirken stärker als bisher.
- **Für Plugin-Entwickler:** Die Plugin-API steht bei Revision 10. Ein Passwortfeld im Manifest muss auch unter `secrets` stehen.
- Noch offen aus der Durchsicht, weil sie eine Entscheidung brauchen: Umbenennen von Geräten bis in die Home Base, zusätzliche Regler-Funktionen der FRITZ!Box (Aus/An, Boost, Fenster auf), weitere Matter-Gerätearten und ein stärkerer Schutz der PIN privater Notizen in Backups.

## 0.40.3 – 2026-12-20

Feinschliff an „Spatial“ und am Grundriss-Editor.

### Behoben

- **Leitungen in der richtigen Farbe.** Mit einer eigenen Akzentfarbe zeichnete „Spatial“ Leitungen, Hubs und Auswahl in einer falschen Farbe – aus einem Türkis wurde Orange. Jetzt tragen sie deine Akzentfarbe.
- **Leitungen bleiben in der Wohnung.** Leitungen nahmen bisher gern den Weg durch Haustür und Balkontür außen ums Haus, und in verwinkelten Räumen (ein L-förmiger Flur, eine schräge Wand) schnitten sie quer über die Ecke nach draußen. Jetzt führt kein Weg mehr über draußen, und im Raum laufen die Leitungen um die Innenecken herum.
- **Keine dunklen Streifen im Grundriss-Editor.** Der Plan füllt die ganze Breite seines Rahmens; links und rechts bleibt nichts mehr dunkel stehen.

### Verbessert

- **Schnellere Signale.** Die Punkte laufen in „Spatial“ deutlich zügiger über die Leitungen.
- **Licht mit dem Signal.** Schaltest du eine Lampe, geht ihr Licht in „Spatial“ erst an oder aus, wenn das Signal bei ihr angekommen ist.

## 0.40.2 – 2026-12-20

ComfyOS sagt dir, wenn es eine neue Version gibt – und Gruppen sind in „Spatial“ ein einziges Symbol.

### Neu

- **Hinweis auf eine neue Version.** Unter *System → Update* gibt es den Schalter **Automatisch nach Updates suchen**. Ist er an, fragt ComfyOS einmal täglich bei GitHub nach. Gibt es eine neuere Version, steht auf der Startseite – in jeder Ansicht – der Hinweis „ComfyOS … ist verfügbar“ mit dem Knopf „Zum Update“; das Kreuz blendet ihn auf diesem Gerät aus, bis die nächste Version erscheint. Geräte mit eingeschalteten Benachrichtigungen bekommen dazu einmal je Version eine Push-Nachricht. Auch eine Suche von Hand merkt sich ihr Ergebnis für den Hinweis.

### Verbessert

- **Eine Gruppe ist in „Spatial“ ein Symbol.** Gruppierte Hubs – etwa FRITZ!Box, Hue Bridge und Home Base im Technikschrank – stehen jetzt als ein einziger Kasten mit dem Namen der Gruppe im Raum statt als drei. Tippst du ihn an, zeigt die Anzeige jeden Hub mit seiner Verbindung und der Zahl seiner Geräte; ein Tipp auf einen Hub zeigt seine Einzelheiten. Dasselbe gilt für Gerätegruppen: eine Raute mit der Zahl ihrer Mitglieder statt eines Kranzes aus Punkten – grün, solange eines aktiv ist; wer dazugehört und die Schalter stehen in der Anzeige. Die Leitungen aller Hubs einer Gruppe enden an ihrem gemeinsamen Symbol.

### Hinweise

- **Die automatische Suche ist aus, bis du sie einschaltest.** ComfyOS baut von sich aus weiterhin keine Verbindung ins Internet auf. Mit dem Schalter sieht GitHub einmal täglich deine IP-Adresse und die installierte Version – sonst nichts. Unter *System → Externe Verbindungen* steht die Verbindung dann als „einmal täglich“.

## 0.40.1 – 2026-12-20

Feinschliff an der Ansicht „Spatial“ und Hubs, die sich gruppieren lassen.

### Neu

- **„Klima“ und „Netz“ in Spatial.** Am linken Rand stehen jetzt zwei weitere Anzeigen: das Klima des Zuhauses (Mittel aller Räume, wie viele Heizkörper gerade heizen, wie viele Fenster und Türen offen stehen) und das Netz (Meldungen der letzten Minute, dazu jeder Hub mit der Zahl seiner Geräte – der Balken zeigt, wie viel gerade über ihn läuft; ein Hub ohne Verbindung sagt das). Am Handy bleiben sie ausgeblendet.

### Behoben

- **Geräte hängen am richtigen Hub.** Eine Lampe, die an der Hue Bridge hängt und zusätzlich von der Home Base gelistet wird, zählte bisher zur Home Base – die Hue Bridge zeigte „0 Geräte“. Jetzt gilt dieselbe Zuordnung wie auf der Plugin-Seite: Ein Gerät hängt an dem Hub, der es steuert. Die Leitungen in „Spatial“ laufen entsprechend zur Bridge.

### Verbessert

- **Leitungen suchen ihren Weg durchs Haus.** In „Spatial“ laufen die Leitungen jetzt durch Türen und Durchgänge von Raum zu Raum bis zum Hub, statt quer durch Wände. Nur wo keine Tür eingezeichnet ist, queren sie eine Wand. Im Raum laufen sie wie Kabel an der Wand entlang zur Tür, ohne Umweg über die Raummitte, und kommen gerade und mittig am Hub an.
- **Eine Leitung je Geräteart.** Statt einer Leitung je Gerät hat jeder Hub eine für die Lampen, eine für die Heizungen, eine für die Kontakte und so weiter – die Geräte zweigen davon ab. Die Bänder sind dadurch schmal und liegen enger beieinander.
- **Ruhige Leitungen.** Leitungen, auf denen gerade nichts läuft, sind jetzt dunkel und zurückhaltend. Eine Leitung leuchtet nur auf, solange ein Signal darauf unterwegs ist – oder wenn du ihr Gerät oder ihren Hub auswählst.
- **Runder Übergang an der Wand.** Die Leitung zu einer Deckenlampe oder einem Rauchmelder biegt jetzt auch am Wandfuß im Bogen auf den Boden ab.

- **Hubs in Gruppen.** Home Base, Hue Bridge, FRITZ!Box und ComfyOS lassen sich im Grundriss-Editor jetzt wie jedes Gerät gruppieren – untereinander oder zusammen mit Geräten: einen Hub auf einen anderen Hub, ein Gerät oder eine Gruppe ziehen (und umgekehrt). Die Gruppe zeigt ihre Hubs in der Liste, „Herauslösen“ stellt sie wieder einzeln. In der Ansicht „Spatial“ bleibt jeder Hub einer Gruppe als eigener Kasten neben der Gruppe stehen, die Leitungen laufen weiter zu ihm.

## 0.40.0 – 2026-12-20

Eine neue Ansicht für die Startseite, ein Grundriss-Editor mit eigenem Platz und Hubs, die im Plan stehen.

### Neu

- **Ansicht „Spatial“ (Pro).** Dein Zuhause als räumliches Modell, das sich drehen, kippen und zoomen lässt: Räume leuchten in ihrem Licht und ihrer Temperatur, von jedem Gerät läuft eine Leitung zu seinem Hub, und jede Nachricht siehst du als Lichtpunkt darauf wandern – ein Schaltbefehl hin zum Gerät, eine Meldung zurück, ein Flow, der auslöst. Die Leitungen liegen am Boden und laufen wie Leiterbahnen auf einer Platine: jedes Gerät mit seiner eigenen, die eines Raums eng nebeneinander und mit runden Bögen. Nur zu Geräten an der Decke – Lampen, Rauchmelder – steigt die Leitung an der nächsten Wand hoch und läuft über die Decke. Ein Tipp auf einen Raum holt ihn heran und zeigt Temperatur, Licht und Geräte zum Schalten.
- **Hubs im Grundriss.** Home Base, Hue Bridge, FRITZ!Box und ComfyOS selbst bekommen ein eigenes Symbol, das du wie ein Gerät an seinen Platz im Plan stellst – sie warten im Editor unter „Nicht platziert“. Der Plan zeigt damit, wo die Kästen stehen; die Ansicht „Spatial“ führt die Leitungen dorthin und zeigt auch den Weg zwischen den Hubs und ComfyOS.
- **Gerät an einen Hub hängen.** Ein Gerät ohne eigenen Hub (etwa eines über MQTT oder Matter) hängt an ComfyOS. Im Editor wählst du am Gerät unter „Hängt an“ einen anderen, wenn es in Wirklichkeit dort angeschlossen ist.
- **Startansicht wählbar.** Unter System → Einstellungen → „Startansicht“ legst du fest, womit die Startseite auf diesem Gerät öffnet: Spatial, Klassisch, Klassisch im Vollbild, Widgets – oder wie bisher mit der zuletzt genutzten Ansicht.
- **Grundriss-Editor als eigener Tab.** Der Editor steht jetzt unter System → Grundriss. Der Plan nutzt die ganze Breite unter der Werkzeugleiste; der Tipp zum gewählten Werkzeug steht als Zeile direkt darunter. Am großen Bildschirm schweben die Einstellungen des gewählten Elements über dem Plan – auf der Seite, die es nicht verdeckt.
- **Rechtsklick-Menü im Editor.** Ein Rechtsklick auf Wand, Raum, Tür, Fenster, Treppe, Gerät oder Objekt öffnet ein Menü mit dem, was dort Sinn ergibt – Umbenennen, Löschen, Spiegeln, Art ändern, auf ein anderes Stockwerk setzen. Auf freier Fläche: Rückgängig, Raum aufziehen, Wand zeichnen, Objekt hier aufstellen, Alles auswählen.
- **Werkzeug „Raum“.** Ein Rechteck aufziehen, Namen eingeben, fertig – die vier Wände entstehen von selbst.
- **Raum löschen.** Ein gewählter Raum hat jetzt „Löschen“: Die Wände, die nur ihm gehören, verschwinden samt ihren Türen und Fenstern; Wände zu Nachbarräumen bleiben stehen.

### Verbessert

- **Drei Ansichten statt „Home“ und „Details“.** Die Startseite kennt jetzt **Spatial**, **Klassisch** und **Widgets**. „Home“ ist das Vollbild von „Klassisch“ geworden: Der Knopf „Vollbild“ am Grundriss öffnet es, „Vollbild verlassen“ führt zurück. ComfyOS merkt sich je Gerät, in welcher Form du „Klassisch“ zuletzt genutzt hast.
- **Stockwerke an einer Stelle.** Neben den Stockwerken stehen jetzt ein Stift (umbenennen, löschen) und „+ Stockwerk“ – beides öffnet einen kleinen Dialog, statt weit unten in der Seite zu stehen.
- **Einstellungen des Plans in einem Dialog.** Name, Adresse, Wetter, Warnungen, Schatten, Norden, Heatmap und die Größe der Zeichenfläche liegen gesammelt hinter „Einstellungen“ in der Werkzeugleiste.
- **Aufgeräumte Werkzeugleiste.** Rückgängig und Wiederholen, Raster, Alles, Geräte verteilen, Räume und Einstellungen stehen in einer Zeile unter den Werkzeugen.

### Hinweise

- **Der Knopf „Bearbeiten“ am Grundriss der Startseite ist weg** – den Editor findest du unter System → Grundriss. Die Raumverwaltung („Räume“) bleibt auf der Startseite und steht zusätzlich im Editor.
- Wer bisher „Home“ nutzte, landet weiter dort: Es ist jetzt „Klassisch“ im Vollbild.
- Stell nach dem Update „ComfyOS“ und deine Hubs an ihren Platz (System → Grundriss → „Nicht platziert“). Solange ComfyOS keinen Platz im Plan hat, zeigt die Ansicht „Spatial“ keine Leitungen und weist darauf hin.
- „Spatial“ gehört zu Pro; in Basic zeigt der Knopf, was die Ansicht kann.
- Plugin-Entwickler: Ein Plugin, dessen Geräte an einem Kasten hängen, nennt ihn im Manifest (`"hub": {"name": "…"}`, API-Revision 10).

## 0.39.0 – 2026-12-18

Eine Runde für Stabilität und Tempo – keine neuen Funktionen, dafür soll alles Vorhandene verlässlicher laufen.

### Verbessert

- **Schalten geht schneller.** Ein Tipp auf eine Lampe, Steckdose oder ein Thermostat geht jetzt direkt an das Gerät. Bisher fragte ComfyOS vor jedem Befehl erst alle Plugins nach ihrem Stand – bei der Home Base waren das drei Abfragen vor jedem Schalten.
- **Ein hängendes Plugin bremst die anderen nicht mehr.** Antwortet eine Anbindung gerade nicht, lassen sich die Geräte der übrigen trotzdem sofort schalten.
- **Der Stand stimmt.** Die Startseite fragt den Zustand nur noch einmal zur Zeit ab und lässt sich von einer verspäteten Antwort nicht mehr auf einen alten Stand zurücksetzen.
- **Live-Verbindung erholt sich von selbst.** War das Handy im Hintergrund, das WLAN kurz weg oder ComfyOS neu gestartet, verbindet sich die Seite jetzt selbst wieder und holt nach, was sie verpasst hat – ohne Neuladen.
- **Seiten bauen sich nur einmal auf.** Startseite, Heizplan, Szenen und die Widget-Ansicht erscheinen beim Wechsel sofort und werden nur noch dort neu gezeichnet, wo sich etwas geändert hat. Auch der Start nach dem Anmelden ist kürzer.
- **Kein endloser Ladekreis mehr.** Kommt auf einen Befehl keine Antwort, gibt die Seite nach kurzer Zeit auf und sagt es – statt den Knopf ewig drehen zu lassen.

### Behoben

- Die Menüleiste am unteren Rand wanderte am iPhone manchmal beim Scrollen mit der Seite mit und sprang dann zurück.
- Ein Umzugspaket ließ sich nicht einspielen: Das Passwort kam nie bei ComfyOS an. Außerdem stand im Passwortfeld beim Export und beim Einspielen ein unsinniger Text.
- „Wächter einstellen“ im Wächter-Fenster führte auf die Startseite statt zu den Einstellungen.
- Thermostate der Home Base: Mehrmals „wärmer“ oder „kälter“ kurz hintereinander zählt jetzt vom zuletzt gesetzten Wert weiter.

### Hinweise

- Nach dem Update die Seite einmal neu laden (am iPhone die App schließen und wieder öffnen), damit die neue Oberfläche geladen wird.
- Wandert die Menüleiste am iPhone weiterhin, sag bitte Bescheid, auf welcher Seite und bei welcher Bewegung – der Fehler ließ sich hier nicht nachstellen, behoben ist die wahrscheinliche Ursache.

## 0.38.0 – 2026-12-11

### Neu

- **Wächter-Hinweise löschen.** Neben „Ausblenden“ hat jeder Hinweis jetzt einen Papierkorb, bei mehreren Hinweisen gibt es „Alle löschen“ – in der Kachel „Wächter“ der Startseite und unter *System → Wächter*. Ein gelöschter Hinweis ist auf allen Geräten weg. Hält der Zustand noch an, meldet sich der Wächter nach seiner Wartezeit wieder, auch per Push. „Ausblenden“ versteckt einen Hinweis dagegen, bis alles wieder passt.

### Verbessert

- **Symbol in deiner Akzentfarbe.** Das kleine Symbol im Browser-Tab und das Symbol, das du mit „Zum Home-Bildschirm“ auf iPhone oder iPad legst, tragen jetzt deine Akzentfarbe statt immer Türkis.
- **Farbe gleich beim Start.** Jedes Gerät merkt sich die Akzentfarbe. ComfyOS erscheint damit sofort in deiner Farbe, schon auf der Anmeldeseite.
- **Wächter aufgeräumt.** Unter *System → Wächter* sind jetzt alle Listen eingeklappt, bis du sie öffnest.

### Hinweise

- Ein Symbol, das schon auf dem Home-Bildschirm liegt, behält seine alte Farbe – das legt iOS beim Hinzufügen fest. Für die neue Farbe das Symbol entfernen und in Safari über *Teilen → Zum Home-Bildschirm* neu hinzufügen.
- Das Symbol einer auf Android oder am Computer installierten App bleibt vorerst Türkis.

## 0.37.1 – 2026-12-11

### Verbessert

- **Wächter auf der Startseite.** Direkt neben „Geräte online“ steht jetzt die Kachel „Wächter“. Sie zeigt, wie viele Hinweise gerade anstehen – gelb bei einem Hinweis, rot sobald ein Alarm dabei ist, etwa Frostgefahr oder ein Rauchmelder. Antippen zeigt alle Hinweise; dort kannst du sie auch ausblenden oder mit „Wächter einstellen“ zu den Wächtern wechseln.
- **„Geräte online“ wieder eindeutig.** Die Kachel meldet unter „Handlungsbedarf“ nur noch, was die Geräte selbst betrifft – offline, schwache Batterie, Fehler. Die Hinweise der Wächter stehen daneben in ihrer eigenen Kachel.
- **Auch in der Ansicht „Grundriss“.** In der Schaltzentrale steht die Kachel „Wächter“ neben den übrigen Kennzahlen und erscheint unten in der Leiste, solange ein Hinweis ansteht.
- **Neue Akzentfarbe Rosé.** Unter *System → Akzentfarbe* (Pro) steht jetzt das Rosé des ComfyOS-Logos zur Wahl.
- **Sechs Kennzahlen, sauber verteilt.** Mit Wächtern und Pinnwand stehen die Kennzahlen am Handy zu zweit, auf dem Tablet zu dritt nebeneinander und auf großen Bildschirmen in einer Reihe.

### Behoben

- **Kacheln „Pinnwand“ und „Wächter“.** Ihr Inhalt saß mittig, wenn die Reihe höher war – jetzt beginnt er oben wie bei den anderen Kennzahlen.

### Hinweise

- In der Widget-Ansicht stehen die Hinweise der Wächter weiterhin unter „Handlungsbedarf“.

## 0.37.0 – 2026-12-09

### Neu

- **KI-Assistent.** Sprich mit deinem Zuhause: „Ist irgendwo noch Licht an?“, „Mach das Wohnzimmer gemütlich“, „Wird es heute noch regnen?“. Der Assistent antwortet und schaltet auf Wunsch. Du wählst unter *System → Plugins → KI-Assistent* zwischen Claude, ChatGPT, Mistral und einem lokalen Modell in deinem Heimnetz (Ollama, LM Studio …) und trägst den Schlüssel des Anbieters ein. Danach erscheint oben rechts ein eigener Knopf. Mit dem Schalter der Kachel schaltest du den Assistenten jederzeit aus. Wie alle Plugins ist er in Basic enthalten; die Kosten beim Anbieter trägst du selbst.
- **Du bestimmst, was er darf.** Standardmäßig fragt der Assistent erst nach („Soll ich das ausführen?“), bevor er schaltet; alternativ schaltet er direkt oder nie. Lampen, Steckdosen, Lautsprecher und Szenen sind erlaubt, Rollläden, Solltemperaturen und Zuhause/Abwesend schaltest du bei Bedarf frei. Auf Wunsch sieht er nur ausgewählte Räume. Gesperrte Geräte bleiben gesperrt, jede Schaltung steht im Ereignisprotokoll.
- **Deine Daten bleiben bei dir.** Der Assistent sieht nur Geräte, Räume, Szenen und das Wetter mit Sonnenauf- und -untergang – nie deine Adresse, deinen genauen Standort (nur ungefähre Koordinaten auf etwa 100 km), wer zu Hause ist oder Kennungen deiner Geräte. Bei Cloud-Anbietern gehen statt deiner Namen Ersatznamen wie „Lampe 3“ oder „Raum 2“ hinaus; die Antwort zeigt wieder deine Namen. Gefragt wird nur, wenn du fragst. Unterhaltungen werden nicht gespeichert.
- **KI in Flows.** Der neue Baustein „Plugin-Aktion“ (Basic) gibt einen Text an den Assistenten – etwa „Wenn es draußen dunkel und kalt ist, mach im Wohnzimmer warmes Licht“ – und legt die Antwort auf Wunsch in einer Variable ab. Schalten darf der Assistent in Flows nur, wenn du es eigens erlaubst.

### Verbessert

- **Offenes auf einen Blick.** Fährst du mit der Maus über ein Objekt im Grundriss, das ein Board trägt – etwa den Kühlschrank mit der Einkaufsliste –, zählt die kleine Infoblase jetzt auf, was dort noch offen ist. Bei Kanban gilt alles außer der letzten Spalte („Erledigt“) als offen.
- **Pinnwand auf der Startseite.** Neben „Geräte online“, „Ø Raumtemperatur“ und Co. steht jetzt die Kachel „Pinnwand“: wie viel offen ist und was neu ist. Antippen öffnet die Pinnwand. In der Ansicht „Grundriss“ steht sie in der Schaltzentrale und erscheint unten in der Leiste, sobald etwas Neues da ist.
- **Zurück mit dem Notiz-Symbol.** Ist die Pinnwand offen, bringt dich ein weiterer Tipp auf das Notiz-Symbol oben rechts zurück dorthin, wo du vorher warst.
- **Board im Grundriss direkt von der Pinnwand.** Unter *Board bearbeiten* wählst du jetzt bei „Im Grundriss“, an welchem Objekt das Board hängt – oder stellst es als neues Objekt neben ein Gerät. Der Weg über den Grundriss-Editor bleibt.
- **Aufgeräumte Wächter.** Was die Wächter gerade melden, steht unter *System → Wächter* jetzt in einer eingeklappten Liste „Gerade gemeldet“ – wie die Wächter selbst. Ihr Kopf zeigt die Zahl der Hinweise und mit einem roten oder gelben Punkt, ob ein Alarm dabei ist. Aufklappen zeigt alle Hinweise mit „Ausblenden“.

### Behoben

- **Fläche unter dem Heizverlauf.** Seit der grauen Linie für „Kein Kontakt“ wurde die farbige Fläche unter der Temperaturkurve an solchen Stellen schräg abgeschnitten. Sie reicht jetzt wieder überall bis zur Achse.

### Hinweise

- Der KI-Assistent ist nach dem Update eingeschaltet, sendet aber nichts, solange kein Schlüssel (oder beim lokalen Modell keine Adresse) eingetragen ist. Unter *System → Externe Verbindungen* siehst du, welcher Anbieter aktiv ist.
- Eigene Plugins können ab jetzt Wetter und Sonnenzeiten lesen, einen Knopf in der oberen Leiste mitbringen und Flows Aktionen anbieten (Plugin-API Revision 9).

## 0.36.0 – 2026-12-08

### Neu

- **Wächter.** ComfyOS merkt jetzt, wenn etwas zu lange nicht passt, und sagt es dir. Ein Hinweis kommt erst, wenn der Zustand eine Weile ohne Unterbrechung anhält, und verschwindet von selbst, sobald wieder alles stimmt. Du findest die Wächter unter *System → Wächter*; alle sind in Basic enthalten.
- **Heizung, die nicht tut, was sie soll.** „Raum wird nicht warm“ meldet sich, wenn ein Raum deutlich unter dem Soll bleibt, obwohl sonst alles passt – nicht bei offenem Fenster und nicht bei abgesenktem Soll. „Raum wird zu warm“ meldet sich nur, wenn das Thermostat trotzdem weiter heizt. Dazu kommen „Fenster offen beim Heizen“ und „Frostgefahr“.
- **Raumklima, Geräte und Sicherheit.** Weitere eingebaute Wächter melden hohe oder zu niedrige Luftfeuchte, Rauchmelder-Alarm (sofort), Geräte ohne Kontakt, schwache Batterien, Gerätefehler, gestörte Verbindungen zu einem Plugin sowie offene Fenster und brennendes Licht, während niemand zuhause ist.
- **Eigene Wächter.** Beobachte jeden Messwert oder Zustand, wie du willst: den Gefrierschrank wärmer als −12 °C, die Waschmaschine, die seit Stunden Strom zieht, das Garagentor, das zu lange offen steht. Ein Wächter gilt für ganze Gerätetypen oder für einzelne Geräte.
- **Jedes Gerät darf abweichen.** Im Gerätefenster stehen unter „Wächter“ alle Wächter, die das Gerät beobachten. Mit „Anpassen“ bekommt ein einzelnes Gerät eigene Werte – etwa ein kühleres Schlafzimmer – oder der Wächter lässt es ganz in Ruhe.
- **Hinweise überall, wo du hinschaust:** am Gerät, im Grundriss, unter „Handlungsbedarf“ auf der Startseite und im Ereignisprotokoll (neuer Filter „Wächter“). Mit „Ausblenden“ versteckst du einen Hinweis, bis sich die Sache erledigt hat.
- **Als Push-Nachricht.** Wichtige Wächter senden ihren Hinweis auch aufs Handy. In der Kachel „Wächter“ schaltest du das für jedes Gerät einzeln aus und ein; mehrere Hinweise auf einmal kommen als eine Nachricht.

### Verbessert

- **Heizverlauf ohne Lücken.** War ein Thermostat offline oder sein Plugin nicht erreichbar, zeigt das Diagramm auf der Seite Heizplan dort jetzt eine graue, flache Linie auf dem letzten Messwert statt einer Lücke – mit „Kein Kontakt“ in der Legende und beim Antippen. Eine Lücke bleibt nur, wo ComfyOS selbst nicht lief. Das gilt ab dem Update; ältere Lücken bleiben.

### Hinweise

- Push-Nachrichten der Wächter kommen nur auf Geräten an, auf denen Push unter *System → Benachrichtigungen* eingeschaltet ist. Wer die Hinweise dort nicht möchte, schaltet sie in der Kachel „Wächter“ für dieses Gerät aus.
- Die Wächter kommen in Sicherungen mit.

## 0.35.3 – 2026-12-08

### Verbessert

- **Externe Verbindungen übersichtlicher.** Unter *System → Externe Verbindungen* stehen die Verbindungen ins Internet jetzt in zwei Gruppen: „Aktiv“ und „Aus oder bei Bedarf“. Jede Gruppe lässt sich einklappen; der Punkt an ihrem Kopf zeigt auf einen Blick, ob gerade eine ihrer Verbindungen aktiv ist (grün) oder keine (grau), daneben die Anzahl. Die ruhenden Verbindungen sind anfangs eingeklappt.

## 0.35.2 – 2026-12-08

### Behoben

- **Wind in der Ansicht „Home“.** Neben dem Wetter stehen jetzt wie in den anderen Ansichten die Windrichtung als Pfeil und die Windstärke – sofern die Wettereffekte an sind.
- **Wetter öffnet sich als Fenster.** Ein Tipp aufs Wetter in der Ansicht „Home“ und im Vollbild-Grundriss öffnet dasselbe Fenster „Wetter“ wie in „Details“: am Rechner in der Mitte mit abgedunkeltem Hintergrund, am Handy von unten. Bisher klappten die Angaben in der Zeile auf und schoben sie nach unten.

## 0.35.1 – 2026-12-07

### Verbessert

- **„Objekt“ statt „Verbraucher“.** Was du im Grundriss ohne eigene Steuerung aufstellst – die Stehlampe, das Radio, den Kühlschrank –, heißt jetzt überall „Objekt“.
- **Boards ziehst du auf ein Objekt.** Im Grundriss-Editor stehen Boards der Pinnwand, die noch an keinem Objekt hängen, unter dem Plan in der neuen Gruppe „Nicht verknüpft“. Zieh eines auf ein Objekt – es rastet am nächsten ein, das dabei markiert wird –, oder tipp es an und dann das Objekt. Auf freier Fläche abgelegt, bringt es gleich ein neues Objekt mit. Im Objekt trennst du das Board mit „Trennen“ wieder; „Hängt an“ zeigt nur noch Geräte.
- **Ein Objekt kann an einem Gerät hängen und zugleich ein Board tragen**, etwa der Kühlschrank am Zwischenstecker mit der Einkaufsliste daran. Ein Tipp öffnet das Board.
- **Größeres Fenster für Boards.** Öffnest du ein Board aus dem Grundriss oder einem Widget, ist das Fenster am Rechner deutlich breiter und höher, sodass Kanban-Spalten nebeneinander Platz haben. Am Handy bleibt es das gewohnte Fenster von unten.

### Behoben

- Kanban-Spalten, die nicht ganz passen, zeigen keinen Scrollbalken mehr, sondern laufen am Rand sanft aus – so sieht man, dass es weitergeht. Dasselbe gilt für die Leisten unter dem Grundriss-Editor.

## 0.35.0 – 2026-12-07

### Neu

- **Die Pinnwand.** Ein gemeinsamer Ort für den ganzen Haushalt: Einkaufsliste, Nachrichten an alle, Aufgaben und eigene Notizen. Du erreichst sie über das neue Notiz-Symbol oben rechts; die Zahl daran zeigt, wie viel andere seit deinem letzten Blick neu eingetragen haben.
- **Vier Darstellungen für jedes Board:** eine Liste zum Abhaken, eine Einkaufsliste, Notizzettel nebeneinander und Kanban mit Spalten wie „Offen“, „In Arbeit“, „Erledigt“. Die Darstellung lässt sich jederzeit wechseln, ohne dass ein Eintrag verloren geht.
- **Einkaufsliste in Sekunden.** Auf der leeren Pinnwand legt ein Tipp die Einkaufsliste an. Mehrere Dinge trägst du in einer Zeile ein, getrennt mit Komma („Milch, Eier, Brot“). Abgehaktes wandert nach unten, „Erledigte löschen“ räumt auf, und was ihr zuletzt gekauft habt, steht unter „Zuletzt“ zum Nachtragen mit einem Tipp bereit.
- **Ordner und Reiter.** Boards lassen sich in Ordner sortieren, etwa „Familie“ oder „Haushalt“. Die Boards eines Ordners stehen oben als Reiter, so springst du schnell zwischen ihnen hin und her.
- **Einträge mit allem, was man braucht:** Titel und Text, eine Farbe, ein Fälligkeitsdatum (überfällig wird gelb markiert), oben anheften. Im Kanban ziehst du Karten mit der Maus in eine andere Spalte; am Handy wählst du die Spalte im Eintrag.
- **Private Notizen.** Eine Notiz lässt sich mit einer eigenen PIN schützen. Ohne die PIN kann niemand den Text lesen – auch nicht aus einer Sicherung. Der Titel bleibt sichtbar. Wer die PIN vergisst, kann die Notiz nur noch löschen.
- **Neues sofort sehen.** Schreibt jemand anderes etwas an die Pinnwand, erscheint eine kurze Meldung und die Zahl oben rechts steigt. Was du selbst schreibst, zählt nie als neu.
- **Push-Nachrichten der Pinnwand (Pro).** Neue Einträge kommen auf Wunsch als Push aufs Handy – mehrere kurz hintereinander als eine Nachricht, nie an das Gerät, das geschrieben hat. Pro Gerät abschaltbar, pro Board ebenfalls.
- **Widget „Pinnwand“.** Zeigt die offenen Einträge eines Boards auf der Widget-Startseite; ein Tipp öffnet das Board.
- **Symbole ohne Gerät im Grundriss.** Ein Verbraucher wie ein Kühlschrank oder eine Waschmaschine darf jetzt einfach nur dastehen, ohne an einem Gerät zu hängen. Solche Symbole sind gestrichelt und ruhig gezeichnet, damit man sieht, dass sie nichts schalten.
- **Die Einkaufsliste am Kühlschrank.** Ein Verbraucher im Grundriss kann ein Board der Pinnwand tragen: Bei „Hängt an“ das Board wählen. Gibt es dort etwas Neues, zeigt das Symbol die Anzahl; ein Tipp öffnet die Liste direkt im Grundriss.

### Hinweise

- Nach dem Update die Seite einmal neu laden.
- Damit Push-Nachrichten der Pinnwand nicht an das eigene Gerät gehen, merkt sich ComfyOS, welches Push-Abo zu welchem Browser gehört. Hattest du Push schon vorher eingeschaltet, geschieht das beim nächsten Öffnen von selbst.
- Die Pinnwand ist in der Sicherung enthalten. Private Notizen bleiben darin verschlüsselt.

## 0.34.0 – 2026-12-07

### Neu

- **Ein einheitliches Erscheinungsbild.** Die ganze Oberfläche folgt jetzt einem festen Regelwerk für Farben, Schrift, Abstände, Rundungen, Bewegung und das Verhalten der Bedienelemente. Du merkst es an vielen kleinen Stellen: gleiche Rundungen und Schriftgrößen überall, eine einzige Form für kleine Überschriften, einheitliche Kennzahl-Kacheln und Symbol-Felder.
- **Alles antwortet sofort auf den Finger.** Jeder Knopf, Chip, Reiter und jede Kachel gibt beim Antippen kurz nach – bisher taten das nur die normalen Knöpfe.
- **„An“ sieht überall gleich aus.** Umschalter wie Heatmap, Wetter, Effekte, Namen oder das Raster im Grundriss-Editor leuchten eingeschaltet dezent in der Akzentfarbe. Der kräftig gefüllte Knopf ist jetzt der Hauptaktion einer Ansicht vorbehalten. Szenen-Chips zeigen ihre Auswahl wie alle anderen Chips.
- **Alle Schieberegler im ComfyOS-Stil.** Lautstärke, Tempo eines Effekts, Nordrichtung, Helligkeit eines Verbrauchers und die Regler in den Widget-Einstellungen zeigten bisher den Regler des Browsers.
- **Weniger Bewegung auf Wunsch.** Ist am Gerät „Bewegung reduzieren“ eingeschaltet, gleitet, pulsiert und blendet nichts mehr – nur der Ladekreis dreht sich weiter.

### Verbessert

- **Besser lesbar.** Graue Hinweistexte sind eine Spur heller, die Beschriftung des Hauptknopfs hat mehr Kontrast, und Geräte ohne Kontakt bleiben trotz Abblendung gut lesbar. Mit einer hellen eigenen Akzentfarbe (Pro) bleibt die Schrift auf gefüllten Knöpfen lesbar.
- **Warnungen und Fehler in einem Farbton.** Hinweise, Wetterwarnungen und Fehlermarken nutzten zwei leicht verschiedene Gelb- und Rottöne.
- **Meldungen bleiben so lange, wie man zum Lesen braucht.** Kurze verschwinden nach vier Sekunden, lange und Fehler bleiben länger; ein Tipp schließt sie sofort. „Lade hoch …“ und ähnliche Zwischenmeldungen erscheinen neutral statt gelb.
- **Dialoge mit Tastatur und Screenreader.** Ein Dialog übernimmt den Fokus, Tab bleibt in ihm, Escape schließt nur den obersten, und danach steht der Fokus wieder dort, wo du warst. Die Seite dahinter scrollt nicht mehr mit. Meldungen werden vorgelesen.
- **Sichtbarer Fokus überall.** Wer mit der Tastatur bedient, sieht an jedem Bedienelement denselben Rahmen.
- **Raster am Tablet.** Heizplan, Wiedergabe und Gerätekacheln wechseln bei denselben Breiten auf zwei und drei Spalten wie die übrigen Seiten.

### Behoben

- **Escape in einer Rückfrage** schloss auch den Dialog dahinter und ließ die Rückfrage unbeantwortet.
- **Leiste der Testansicht** war falsch ausgerichtet – ein Stil des Heizplan-Dialogs trug denselben Namen.
- **Gruppenschalter in der Gerätegruppe** zeigte seinen eingeschalteten Zustand nicht an.
- Anführungszeichen in einigen Rückfragen und Hinweisen („…“).

### Hinweise

- Nach dem Update die Seite einmal neu laden.
- Das Aussehen ändert sich an vielen Stellen leicht. Fällt dir etwas auf, das nicht passt oder schlechter bedienbar ist als vorher, ist das ein Fehler.

## 0.33.4 – 2026-12-07

### Neu

- **Heatmap, Effekte und Wetter direkt in der Ansicht „Home“ umschalten.** Die Blase unten im Grundriss trägt drei neue Symbole: Heatmap, Effekte (Licht der Lampen, Schallwellen) und Wetter. Ein Tipp schaltet um, das Symbol leuchtet, solange die Ebene an ist. Bisher ging das nur über „Schaltzentrale“ → „Ansicht“; dort stehen die Schalter weiterhin, zusammen mit „Automatisch drehen“ und den Gerätenamen.
- **Blase im Stil der Umschaltung.** Die Blase unten im Grundriss ist jetzt ein Rechteck mit runden Ecken wie die Umschaltung Home/Details/Widgets oben – Gruppen sind eckig mit Radius, einzelne schwebende Knöpfe rund. Am Handy stehen ihre Symbole enger, die Ränder haben mehr Luft; ist sie doch einmal zu breit, lässt sie sich schieben und blendet an der Seite weich aus.

### Verbessert

- **Seiten stehen beim Wechseln sofort da.** Flow, Ereignisse und System zeigten bei jedem Besuch erst einen Ladekreis und bauten sich dann auf – System in mehreren Schritten. Jetzt erscheint jede Seite, die du schon einmal geöffnet hast, sofort mit ihrem letzten Stand; dahinter wird neu nachgefragt, und geschrieben wird nur noch, wenn sich wirklich etwas geändert hat. Den Ladekreis siehst du nur noch beim ersten Öffnen einer Seite.
- **Startseite zeigt beim Zurückkommen den aktuellen Stand.** Bisher zeichnete sie den Stand von dem Moment, in dem du sie verlassen hast, und korrigierte ihn kurz danach. Jetzt laufen die Gerätewerte auch auf den anderen Seiten weiter mit.
- **Grundriss ohne Nachblenden.** Nach einem Seitenwechsel sind Lampenlicht und Wetter im ersten Bild da, statt eine gute halbe Sekunde nach dem Grundriss einzublenden. Beim Start der App und beim Einschalten der Effekte blenden sie weiter weich ein.

### Hinweise

- Nach dem Update die Seite einmal neu laden.

## 0.33.3 – 2026-12-06

### Verbessert

- **Effekte sind beim Verschieben überall schon da – auf jedem Gerät.** Bisher galt das nur, solange das Bild der Effekte den ganzen Verschiebebereich abdeckte, also in der Gesamtansicht auf einem Gerät mit voller Leistungsstufe. Hineingezoomt, am Handy und in der Stufe „Sparsam“ erschienen Regen, Schnee, Windlinien, Blätter und Wolken am Rand erst nach und nach. Jetzt ist das Bild endlos: Was der Grundriss beim Verschieben auf der einen Seite hinausschiebt, kommt auf der anderen sofort wieder herein – mitten im Fall, mit seiner Spur. Auch beim Herauszoomen bleibt der Rand gefüllt.
- **Größeres Bild der Effekte in der Stufe „Sparsam“.** Auch dort reicht es jetzt über den Verschiebebereich der Gesamtansicht statt nur über das Sichtfeld.
- **Pfützen und Raureif liegen überall, wohin sich der Grundriss schieben lässt** – auch wenn die Ansicht hineingezoomt geöffnet wurde.
- **Jedes Fenster lässt sich wegziehen.** Alle Dialoge tragen oben den Griff, auch am Tablet und am Rechner: daran nach unten ziehen – mit Finger, Stift oder Maus – schließt das Fenster. Kurz gezogen springt es zurück. Das gilt auch für die Kurzinfo eines Raums im Grundriss.

### Hinweise

- Nach dem Update die Seite einmal neu laden.
- Die Hinweise „ComfyOS startet neu“ lassen sich weiterhin nicht schließen – sie warten, bis ComfyOS wieder erreichbar ist.

## 0.33.2 – 2026-12-06

### Verbessert

- **Flüssiger in Firefox.** Grundriss und Vollbild liefen in Firefox auf einem großen Bildschirm nicht rund: Schallwellen und Wetter ruckelten. Vier Ursachen sind behoben – das Lampenlicht wird nicht mehr in jedem Bild neu zugeschnitten, Windlinien, Regen und Schnee werden in kleineren Portionen gezeichnet, das Bild der Effekte hat eine Obergrenze an Bildpunkten, und beim Wechsel zwischen den Seiten wird nichts mehr doppelt angelegt. Gemessen in Firefox auf 2560 × 1295: vorher 45–55 Bilder pro Sekunde mit ungleichmäßigem Takt (in einer Gewitternacht 20–30), jetzt gleichmäßige 60.
- **Schallwellen laufen weich.** Die Ringe eines spielenden Lautsprechers bewegen sich jetzt im selben Takt wie Regen und Wind statt in sichtbaren Schritten.
- **Blätter wiegen im Wind.** Fliegende Blätter drehen sich nicht mehr einfach um sich selbst: Sie gleiten quer zum Wind hin und her, zeigen in ihre Flugrichtung, neigen sich in jeden Schwung und wirbeln einmal herum, wenn sie scharf um eine Ecke ziehen. Sie fliegen ums Haus herum statt in die Wand hinein.
- **Ansicht „Home“ aufgeräumter.** Begrüßung, Knöpfe und Etagen stehen weiter vom Rand weg – innerhalb des Rahmens, den die grünen Ecken andeuten, statt auf seiner Linie.
- **Kurze Hänger stufen nicht mehr dauerhaft zurück.** Wurde es einmal kurz eng, liefen die Effekte bisher bis zum Neuladen sparsamer. Jetzt versucht die Ansicht nach einer halben Minute wieder den vollen Takt und die volle Schärfe.

### Hinweise

- Nach dem Update die Seite einmal neu laden.
- Auf sehr großen Bildschirmen reicht das Bild der Effekte weniger weit über das Sichtfeld hinaus als in 0.33.1 (dort war es für Firefox zu groß); mindestens bleibt der Rand aus 0.32.
- Lief ComfyOS in diesem Browser zuletzt spürbar sparsamer als sonst, unter System → Diagnose die Leistungsstufe einmal auf „Automatisch“ oder „Voll“ stellen.

## 0.33.1 – 2026-12-06

### Neu

- **Heizpläne und Flows exportieren.** Neben „Import“ steht jetzt ein Knopf „Export“ – auf der Seite Heizung und auf der Seite Automatisierungen. Er speichert alle Heizroutinen bzw. alle Flows als Datei, die sich über „Import“ wieder einlesen lässt. Bisher war der Export im Import-Dialog versteckt.

### Verbessert

- **Effekte sind beim Verschieben schon da.** Das Bild mit Wetter, Pfützen, Raureif und Licht reicht jetzt über den ganzen Bereich, in den sich der Grundriss schieben lässt. Was beim Verschieben ins Bild kommt, ist bereits gezeichnet, statt erst nach und nach zu erscheinen. Stark hineingezoomt wäre dieser Bereich zu groß; dann reicht das Bild so weit ums Sichtfeld, wie es das Gerät verkraftet. In der Leistungsstufe „Sparsam“ bleibt es bei der Größe des Sichtfelds.

### Behoben

- **Ansicht „Home“ am iPhone verschiebt sich nicht mehr.** Die Seite mit dem Grundriss ließ sich nach oben schieben, bis Begrüßung und Knöpfe unter der Statusleiste verschwanden, und lag oben leicht verschwommen unter ihr. Die Ansicht steht jetzt fest im Fenster und lässt sich nicht mehr scrollen – verschoben wird nur noch der Grundriss selbst.

### Hinweise

- Nach dem Update die Seite einmal neu laden; eine zum Home-Bildschirm hinzugefügte App einmal schließen und wieder öffnen.

## 0.33.0 – 2026-12-06

### Neu

- **Lampen werfen Licht und Schatten.** Das Licht im Grundriss ist neu gebaut: Jede Lampe leuchtet von ihrem Platz aus genau das an, was sie von dort sieht. Wände werfen Schatten, durch eine offene Tür fällt ein Lichtkegel ins nächste Zimmer, und er wandert mit, wenn die Lampe woanders steht. Ein Raum ist dabei eine klare Grenze: Hinter einer Wand ist es dunkel, an den Wänden gibt es keine hellen Säume und Stufen mehr.
- **Licht durch Fenster und Türen.** Fenster lassen Lampenlicht gedämpft durch – in den Nachbarraum und nach draußen, wo rund um ein erleuchtetes Fenster ein leichter Schein liegt. Eine Tür lässt Licht nur durch, wenn sie offen ist: Meldet ihr Kontakt „geschlossen“, bleibt es dahinter dunkel. Eine Haustür ohne Kontakt gilt als geschlossen, ein Fenster hinter einem geschlossenen Rollladen ebenso.
- **Lampenlicht im Editor.** Beim Bearbeiten des Grundrisses leuchten eingeschaltete Lampen jetzt mit. Ziehst du eine Lampe an einer offenen Tür entlang, siehst du den Lichtkegel dabei durch die Tür wandern – so findest du den richtigen Platz.

### Verbessert

- **Tageslicht durch die Fenster** fällt auf dieselbe Weise in die Räume: Es füllt den Raum des Fensters und scheint durch offene Türen weiter, statt sich um Ecken zu legen.
- **Der Grundriss liegt direkt auf dem Punktraster.** Der zusätzliche Rahmen um den Plan ist entfallen; im Haus verdeckt der Boden der Räume das Raster.

### Hinweise

- Nach dem Update die Seite einmal neu laden.
- Der Schein der Lampen sieht etwas anders aus als bisher: Räume hinter einer geschlossenen Tür oder um eine Ecke bleiben dunkler, dafür ist klar zu sehen, woher das Licht kommt.

## 0.32.3 – 2026-12-06

### Behoben

- **Grundriss ruckelt in Firefox nicht mehr.** Mit Wettereffekten lief die Ansicht „Home“ und der Grundriss im Vollbild in Firefox auf einem großen Bildschirm nur mit 2 bis 10 Bildern pro Sekunde – am stärksten bei Frost, mit eingeschalteten Lampen und bei Sonne. Jetzt sind es im Ruhezustand 60. Am Aussehen ändert sich nichts.

### Verbessert

- **Wettereffekte brauchen weniger Rechenzeit, in jedem Browser.** Was in jedem Bild gleich bleibt (die Aussparung des Hauses, die Schatten in den Sonnenstrahlen, der Schein von Licht und Fenstern), wird nur noch einmal vorbereitet und danach wiederverwendet.

### Hinweise

- Nach dem Update die Seite einmal neu laden.
- Beim Zoomen und beim Schwenken eines vergrößerten Grundrisses kann Firefox weiterhin einzelne Bilder auslassen. Das liegt nicht mehr an den Wettereffekten, sondern am Grundriss selbst, und steht als Nächstes an.

## 0.32.2 – 2026-12-06

### Behoben

- **Menüleiste bleibt am iPhone am unteren Rand.** Auf langen Seiten (Einstellungen, Ereignisse …) rutschte die Leiste beim Herunterscrollen nach oben, sobald Safari seine eigene Leiste einklappte – darunter war Seiteninhalt zu sehen. Die Menüleiste richtet sich jetzt nach der tatsächlich sichtbaren Fläche und bleibt an deren unterem Rand.

### Hinweise

- Nach dem Update die Seite einmal neu laden.

## 0.32.1 – 2026-12-06

### Behoben

- **Menüleiste wandert auf der Systemseite nicht mehr mit.** Auf dem Tab „Plugins“ konnte eine aufgeklappte Geräteliste mit langen Namen oder Werten breiter werden als der Bildschirm des Handys. Auf dem iPhone verschob sich dadurch beim Scrollen die Leiste am unteren Rand mit dem Inhalt. Die Listen bleiben jetzt immer so breit wie ihre Kachel; lange Werte werden umbrochen oder gekürzt.

### Hinweise

- Nach dem Update die Seite einmal neu laden.

## 0.32.0 – 2026-12-06

### Neu

- **Der Grundriss ist jetzt „Home“.** Die Ansicht mit dem Grundriss als Schaltzentrale steht an erster Stelle und heißt **Home**; mit ihr öffnet die Startseite, sobald ein Grundriss gezeichnet ist. Die bisherige Startseite mit Kennzahlen, Raumkarten und allen Geräten ist die Ansicht **Details** gleich daneben, **Widgets** bleibt an dritter Stelle.

### Verbessert

- **Home am Handy aufgeräumt.** Die Begrüßung steht auf Höhe der Ansichten-Umschaltung und damit frei unter Notch und Dynamic Island. Darunter folgt eine Zeile mit Datum, Uhrzeit, Wetter und Wetterwarnung – die Warnung steht nicht mehr in einer eigenen Zeile weiter unten, der Grundriss hat etwas mehr Platz.
- **Wetter und Lichteffekte ohne leere Ränder beim Verschieben.** Die Effekte werden ein Stück über den sichtbaren Ausschnitt hinaus vorbereitet. Ziehst oder zoomst du den Grundriss, ist am Rand schon Bild da, statt dass Regen, Wolken oder Wind dort erst nachträglich auftauchen. Gilt überall, wo sich der Grundriss frei bewegen lässt; sparsame Geräte behalten die bisherige Größe.

### Hinweise

- Eine Ansicht, die du auf einem Gerät schon gewählt hast, bleibt dort eingestellt. Ohne Grundriss öffnet die Startseite weiterhin mit den Details.
- Nach dem Update die Seite einmal neu laden.

## 0.31.2 – 2026-12-06

### Behoben

- **Ruckeln in der Leistungsstufe „Voll“.** Seit 0.31.0 zeichneten die Wettereffekte in dieser Stufe jedes Bild des Bildschirms, egal wie teuer es war. Auf großen Flächen – vor allem in der Ansicht „Grundriss“ am Handy – blieb dem Grundriss selbst zu wenig Zeit: Ziehen und Zoomen stockten. Jetzt richtet sich der Takt nach dem, was das Gerät schafft: so viele Bilder wie möglich, aber nie auf Kosten der Bedienung. Die Qualität der Effekte wird in „Voll“ weiterhin nicht zurückgenommen.

### Hinweise

- Wer es am ruhigsten möchte, bleibt bei „Automatisch“ (*System → Einstellungen → Diagnose dieses Geräts*). Nach dem Update die Seite einmal neu laden.

## 0.31.1 – 2026-12-06

### Neu

- **Zoomen wie in Karten-Apps.** Im Grundriss zweimal tippen und den Finger liegen lassen, dann ziehen: nach unten vergrößert, nach oben verkleinert – um die getippte Stelle. Zweimal tippen ohne Ziehen zeigt wieder den ganzen Grundriss, zentriert. Mit der Maus genauso per Doppelklick. Gilt überall, wo der Grundriss zu sehen ist.
- **„Ganzen Grundriss zeigen“ in der Ansicht „Grundriss“.** Ein runder Knopf oben rechts neben „Aktualisieren“ zentriert den Plan und zeigt ihn wieder in voller Größe.

### Hinweise

- Ein Doppelklick mit der Maus im Vollbild vergrößert nicht mehr, sondern zeigt den ganzen Grundriss. Vergrößert wird mit Doppelklick und Ziehen, dem Mausrad oder den Tasten.

## 0.31.0 – 2026-12-05

### Neu

- **Ansicht „Grundriss“ auf der Startseite.** Neben „Klassisch“ und „Widgets“ gibt es eine dritte Ansicht: der Grundriss als Schaltzentrale. Der Plan steht groß in der Mitte und füllt mit seinem Raster die ganze Fläche; geschaltet wird direkt darauf. Antippen eines Raums zeigt seine Karte mit Raumlicht, Helligkeit, Szenen und Geräten, Antippen eines Geräts sein Menü. Drumherum bleibt es ruhig: Die Kopfzeile entfällt in dieser Ansicht – Gruß, Datum, Uhr und Wetter stehen als Text auf dem Raster, ein Punkt davor zeigt den Verbindungsstatus, rechts stehen die Ansichten und „Aktualisieren“, unten eine einzige Leiste.
- **Leiste und Schaltzentrale.** Die Leiste unten zeigt nur, was gerade zählt: Zuhause/Abwesend, Lampen an, offene Fenster, Leistung, laufende Wiedergabe, Probleme. Jede Zahl öffnet ihre Liste mit den Schaltern der Geräte. „Mehr“ öffnet die Schaltzentrale mit allen Kennzahlen, Zuhause/Abwesend, Ansicht und Vollbild.
- **Automatisch drehen.** Der Grundriss dreht sich in 90°-Schritten, wenn er so größer auf den Bildschirm passt – ein breiter Plan steht am Handy hochkant. Beschriftungen bleiben lesbar, Norden, Sonne und Wind drehen mit. Der Schalter steht unter *Schaltzentrale → Ansicht*; jedes Gerät merkt sich seine Wahl.
- **Dialoge herunterziehen.** Am Handy schließt du jeden Dialog, indem du ihn am Griff oben nach unten ziehst.
- **Rückmeldung sofort.** Jede Taste, die etwas schaltet oder speichert – Lampen, Raumschalter, Szenen, Zuhause/Abwesend, Wiedergabe, Flows, Einstellungen –, zeigt einen drehenden Ring, bis der Befehl durch ist.

### Verbessert

- **Leistungsstufe „Voll“ ohne Bremse.** Wettereffekte, Lampenschein und Schallwellen laufen in dieser Stufe so flüssig, wie das Gerät es schafft; der Bildtakt wird nicht mehr begrenzt und nicht mehr heruntergeregelt. „Automatisch“ und „Sparsam“ arbeiten wie bisher.
- **Raumhelligkeit regelt nur, was leuchtet.** Der Helligkeitsregler eines Raums ändert nur noch die Lampen, die an sind. Ist keine an, schaltet er den Raum mit der gewählten Helligkeit ein.
- **Offene Dialoge bleiben aktuell.** Raum- und Listendialoge zeigen Änderungen sofort, auch wenn jemand anderes schaltet.

### Hinweise

- „Voll“ braucht mehr Strom und Rechenleistung. Für ein Wand-Tablet im Dauerbetrieb bleibt „Automatisch“ die bessere Wahl (*System → Einstellungen → Diagnose dieses Geräts*).
- Die Ansicht „Grundriss“ braucht einen gezeichneten Grundriss; ohne ihn führt sie direkt zum Editor. Beim Bearbeiten steht der Plan immer so, wie er gezeichnet wurde.
- Nach dem Update die Seite einmal neu laden, damit der Browser die neue Oberfläche holt.

## 0.30.3

### Verbessert

- Bedienung antwortet sofort: Schalten, Farbrad und Helligkeit zeigen ihren Zustand ohne Wartezeit.
- Verschieben und Zoomen im Grundriss halten die Effekte nicht mehr an; der Bildtakt richtet sich nach dem Aufwand.
- Der Gerätedialog nennt den Raum nur noch – zugeordnet wird allein im Grundriss.

## 0.30.2

### Behoben

- Eine Szene, die im Lampen-Dialog gewählt wurde, sprang in der Anzeige zurück.

### Verbessert

- Hue-Effekte laufen über die einzelnen Abschnitte eines Lichtstreifens; Strahler haben ein eigenes Symbol.

## 0.30.1

### Verbessert

- Lampenschein im Grundriss neu abgestimmt: schwächerer Hof an der Lampe, kräftigeres Licht im Raum.
- Neue Bilder in README und Wiki.

## 0.30.0

### Neu

- Antippen eines Raums im Grundriss zeigt ihn wie die Raumkarte der Übersicht – mit Raumlicht, Helligkeit, Szenen und allen Geräten.
- Mehrfarbige Lampen und Lichtstreifen zeigen ihre Farben im Grundriss.
- Tasmota-Steckdosen: Zähler am Gerät zurücksetzen.

### Behoben

- Die Zuordnung von Geräten zu Räumen ging in einzelnen Fällen verloren.

Ältere Versionen: siehe die Releases auf GitHub.
