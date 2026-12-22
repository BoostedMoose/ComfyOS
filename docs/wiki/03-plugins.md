# Plugins einrichten

Alle Plugins findest du unter *System → Plugins*. Jede Kachel zeigt Zustand, Schalter und Einstellungen. Ein ausgeschaltetes Plugin zählt nicht mit, und ein fehlerhaftes legt den Rest nicht lahm.

![System → Plugins mit den Kacheln von FRITZ!Box, Philips Hue, Matter, MQTT und Netzwerk](../plugins.png)

**Allgemein gilt:**

- Zugangsdaten gehen nur an Adressen im Heimnetz. Änderst du die Adresse, musst du das Passwort neu eingeben.
- Nach einer abgelehnten Anmeldung wartet ComfyOS, statt es weiter zu versuchen. So sperrt sich kein Konto.
- Gibt es dasselbe Gerät in zwei Plugins (etwa eine Hue-Lampe in der Home Base und an der Bridge), zeigt ComfyOS es nur einmal.

**Übersicht:** [Philips Hue](#philips-hue) · [FRITZ!Box](#fritzbox) · [Home Base](#home-base-magenta-smarthome) · [MQTT](#mqtt-zigbee2mqtt-tasmota-esphome) · [Matter](#matter-alexa-apple-home-google-home) · [Sonos](#sonos) · [Netzwerk](#netzwerk-anwesenheit-computer-aufwecken) · [KI-Assistent](#ki-assistent) · [Eigene Plugins](#eigene-plugins)

---

## Philips Hue

Lampen mit Helligkeit, Weißton, Farbe, Verläufen und Effekten, Steckdosen, Bewegungsmelder mit Temperatur und Umgebungslicht, Tür- und Fensterkontakte (Hue Secure) mit Batteriestand, Schalter (Dimmschalter, Tap Dial, Smart Button, Wandschalter-Modul). Das Drehen am Tap Dial startet Flows („Drehen nach rechts“ bzw. „Drehen nach links“). Änderungen aus der Hue-App kommen sofort an.

1. In der Kachel **Philips Hue** die Adresse der Bridge eintragen (eine verbundene Home Base schlägt sie vor) und **Verbinden** tippen.
2. Die runde Link-Taste oben auf der Bridge drücken, wenn die Kachel darum bittet.
3. Neue Geräte unter „Neu auf der Bridge“ mit Raum übernehmen.

**Gut zu wissen:** ComfyOS ist führend bei den Namen und überträgt sie auf die Bridge. Szenen der Bridge lassen sich unter *Szenen → Import* als Palette übernehmen. Die Hue-Cloud wird nie benutzt. Bekommt die Bridge eine neue Adresse, drückst du beim Verbinden die Link-Taste noch einmal – den Schlüssel bekommt nur die Adresse, an der gekoppelt wurde.

## FRITZ!Box

FRITZ!DECT-Steckdosen mit Verbrauch, Heizkörperregler, Lampen, Rollläden, Kontakte, Temperatur und Luftfeuchte. Die Taster FRITZ!DECT 400 und 440 starten Flows. Auf Wunsch meldet die Box, welche Handys im WLAN sind.

1. In der FRITZ!Box einen eigenen Benutzer anlegen, nur mit dem Recht **Smart Home** (*System → FRITZ!Box-Benutzer*).
2. In der Kachel **FRITZ!Box** Adresse (Vorgabe `fritz.box`), Benutzer und Kennwort eintragen.
3. Für Anwesenheit: In der Box *Heimnetz → Netzwerk → Netzwerkeinstellungen → Zugriff für Anwendungen zulassen* einschalten. Dann in der Kachel **Geräte im Heimnetz laden**, die Handys ankreuzen, speichern.

**Gut zu wissen:** ComfyOS fragt die Box alle 10 Sekunden ab (einstellbar). Ein Tastendruck kommt also bis zu zehn Sekunden später an. Das Kennwort verlässt die Box nie im Klartext.

## Home Base (Magenta SmartHome)

Alles, was die Home Base 2 (QIVICON) verwaltet: Thermostate, Zwischenstecker, Lampen, Rollläden, Fenster-, Bewegungs- und Rauchmelder. Dazu das Anlernen neuer Geräte mit Anleitung je Hersteller.

1. In der Kachel **Home Base** die Adresse (`https://qivicon` oder die IP) und das Passwort der QIVICON-Weboberfläche eintragen.
2. **Verbinden & speichern.** Ein Telekom-Konto ist dafür nicht nötig.
3. Optional den **Magenta-Sync** einrichten (Telekom-Login): Er übernimmt Heizroutinen und Zuhause/Abwesend aus der Magenta-App und hält beides abgestimmt. Gedacht für einen sanften Umstieg.

**Gut zu wissen:** Der Grundriss ist führend. Räume, Umbenennungen und Zuordnungen schreibt ComfyOS in die Home Base, die Magenta-App zeigt sie dann ebenso. Lampen der Home Base lassen sich nur an- und ausschalten. Hue-Lampen laufen mit Farbe über das Hue-Plugin.

## MQTT (Zigbee2MQTT, Tasmota, ESPHome)

ComfyOS meldet sich als Client am Broker an und findet Geräte auf drei Wegen von selbst: Home-Assistant-Discovery (ESPHome und viele andere), die Geräteliste von Zigbee2MQTT und die Discovery von Tasmota.

1. In der Kachel **MQTT** Adresse und Port des Brokers eintragen (meist `1883`, mit TLS `8883`), bei Bedarf Benutzer und Passwort.
2. Bei Zigbee2MQTT mit anderem Basis-Topic als `zigbee2mqtt` dieses eintragen.
3. Gefundene Geräte unter „Neu gefunden“ einzeln oder alle übernehmen.

Geräte ohne Discovery (Shelly, eigene Skripte) legst du mit **Eigenes Gerät anlegen** über ihre Topics an. Meldet ein Gerät seinen Zustand mit anderen Werten, als es Befehle annimmt (z. B. Shelly Plus: „true“/„false“ statt „on“/„off“), trägst du diese unter „Gemeldet bei an / aus“ ein.

**Gut zu wissen:** Fernbedienungen von Zigbee2MQTT sind Taster und starten Flows. Schlösser, Betriebsarten und einstellbare Zahlen stehen im Gerätedialog unter „Weitere Funktionen“ – bei Tasmota-Steckdosen mit Strommessung auch **Zählerstand zurücksetzen**, das den Zähler auf dem Gerät selbst auf null setzt. Vorlagen aus Discovery-Nachrichten werden nie ausgeführt – was ComfyOS nicht lesen kann, steht als „Nicht unterstützt“ in der Kachel.

## Matter (Alexa, Apple Home, Google Home)

ComfyOS wird zur Matter-Bridge: Deine Geräte erscheinen in Alexa, Apple Home und Google Home – egal, über welches Plugin sie kommen. Umgekehrt holst du Matter-Geräte anderer Hersteller in ComfyOS.

1. In der Kachel **Matter** auf **Einrichten** tippen. ComfyOS lädt dafür einmalig Node.js von nodejs.org (rund 36 MB, die Prüfsumme wird kontrolliert). Braucht ein 64-Bit-System.
2. Unter **Für Matter sichtbar** wählen, was die Sprachassistenten sehen sollen: einzelne Geräte, einen Raum, eine Gruppe oder alles. Auch „Wohnzimmer Licht“, „Alle Lichter“, Hausszenen und „Zuhause“ lassen sich freigeben.
3. **Kopplung öffnen** und den Code oder QR-Code in der Alexa-, Home- oder Google-Home-App eingeben („Gerät hinzufügen → Matter“).

**Gut zu wissen:** Kein Skill, kein Konto, keine Portfreigabe. Ein gesperrtes Gerät lässt sich auch per Sprache nicht schalten. Die Bridge ist nicht zertifiziert, die Apps zeigen beim Koppeln einen Hinweis, und einzelne Echo-Modelle lehnen solche Bridges ab. Nach einem Umzug auf neue Hardware muss neu gekoppelt werden.

## Sonos

Ein Gerät je Raum mit Wiedergabe, Lautstärke, Stumm, Titel und Titelbild. Favoriten starten, Räume gruppieren, den Ton des PCs auf den Lautsprecher schicken.

1. In der Sonos-App prüfen: *Konto → Datenschutz & Sicherheit → UPnP* ist an (Vorgabe).
2. In der Kachel **Sonos** auf **Lautsprecher suchen** tippen, oder die Adresse eines Lautsprechers eintragen. Einer genügt, er kennt den ganzen Haushalt.
3. Räume unter „Neu bei Sonos“ übernehmen.

**Ton dieses Rechners:** Das Sende-Symbol auf der Lautsprecherkachel spielt den Ton des PCs auf dem Lautsprecher, einige Sekunden verzögert. Das geht mit Chrome oder Edge am Rechner, wenn ComfyOS über HTTPS geöffnet ist. Wichtig: Während einer Übertragung kann jeder im Heimnetz mithören.

## Netzwerk (Anwesenheit, Computer aufwecken)

Zeigt, ob ein Gerät im Heimnetz erreichbar ist. Typisch: „Handy im WLAN“ heißt „jemand ist zu Hause“.

1. Dem Handy im Router eine feste Adresse geben.
2. In der Kachel **Netzwerk** Name, Adresse und Port eintragen (beim iPhone meist `62078`).
3. **Jetzt prüfen** zeigt, ob das Gerät antwortet.

**Gut zu wissen:** Handys schlafen. Als abwesend gilt ein Gerät deshalb erst nach einer einstellbaren Zeit ohne Antwort (Vorgabe 10 Minuten). Mit FRITZ!Box ist deren Anwesenheit zuverlässiger.

**Computer aufwecken (Wake on LAN):**

1. Wake on LAN im BIOS/UEFI und im Betriebssystem des Computers einschalten. In der Regel braucht er ein Netzwerkkabel.
2. Name und Adresse eintragen, **Computer mit Wake on LAN aufwecken** ankreuzen und einen Port wählen, auf dem der Computer antwortet: unter Windows meist `445` oder `3389`, unter Linux und am Mac `22`.
3. Die MAC-Adresse eintragen – oder leer lassen, solange der Computer an ist: Unter Linux, also auch auf dem Raspberry Pi, findet ComfyOS sie meist selbst.

**Aufwecken** steht dann am Gerät und im Flow-Baustein „Gerät steuern“. Ausschalten kann ComfyOS den Computer nicht.

## KI-Assistent

Beantwortet Fragen zu deinem Zuhause und schaltet auf Wunsch – per Text im Knopf oben rechts oder aus einem Flow.

1. In der Kachel **KI-Assistent** den Anbieter wählen: Claude, ChatGPT, Mistral oder ein lokales Modell im Heimnetz (nächster Abschnitt).
2. Den API-Schlüssel des Anbieters eintragen und speichern. **Verbindung testen** zeigt, ob es klappt.
3. Festlegen, was er darf: erst fragen, direkt oder nie schalten; welche Gerätearten; auf Wunsch nur bestimmte Räume.

**Gut zu wissen:**

- Der Assistent sieht nie deine Adresse, deinen genauen Standort (nur ungefähre Koordinaten auf etwa 100 km für Wetter und Sonnenzeiten), wer zu Hause ist oder Kennungen deiner Geräte. Bei Cloud-Anbietern gehen Ersatznamen wie „Lampe 3“ hinaus.
- Geschaltet wird über ComfyOS: gesperrte Geräte bleiben gesperrt, jede Schaltung steht im Ereignisprotokoll.
- Jeder Schlüssel geht nur an seinen Anbieter. Unterhaltungen werden nicht gespeichert. Die Kosten beim Anbieter trägst du.
- In Flows (Baustein „Plugin-Aktion“) schaltet er nur, wenn „Darf in Flows schalten“ an ist.
- Während du wartest, zeigt das Fenster jeden Schritt. Ein lokales Modell schreibt seine Antwort sichtbar mit, samt Gedanken, falls es welche zeigt.

### Eigenes Modell im Heimnetz

Nichts verlässt dein Zuhause. Es passt jedes Programm mit OpenAI-kompatibler Schnittstelle.

**Auf dem Computer mit dem Modell:**

1. Ein Modell laden, das **Tools** unterstützt – sonst kann es nur antworten. Ab etwa 8 GB Grafikspeicher: Ministral 3 (8B) oder Qwen3 (8B), ab 16 GB Ministral 3 (14B) oder gpt-oss (20B).
2. Das Programm für das Heimnetz freigeben und den Kontext auf mindestens 16.000 Token stellen:

| Programm | Port | Freigeben |
|---|---|---|
| Ollama | 11434 | App: *Settings → Expose Ollama to the network*, dazu *Context length*. Ohne App: Umgebungsvariablen `OLLAMA_HOST=0.0.0.0` und `OLLAMA_CONTEXT_LENGTH=16384`, dann neu starten |
| LM Studio | 1234 | *Developer*: Server starten, in den *Server Settings* „Serve on Local Network“ einschalten |
| llama.cpp | 9931 (früher 8080) | `llama-server -m modell.gguf --host 0.0.0.0 --jinja` |
| vLLM | 8000 | zum Schalten `--enable-auto-tool-choice` und `--tool-call-parser` |
| Andere | verschieden | auf `0.0.0.0` statt `localhost` hören lassen |

3. In der Firewall den Port nur für das **private** Netz erlauben. **Nie im Router ins Internet freigeben.**
4. Im Router einstellen, dass der Computer immer dieselbe IP-Adresse bekommt.

**In ComfyOS** (Kachel **KI-Assistent → Lokales Modell im Heimnetz**):

1. Die Adresse des Computers eintragen, etwa `192.168.178.20`, und **Modelle suchen** tippen. Ein ungewöhnlicher Port gehört dazu: `192.168.178.20:9000`.
2. Modell wählen, **Übernehmen und testen**. Der Test sagt, ob das Modell antwortet, wie schnell und ob es schalten kann – oder woran es liegt.
3. Ist der Computer im Plugin „Netzwerk“ mit Wake on LAN eingerichtet und übernommen, wähle ihn unter **Läuft auf**: Ist er aus, bietet der Assistent an, ihn aufzuwecken.

Die erste Antwort kann ein paar Minuten dauern, weil das Modell erst geladen wird. Ein Flow wartet höchstens 80 Sekunden.

## Eigene Plugins

Eigene Plugins kommen als Ordner nach `data/plugins/`. Nach **Neu suchen** erscheinen sie als Kachel und laufen erst nach deiner Freigabe mit Passwort. Braucht ein Plugin Zugriff auf alle Geräte oder ein eigenes Beiprogramm, nennt die Freigabe-Rückfrage das im Klartext. Anleitung: [Plugins entwickeln](21-plugins-entwickeln.md).
