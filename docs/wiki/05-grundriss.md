# Grundriss

Der Grundriss ist das Herz von ComfyOS. Er zeigt, wo was ist, und er bestimmt die Räume.

![Grundriss-Editor der Demo-Wohnung](../editor.png)

## Zeichnen

Den Editor findest du unter **System → Grundriss**. Änderungen werden sofort gespeichert. Unter dem Plan steht der Tipp zum gewählten Werkzeug; am großen Bildschirm schweben die Einstellungen des gewählten Elements über dem Plan.

| Werkzeug | So geht’s |
|---|---|
| **Raum** | Ein Rechteck aufziehen und den Raum benennen – die vier Wände entstehen von selbst. Der schnellste Weg zu einem neuen Raum. |
| **Wand** | Punkt für Punkt zeichnen. Jede rundum geschlossene Fläche wird ein Raum. Eine Wand auswählen und die Mitte ziehen macht einen Bogen. Ein Rechtsklick bricht das Zeichnen ab; im Dialog „Raum benennen“ entfernt **Abbrechen** den gerade gezeichneten Raum wieder. |
| **Tür, Fenster** | Auf eine Wand ziehen. Türen und Fenster lassen sich spiegeln und auf die andere Wandseite setzen. |
| **Durchbruch** | Eine Öffnung ohne Tür, etwa zwischen Küche und Wohnzimmer. |
| **Heizkörper** | Auf eine Wand ziehen, dann ein Thermostat daraufziehen. |
| **Treppe** | Von der untersten zur obersten Stufe ziehen. Breite und Richtung lassen sich danach ändern. |
| **Balkon** | Balkon oder Terrasse: Ecke für Ecke antippen, der erste Punkt schließt die Fläche. Sie liegt außen – Regen und Schnee fallen auch darauf. Als Boden wählst du Holz, Fliesen oder glatt. |
| **Objekt** | Etwas ohne eigene Steuerung, etwa die Stehlampe am Zwischenstecker, die Lichterkette, das Radio oder der Kühlschrank: antippen, wo es steht, dann Art und das Gerät wählen, an dem es hängt. Siehe [Objekte](#objekte). |
| **Auswählen** | Antippen bearbeitet. Rahmen aufziehen, Umschalt- oder Strg-Klick und **Alles** (Strg+A) wählen mehrere Teile – dann gemeinsam verschieben oder skalieren. |
| **Raster** | Einrasten am Raster an- und abschalten. An Wandecken rastet der Editor immer ein. |

**Rechtsklick** öffnet ein Menü zu dem, was unter dem Zeiger liegt: Umbenennen und Löschen beim Raum, Begradigen bei der Wand, Spiegeln und Art ändern bei Tür und Fenster, Richtung tauschen bei der Treppe, „Vom Plan nehmen“ oder ein anderes Stockwerk beim Gerät. Auf freier Fläche bietet es Rückgängig, die Werkzeuge, „Objekt hier aufstellen“ und „Alles auswählen“.

**Raum löschen:** Raum antippen und **Löschen** wählen (oder per Rechtsklick). Wände, die nur diesem Raum gehören, verschwinden mit ihren Türen und Fenstern; Wände zu Nachbarräumen bleiben.

**Stockwerke:** In der Zeile der Stockwerke legt **+ Stockwerk** ein weiteres an (Pro), der Stift daneben benennt das gewählte um oder löscht es.

**Einstellungen** in der Werkzeugleiste sammelt, was für den ganzen Plan gilt: Name des Zuhauses, Adresse, Wetter und Warnungen, Schatten und Norden, Heatmap und die Größe der Zeichenfläche in Kästchen. Wie groß ein Kästchen ist, bestimmst du selbst – etwa ein halber Meter.

## Hubs

Home Base, Hue Bridge, FRITZ!Box und ComfyOS selbst haben ein eigenes Symbol im Plan. Sie warten im Editor unter **Nicht platziert** und werden wie ein Gerät an ihren Platz gezogen – auch wenn es dazu kein Gerät in der Liste gibt. Der Plan zeigt so, wo die Kästen im Haus stehen; ein Tipp nennt, wofür die Marke steht. Die Ansicht „Spatial“ führt die Leitungen der Geräte dorthin.

Hubs lassen sich wie Geräte zu **Gruppen** zusammenfassen: einen Hub auf einen anderen Hub, auf ein Gerät oder auf eine Gruppe ziehen – etwa alles, was im Technikschrank steht. In „Spatial“ steht eine Gruppe als ein einziges Symbol im Raum – ihre Hubs und Geräte zeigt die Anzeige, wenn du es antippst.

Ein Gerät ohne eigenen Hub hängt an ComfyOS. Ist es in Wirklichkeit an einem der Kästen angeschlossen, wählst du im Editor am Gerät unter **Hängt an** den passenden.

## Objekte

Nicht alles im Haus ist smart. Die Stehlampe hängt am Zwischenstecker, die Lichterkette am Schaltaktor, das alte Radio an der Steckdosenleiste. Mit dem Werkzeug **Objekt** stellst du solche Dinge dorthin, wo sie wirklich stehen. Sie machen den Grundriss realistischer und sind nur für das Bild da: In Listen, Szenen und Flows erscheinen sie nicht. (Bis Version 0.35.0 hießen sie „Verbraucher“.)

- **Verknüpfen:** Unter „Hängt an“ wählst du das Gerät, das ComfyOS schaltet. Ist es an, ist auch das Objekt an. Hängen drei Lampen am selben Stecker, leuchten alle drei.
- **Nur ein Symbol:** Mit „Nichts – nur ein Symbol“ steht das Objekt einfach da, etwa Kühlschrank oder Waschmaschine. Es ist gestrichelt und ruhig gezeichnet, damit man sieht, dass es nichts schaltet.
- **Mit einem Board der [Pinnwand](14-pinnwand.md):** Boards, die noch an keinem Objekt hängen, stehen im Editor unter dem Plan bei **Nicht verknüpft**. Zieh eines auf ein Objekt – es rastet am nächsten ein, das dabei markiert wird –, oder tipp es an und dann das Objekt. Auf freier Fläche abgelegt, bringt es gleich ein neues Objekt mit. So hängt die Einkaufsliste am Kühlschrank; Neues zeigt das Symbol als Zahl. Im Objekt löst **Trennen** das Board wieder. Ein Objekt darf zugleich an einem Gerät hängen und ein Board tragen.
- **Arten:** Lampe, Lichterkette und Kerzen leuchten mit einstellbarer Helligkeit – in einem Weißton von Kerzenlicht bis Kaltweiß oder in einer eigenen Farbe. Eine Lichterkette funkelt, Kerzen und Kamin flackern, Radio und Fernseher senden Schallwellen. Ventilator, Heizgerät und andere Geräte zeigen nur an oder aus.
- **Aussehen:** als Kreis mit einem Zeichen deiner Wahl – Glühbirne, Stecker, Lautsprecher, Flamme und andere – oder mit einem Symbol in Draufsicht (Pro), das sich frei drehen und skalieren lässt. Das Leuchten zeigt die Ansicht mit eingeschalteten **Effekten**.
- **In der Ansicht** öffnet Antippen das Board des Objekts oder, ohne Board, das Gerät, an dem es hängt – dort schaltest du es.
- **In „Spatial“** steht ein Objekt als schlichter Körper im Raum. Darüber zeigt ein Punkt, ob sein Gerät läuft, und ein Zettel die offenen Einträge seines Boards ([Startseite](04-startseite-und-widgets.md#ansicht-spatial-pro)).

## Stockwerke

Ein Haus mit Keller, Obergeschoss oder Dach zeichnest du als mehrere Stockwerke. Gezeigt und bearbeitet wird immer eines.

- **Anlegen:** Im Editor **+ Stockwerk** antippen, die Lage wählen (ganz oben oder ganz unten) und entscheiden, ob der Grundriss des gezeigten Stockwerks übernommen wird oder du leer anfängst. Übernommen werden Wände, Türen, Fenster, Heizkörper und Balkone, keine Geräte.
- **Orientierung:** Beim Zeichnen scheint das Stockwerk darunter gestrichelt durch, und neue Punkte rasten an seinen Wänden ein. **Durchscheinen** und **Einrasten** schalten beides ab.
- **Wechseln:** Im Editor über die Leiste **Stockwerk**, sonst mit den zwei Pfeilen über dem Plan und im Vollbild. Jedes Gerät merkt sich, welches Stockwerk es zuletzt gezeigt hat – ein Tablet im Obergeschoss bleibt dort.
- **Treppen:** Eine Treppe erscheint im Stockwerk darüber von selbst als Abgang – mit Schatten, der nach unten tiefer wird. Antippen wechselt das Stockwerk: die Treppe führt nach oben, der Abgang nach unten. Treppen dürfen übereinander liegen wie in einem Treppenhaus; dann teilen sich Aufgang und Abgang die Fläche.
- **Name und Löschen:** Der Stift neben den Stockwerken benennt das gewählte um oder löscht es. Die Geräte eines gelöschten Stockwerks sind wieder unplatziert.
- **Geräte:** Ein Gerät steht immer nur auf einem Stockwerk. Zum Umziehen das Gerät im Editor antippen und unter **Stockwerk** ein anderes wählen.
- **Widget:** Das Grundriss-Widget wechselt das Stockwerk mit Knöpfen im Widget – oder zeigt ein festes. Für die ganze Übersicht legst du je Stockwerk ein Widget an.

Ein Keller zeigt kein Wetter. Weitere Stockwerke gehören zu Pro, Balkone und Terrassen zu Basic.

## Geräte platzieren

- Nicht platzierte Geräte stehen unter dem Plan. Antippen oder in den Plan ziehen.
- **Andocken:** Ein Fensterkontakt oder Rollladen auf einem Fenster oder einer Tür und ein Thermostat auf einem Heizkörper sitzen als Punkt mittig am Element. An einem Element haben bis zu vier Geräte Platz – etwa Kontakt und Rollladen am selben Fenster; ihre Punkte liegen nebeneinander. Entlang des Elements gezogen wandert ein Punkt mit und rastet an den Enden und in der Mitte ein, dazwischen bleibt er, wo du ihn loslässt (mit Umschalttaste ohne Einrasten) – so liegen Punkte von Fenster und Heizkörper nicht mehr übereinander. Wegziehen löst ihn wieder.
- **Gerätegruppen:** Mehrere Geräte zu einem Punkt zusammenfassen, etwa die zwei Lampen über dem Sofa.
- **Symbole:** Jedes Gerät erscheint als Kreis mit dem Zeichen seiner Art – der Rand ist grün, wenn es an oder aktiv ist, bei einer Lampe zeigt er ihre Farbe. Oder du gibst ihm ein eigenes Symbol in Draufsicht (Pro): über 50 Möbel, Lampen und Geräte, nach Gruppen geordnet. Ein farbiger Punkt an der Ecke zeigt den Zustand.
- **Größe und Drehung:** Im Editor zieht die Ecke des Rahmens die Größe, die Mitte rechts die Breite, die Mitte unten die Höhe; der Knopf über dem Rahmen dreht (er rastet bei 45° ein, mit Umschalttaste in 15°-Schritten). Nichts verzerrt: Ein breiteres Sofa bekommt mehr Kissen, eine längere Schiene mehr Spots.
- **Gruppen** erscheinen als Raute mit der Anzahl – oder als Symbol, etwa „Spots“: Dann zeigen beide Ansichten sie als diese Leuchte, in den Farben ihrer Lampen.
- **Höhe:** Wie hoch etwas hängt oder steht, seine vertikale Größe und die Richtung des Lichts stellst du in der Ansicht „Spatial“ mit **Höhen einstellen** ein ([Startseite](04-startseite-und-widgets.md#ansicht-spatial-pro)). Das zieht mit auf ein anderes Stockwerk; wird ein Gerät neu platziert oder in eine Gruppe gezogen, fällt es weg.

Ein Gerät gehört zu dem Raum, in dem es steht. Mit Home Base schreibt ComfyOS Räume und Zuordnungen auch dorthin.

## Was der Grundriss zeigt

![Grundriss der Demo-Wohnung mit Heatmap: Heizkörper leuchten nach gemessener Temperatur, draußen Regen und Wind](../heatmap.png)

- **Zustände:** an/aus, offen, kein Kontakt, Batterie schwach, Gerätefehler, Alarm, gesperrt.
- **Temperaturen:** Name und Durchschnitt stehen in jedem Raum.
- **Heatmap:** Heizkörper leuchten nach gemessener Temperatur. Die Skala reicht vom niedrigsten bis zum höchsten Wert deines Heizplans. Ein offenes Fenster drängt die Wärme mit pulsierender kalter Luft zurück.
- **Schatten nach Sonnenstand:** Das Haus wirft tagsüber einen Schatten, nachts liegt ein weicher Hof darum. Dafür stellst du im Editor einmal ein, wo Norden ist.
- **Lampenschein:** Jede Lampe, die an ist, leuchtet im Plan in ihrer echten Farbe – Weißton, Farbe, Szene oder Farbverlauf. Das Licht kommt aus einem Punkt, bei mehreren Spots aus jedem einzelnen und bei einer Lichtleiste aus ihrer ganzen Länge; ein Farbverlauf liegt entlang der Leiste. Leuchten zwei Lampen einer Gruppe aus einer Leuchte nach oben und nach unten, zeigt die Leuchte die Farbe der oberen und der Boden das Licht der unteren. Wände werfen Schatten, durch eine offene Tür fällt ein Lichtkegel ins nächste Zimmer, Fenster lassen das Licht gedämpft durch – auch nach draußen, wo ein leichter Schein ums Fenster liegt. Eine Tür mit Kontakt lässt Licht nur durch, wenn sie offen ist. Im Editor leuchten die Lampen mit, damit du beim Verschieben siehst, wohin ihr Licht fällt. Gedimmte Lampen leuchten schwächer, Lichteffekte wie Kerze oder Feuer flackern. Auf einem Hue-Lichtstreifen mit Farbverlauf spielt ein Effekt über die ganze Länge – Kaminfeuer in Rot- und Bernsteintönen, Prisma als wandernder Regenbogen, Funkeln mit aufblitzenden Punkten. Auch [Objekte](#objekte) leuchten so, mit ihrer festen Farbe und Helligkeit.
- **Datenleitungen** (Pro): Feine Linien führen von jedem Gerät zu seinem Hub und leuchten auf, wenn es etwas meldet.
- **Schallwellen:** Spielt ein Lautsprecher, gehen von ihm Schallwellen aus, die an den Wänden enden. Surround-Boxen, Sub und die zweite Box eines Stereopaars spielen mit, sobald ihr Raum spielt.
- **Wettereffekte:** Regen, Schnee, Hagel, Nebel, Wolken, Gewitter, Frost, Sonnenlicht und Wind als Strömung ums Haus. Alle Effekte folgen ihrem eigenen Messwert und mischen sich – Sonnenstrahlen bei einem Schauer, je nach Bewölkung, Dunst neben Regen, der Mond in Wolkenlücken. Tagsüber ist die Umgebung heller, Sonnenstrahlen kommen und gehen, wandern mit den Wolken und enden am Haus; ab 4 °C setzt ganz zart Raureif ein, der bis 0 °C dichter wird – im Eis spiegelt sich ganz schwach der Himmel –, in Pfützen spiegeln sich ziehende Wolken, und Tropfen schlagen Wellen hinein; Sterne und Sternschnuppen zeigen sich nur in diesen Spiegelungen. Durch die Fenster fällt Licht: tagsüber ein heller Schein, bei Sonne ein Lichtfleck auf dem Boden – kurz bei hoher, lang bei tiefer Sonne –, in klaren Nächten je nach Mondphase ein schwacher Mondschein; ein Rollladen verkürzt den Lichtfleck und hält das Licht geschlossen ganz draußen, das Tageslicht breitet sich weich im Raum aus und fällt durch offene Türen in den Nachbarraum. Bei Hitze flimmert die Luft an den Wänden in der Sonne. Ein Pfeil oben rechts zeigt Windrichtung und Stärke. Schalter **Wetter** über dem Plan, zwei Stärken in den Einstellungen. Dasselbe Wetter zeigt die Ansicht „Spatial“ im Raum um das Haus.

Für Wetter, Warnungen und Sonnenstand trägst du im Editor eine **Adresse** ein. Übertragen werden nur Postleitzahl oder Ort und auf etwa einen Kilometer gerundete Koordinaten, nie die Straße.

## Bedienen

- Antippen eines Geräts öffnet sein Menü, Antippen eines Raums seine Details – mit allen Schaltern wie in der Übersicht: Raumlicht, Helligkeit, Szenen und die Bedienung jedes Geräts.
- Plus/Minus, zwei Finger oder Strg+Mausrad zoomen. Wie in Karten-Apps: zweimal tippen (oder klicken), halten und ziehen zoomt – nach unten größer, nach oben kleiner. Zweimal tippen ohne Ziehen oder **Ansicht zurücksetzen** zeigt wieder alles.
- **Vollbild** macht den Plan zur Schaltzentrale der Startseite und dreht ihn auf Wunsch automatisch passend zum Bildschirm ([Startseite](04-startseite-und-widgets.md)).
- **Namen** blendet die Gerätenamen ein und aus, **Heatmap** die Wärme, **Wetter** die Wettereffekte und **Effekte** Lampenschein und Schallwellen. „Effekte“ merkt sich jedes Gerät selbst und gehört zu Basic.

## Wetterwarnungen

Gibt der Deutsche Wetterdienst für deinen Ort eine amtliche Warnung aus, steht sie ganz oben auf der Startseite – mit Stufe, Zeitraum und dem Hinweis, die Fenster zu schließen. Mit Fensterkontakten nennt ComfyOS die offenen beim Namen. Nur für Orte in Deutschland, abschaltbar im Editor.
