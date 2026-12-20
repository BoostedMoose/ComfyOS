# Änderungen

Was sich in ComfyOS von Version zu Version ändert – für alle, die es benutzen. Jede Version nennt **Neu**, **Verbessert**, **Behoben** und, wenn nötig, **Hinweise** (was du nach dem Update wissen oder tun solltest). Der Abschnitt einer Version ist zugleich der Text ihres GitHub-Release.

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

- **Die automatische Suche ist aus, bis du sie einschaltest.** ComfyOS baut von sich aus weiterhin keine Verbindung ins Internet auf. Mit dem Schalter sieht GitHub einmal täglich deine IP-Adresse und die installierte Version – sonst nichts. Unter *System → Datenschutz* steht die Verbindung dann als „einmal täglich“.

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

- Der KI-Assistent ist nach dem Update eingeschaltet, sendet aber nichts, solange kein Schlüssel (oder beim lokalen Modell keine Adresse) eingetragen ist. Unter *System → Datenschutz* siehst du, welcher Anbieter aktiv ist.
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

- **Externe Verbindungen übersichtlicher.** Unter *System → Datenschutz* stehen die Verbindungen ins Internet jetzt in zwei Gruppen: „Aktiv“ und „Aus oder bei Bedarf“. Jede Gruppe lässt sich einklappen; der Punkt an ihrem Kopf zeigt auf einen Blick, ob gerade eine ihrer Verbindungen aktiv ist (grün) oder keine (grau), daneben die Anzahl. Die ruhenden Verbindungen sind anfangs eingeklappt.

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
