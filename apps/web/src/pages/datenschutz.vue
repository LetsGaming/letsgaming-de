<script setup lang="ts">
import { useSeo } from "~/composables/useSeo";
// Static legal text, no data, no interactivity. Prerendered by the route rule in
// nuxt.config, as it was under Astro. The markup is unchanged from the Astro page
// (the wording is legal text; only the shell around it moved).
import SmartLink from "~/components/ui/SmartLink.vue";

// A German legal page, single-language by nature. It gets a canonical and a
// description so it stops being an untitled duplicate in the index, but no
// hreflang: there is no English version to point at.
useSeo({
  locale: "de",
  path: "/datenschutz",
  title: "Datenschutzerklärung | letsgaming.de",
  description:
    "Datenschutzerklärung für letsgaming.de: welche Daten erhoben werden, " +
    "wie sie verarbeitet werden und welche Rechte Besucher haben.",
});
</script>

<template>
<main class="wrap">
  <div class="prose">
    <h1>Datenschutzerklärung</h1>

    <p>
      Diese Seite ist ein privates Projekt. Es werden so wenige Daten wie möglich
      verarbeitet, im Zweifel gar keine (Datenschutz durch Vermeidung).
    </p>

    <h2>Zugriffsdaten und Besuchsmessung</h2>
    <p>
      Beim Aufruf einer Seite überträgt Ihr Browser technisch notwendige Angaben: die
      IP-Adresse, die aufgerufene Adresse, die verweisende Seite (Referrer), die
      Browser-Kennung (User-Agent) und einige Standard-Kopfzeilen. Diese Angaben werden
      verwendet, um die Seite auszuliefern, automatisierte Zugriffe zu erkennen und in
      zusammengefasster Form zu zählen, wie die Seite genutzt wird.
    </p>
    <p>
      Für die Zählung fasst der Server die Aufrufe eines Besuchs kurzzeitig zusammen. Dazu
      bildet er aus IP-Adresse und Browser-Kennung einen Hashwert mit einem zufälligen
      Geheimwert. Geheimwert, Hashwert und IP-Adresse liegen dabei <b>ausschließlich im
      Arbeitsspeicher</b>: Sie werden nie auf einen Datenträger und in kein Protokoll
      geschrieben. Die Zuordnung wird nach 30 Minuten ohne weiteren Aufruf verworfen, und der
      Geheimwert wird zu jedem Tageswechsel und bei jedem Neustart ersetzt. Eine
      Wiedererkennung über mehrere Tage ist damit ausgeschlossen. Die IP-Adresse wird
      zusätzlich mit den öffentlich bekannt gegebenen Adressbereichen von Suchmaschinen und
      KI-Crawlern abgeglichen, um deren Zugriffe von menschlichen Besuchen zu trennen, ebenso
      mit den veröffentlichten Adressbereichen von Cloud-Anbietern, weil von dort meist
      Programme und selten Besucher kommen. Die Listen lädt der Server selbst herunter; Ihre
      IP-Adresse verlässt ihn dabei nicht.
    </p>
    <p>
      Jede dargestellte Seite lädt außerdem ein unsichtbares Bild vom selben Server. Daran ist
      zu erkennen, dass ein Browser die Seite angezeigt und nicht nur ein Programm sie
      heruntergeladen hat. Der Aufruf enthält keine Kennung, und auf Ihrem Gerät wird dafür
      nichts gespeichert. Bei einem Widerspruch wird er verworfen.
    </p>
    <p>
      <b>Gespeichert</b> werden am Ende eines Besuchs nur zusammengefasste Zählwerte ohne
      Bezug zu einer Person, zum Beispiel: Zahl der Besuche pro Stunde, aufgerufene Seiten,
      Einstiegs- und Ausstiegsseiten pro Tag, grobe Herkunft (verweisende Domain oder ein
      Kampagnen-Kennzeichen im Link), Gerätetyp, Browser- und Betriebssystem-Familie ohne
      Versionsnummer sowie die Einstufung als menschlicher oder automatisierter Zugriff.
      <b>Standortdaten werden weder erhoben noch abgeleitet.</b> Es gibt keine Statistik über
      wiederkehrende Besucher.
    </p>
    <p>
      Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Das berechtigte Interesse besteht darin,
      die Seite sicher zu betreiben und ihre Nutzung in zusammengefasster Form zu verstehen.
      Für diese Messung wird auf Ihrem Gerät nichts gespeichert und nichts ausgelesen;
      ausgewertet werden nur Angaben, die Ihr Browser bei jedem Aufruf ohnehin überträgt.
    </p>
    <p>
      Der vorgelagerte Webserver (Reverse-Proxy) kann zur Fehlersuche und zur Abwehr von
      Angriffen Zugriffsprotokolle führen. Diese können Ihre IP-Adresse, die aufgerufene
      Adresse, den Referrer und die Browser-Kennung enthalten. Rechtsgrundlage ist auch hier
      Art. 6 Abs. 1 lit. f DSGVO (sicherer Betrieb der Seite).
    </p>

    <h2>Messung im Browser (ohne Cookies)</h2>
    <p>
      Ein kleines Skript auf der Seite ergänzt, was der Server nicht sehen kann: ob Maus,
      Tastatur oder Touch benutzt wurden (nur ja oder nein, nicht was oder wo), ob eine Seite
      angesehen wurde (Scrollen, ein Klick oder einige Sekunden sichtbare Zeit), wann sie in den
      Hintergrund geht, wie weit gescrollt wurde (in Viertelschritten), ungefähr wie lange ein
      Bereich sichtbar war (in groben Zeitspannen, nicht sekundengenau), welche Abschnitte ins
      Bild kamen, welche benannten Schaltflächen und Projekte angeklickt wurden sowie die
      <b>grobe</b> Fensterbreite (Mobil/Tablet/Desktop). Um automatisierte Programme zu erkennen,
      vergleicht es außerdem im Browser Fenster- und Bildschirmgröße und meldet nur, wenn beide
      nicht zueinander passen. Es werden keine exakten Bildschirm- oder Gerätemerkmale
      übertragen (kein Fingerprinting) und keine Eingaben in Formulare.
    </p>
    <p>
      Das Skript setzt <b>keine Cookies</b>, speichert nichts auf Ihrem Gerät und überträgt
      <b>keine Kennung</b>. Der Server ordnet die Angaben über die oben beschriebene,
      kurzlebige Zuordnung im Arbeitsspeicher dem laufenden Besuch zu und speichert auch hier
      nur Zählwerte.
    </p>
    <p>
      Zur rechtlichen Einordnung: Die Messung erfolgt als anonyme Reichweitenmessung in eigener
      Sache auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO. Ob bereits das Übermitteln solcher
      Angaben durch ein Skript unter § 25 Abs. 1 TDDDG fällt, wird unterschiedlich beurteilt;
      Aufsichtsbehörden legen die Vorschrift teils weit aus. Wer diese Messung nicht möchte,
      kann sie jederzeit abschalten (siehe „Widerspruch“); dann sendet das Skript nichts.
    </p>

    <h2>Widerspruch</h2>
    <p>
      Sie können der Besuchsmessung jederzeit widersprechen (Art. 21 DSGVO), auf drei Wegen:
      über das <b>„Do Not Track“</b>-Signal Ihres Browsers, über das Signal
      <b>„Global Privacy Control“</b> oder über <b>Einstellungen</b> (Zahnrad-Symbol oben
      rechts) → „Anonyme Nutzungsstatistik“. Aufrufe mit Widerspruch werden nicht zu Besuchen
      zusammengefasst und nicht ausgewertet; sie gehen lediglich als anonyme Gesamtzahl
      („Aufrufe mit Widerspruch“) in die Statistik ein. Widersprechen Sie während eines Besuchs, wird
      auch der noch offene Besuch verworfen. Dafür sendet Ihr Browser dem Server beim Abschalten
      einmal die Mitteilung, dass Sie widersprechen.
    </p>

    <h2>Cookies &amp; lokale Speicherung</h2>
    <p>
      Es werden <b>keine</b> Cookies zu Analyse- oder Werbezwecken gesetzt, keine
      seitenübergreifenden Tracker und keine Dienste Dritter zum Nachverfolgen von Besuchern
      eingebunden. Gespeichert wird im Browser nur, was eine von Ihnen gewünschte Funktion
      erfordert (§ 25 Abs. 2 Nr. 2 TDDDG):
    </p>
    <ul>
      <li>
        Ihre Einstellungen für Farbschema und Sprache sowie der Vermerk, dass Sie bereits
        „gewunken“ haben (lokaler Speicher des Browsers, ohne Kennung).
      </li>
      <li>
        Wenn Sie die Nutzungsstatistik in den Einstellungen ausschalten: ein Cookie
        <code>lg_optout=1</code> (Laufzeit ein Jahr). Es enthält nur diese Entscheidung und
        keine Kennung und dient dazu, dass der Server Ihren Widerspruch bei jedem Aufruf
        erkennt.
      </li>
      <li>
        Ein Sitzungs-Cookie ausschließlich für den (nicht öffentlichen) Login des
        Seitenbetreibers ins eigene Redaktionssystem.
      </li>
    </ul>

    <h2>Speicherdauer der Statistik</h2>
    <p>
      Die kurzzeitige Zuordnung von Aufrufen zu einem Besuch besteht höchstens 30 Minuten nach
      dem letzten Aufruf und nie über den Tageswechsel hinaus. Die daraus entstehenden
      Zählwerte werden je Stunde bzw. je Tag gespeichert; Stundenwerte werden nach 90 Tagen
      gelöscht, Tageswerte bleiben erhalten. Ein Personenbezug besteht bei den gespeicherten
      Zählwerten nicht.
    </p>

    <h2>Schriftarten</h2>
    <p>
      Alle Schriftarten werden lokal von diesem Server ausgeliefert. Es besteht
      <b>keine</b> Verbindung zu Google Fonts oder anderen externen Anbietern.
    </p>

    <h2>Kontakt</h2>
    <p>
      Über das Kontaktformular gesendete Nachrichten werden ausschließlich per
      E-Mail weitergeleitet und <b>nicht</b> in einer Datenbank gespeichert. Die
      eingegebenen Angaben (Name, E-Mail, Nachricht) werden nur zur Bearbeitung
      der Anfrage genutzt. Alternativ ist eine Kontaktaufnahme über die verlinkten
      Profile möglich.
    </p>

    <h2>Gästebuch</h2>
    <p>
      Im Gästebuch können Besucher freiwillig einen <b>Namen</b> und eine <b>Nachricht</b>
      hinterlassen. Gespeichert werden ausschließlich diese Angaben sowie ein Zeitstempel,
      <b>keine</b> IP-Adresse und <b>keine</b> Kennung. Einträge sind erst öffentlich sichtbar,
      nachdem der Seitenbetreiber sie freigegeben hat (Vor-Moderation, u. a. zum Schutz vor
      Spam); Rechtsgrundlage ist Art. 6 Abs. 1 lit. a DSGVO (Einwilligung durch das Absenden).
      Ein Eintrag kann jederzeit auf formlose Anfrage gelöscht werden. Bitte geben Sie keine
      sensiblen personenbezogenen Daten ein.
    </p>

    <h2>Content-Delivery / Cloudflare</h2>
    <p>
      Diese Seite wird über das Content-Delivery-Network von <b>Cloudflare</b> (Cloudflare, Inc.,
      101 Townsend St, San Francisco, CA 94107, USA) ausgeliefert. Cloudflare verarbeitet dabei
      als Auftragsverarbeiter technische Verbindungsdaten, insbesondere die IP-Adresse, um die
      Auslieferung, Erreichbarkeit und Sicherheit der Seite zu gewährleisten (Schutz vor Angriffen,
      Bot-Abwehr). Rechtsgrundlage ist das berechtigte Interesse an einem sicheren und performanten
      Betrieb (Art. 6 Abs. 1 lit. f DSGVO). Eine Übermittlung in die USA erfolgt auf Grundlage des
      EU-US Data Privacy Framework, dem Cloudflare zertifiziert beigetreten ist, sowie ergänzender
      Standardvertragsklauseln. Details:
      <SmartLink href="https://www.cloudflare.com/privacypolicy/">Cloudflare-Datenschutzerklärung</SmartLink>.
    </p>

    <h2>Bilder im Modul „Right now-ish“</h2>
    <p>
      Das Modul „Right now-ish“ (Bereich <b>Life</b>) zeigt Bilder wie das
      Discord-Profilbild, Aktivitäts- bzw. Spielgrafiken und (bei Spotify) Albumcover.
      Diese Bilder werden <b>nicht direkt aus Ihrem Browser</b> bei Discord, Steam/Valve
      oder Spotify geladen, sondern von <b>meinem eigenen Server</b> abgerufen und von
      dieser Domain ausgeliefert. Ihr Browser verbindet sich dabei ausschließlich mit
      diesem Server; eine Übermittlung Ihrer IP-Adresse an die genannten Anbieter findet
      für die Anzeige dieser Bilder <b>nicht</b> statt. Liegt für ein Spiel kein Bild vor,
      wird eine lokal erzeugte Kachel angezeigt.
    </p>

    <h2>Suchmaschinen &amp; Vorschaubilder</h2>
    <p>
      Die Seiten enthalten strukturierte Daten und Vorschau-Angaben für Suchmaschinen und
      Messenger (Titel, Beschreibung, Sprache, Vorschaubild sowie Name, Handle und öffentlich
      verlinkte Profile des Seitenbetreibers). Diese Angaben betreffen ausschließlich den
      Seitenbetreiber und werden bewusst veröffentlicht; <b>Besucherdaten sind darin nicht
      enthalten</b>. Das Vorschaubild liegt auf diesem Server; es wird kein externer Dienst
      eingebunden.
    </p>

    <h2>Externe Links</h2>
    <p>
      Diese Seite verlinkt auf externe Angebote (z. B. GitHub). Für deren Inhalte
      und Datenschutz sind ausschließlich die jeweiligen Anbieter verantwortlich.
    </p>

    <h2>Ihre Rechte</h2>
    <p>
      Der Besuchsmessung können Sie wie oben beschrieben widersprechen. Da darüber hinaus
      keine personenbezogenen Einzeldatensätze gespeichert werden, gibt es zu einem einzelnen
      Besuch nichts, das beauskunftet oder gelöscht werden könnte. Wenn Sie das Gästebuch
      nutzen, werden die dort angegebenen Daten (Name, Nachricht) gespeichert; hierzu stehen
      Ihnen die Rechte auf Auskunft, Berichtigung und Löschung zu. Eine formlose Nachricht
      über die oben genannten Kontaktwege genügt. Außerdem haben Sie das Recht, sich bei einer
      Datenschutz-Aufsichtsbehörde zu beschweren.
    </p>

    <p class="note">
      Hinweis: allgemeine Informationen, keine Rechtsberatung.
    </p>

    <p>
      <SmartLink href="/">Zurück zur Startseite</SmartLink>
    </p>
  </div>
</main>
</template>

<style scoped>
/* Layout and type only; the legal text above is untouched. */
.prose h1 {
  font-stretch: 75%;
  font-weight: 700;
  font-size: var(--fs-h2);
  line-height: 1;
  overflow-wrap: break-word;
}
.prose h2 {
  font-stretch: 75%;
  font-weight: 700;
  margin-top: var(--space-7);
}
.prose a {
  color: var(--live-ink);
  transition: color var(--dur-fast) ease;
}
.prose a:hover {
  color: var(--ink-strong);
}
</style>
