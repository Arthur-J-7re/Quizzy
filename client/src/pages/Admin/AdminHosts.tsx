import { useEffect, useState } from "react";
import SaveRounded from "@mui/icons-material/SaveRounded";
import VolumeUpRounded from "@mui/icons-material/VolumeUpRounded";
import { HOST_IDS, HOST_SETTINGS_LIMITS, NICKNAME_TOKEN, type HostId, type HostSettings } from "shared-types";
import makeRequest from "../../tools/requestScheme";
import { errorMessage, toast } from "../../fx/toast";
import { HostCharacter } from "../../component/Host/HostCharacter";
import { HOSTS } from "../../component/Host/hosts";
import { hostSettings, loadHostSettings } from "../../component/Host/hostLines";
import { pickVoice, stopSpeaking } from "../../component/Host/hostVoice";
import { AdminShell } from "./AdminShell";
import "../CommonCss.css";

/** Formulaire : chaque liste est éditée en texte, une entrée par ligne. */
interface HostForm {
    voice: boolean;
    intro: string;
    outro: string;
    nicknames: string;
}

const toForm = (s: HostSettings): HostForm => ({
    voice: s.voice,
    intro: s.intro.join("\n"),
    outro: s.outro.join("\n"),
    nicknames: s.nicknames.join("\n"),
});
const toList = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);

/** Voix du navigateur : Chrome les charge après coup (« voiceschanged »). */
function useVoicesReady() {
    const [, setTick] = useState(0);
    useEffect(() => {
        if (typeof speechSynthesis === "undefined") return;
        const onChange = () => setTick((t) => t + 1);
        speechSynthesis.addEventListener("voiceschanged", onChange);
        return () => {
            speechSynthesis.removeEventListener("voiceschanged", onChange);
            stopSpeaking();
        };
    }, []);
}

/** Lit une réplique avec la voix que l'animateur aurait sur CET appareil (ignore la voix coupée et le mute). */
function HostVoiceTest({ id, form }: { id: HostId; form: HostForm }) {
    const spec = HOSTS[id].voice;
    const voice = pickVoice(spec);
    const listen = () => {
        if (!voice) return;
        const line = toList(form.intro)[0] ?? `Bonjour, je suis ${HOSTS[id].name}.`;
        const nickname = toList(form.nicknames)[0] ?? "";
        const u = new SpeechSynthesisUtterance(line.split(NICKNAME_TOKEN).join(nickname));
        u.voice = voice;
        u.lang = voice.lang;
        u.rate = spec.rate;
        u.pitch = spec.pitch;
        stopSpeaking();
        speechSynthesis.speak(u);
    };
    return (
        <div className="adminHostListen">
            <button type="button" className="adminBtn" disabled={!voice} onClick={listen}>
                <VolumeUpRounded fontSize="small" /> Écouter
            </button>
            <span className="adminMuted">
                {voice ? `Voix sur cet appareil : ${voice.name} (${voice.lang})` : "Aucune voix française sur cet appareil : l'animateur marmonnera."}
            </span>
        </div>
    );
}

/**
 * Animateurs (super admins) : voix coupée pour tout le site, répliques
 * d'intro/outro et surnoms donnés aux joueurs. Sans réglage enregistré, un
 * animateur suit repliques.txt ; une fois enregistré, il suit ce qui est ici.
 */
export function AdminHosts() {
    const [forms, setForms] = useState<Record<HostId, HostForm> | null>(null);
    const [busy, setBusy] = useState<HostId | null>(null);
    useVoicesReady();

    useEffect(() => {
        void loadHostSettings().then(() =>
            setForms(Object.fromEntries(HOST_IDS.map((id) => [id, toForm(hostSettings(id))])) as Record<HostId, HostForm>),
        );
    }, []);

    const edit = (id: HostId, patch: Partial<HostForm>) =>
        setForms((f) => (f ? { ...f, [id]: { ...f[id], ...patch } } : f));

    const save = async (id: HostId) => {
        if (!forms) return;
        const f = forms[id];
        setBusy(id);
        try {
            await makeRequest(`/admin/hosts/${id}`, "PUT", {
                voice: f.voice,
                intro: toList(f.intro),
                outro: toList(f.outro),
                nicknames: toList(f.nicknames),
            });
            await loadHostSettings();
            toast.success(`${HOSTS[id].name} est à jour.`);
        } catch (e) {
            toast.error(errorMessage(e, "L'enregistrement a échoué."));
        }
        setBusy(null);
    };

    const { lines, lineLength, nicknames, nicknameLength } = HOST_SETTINGS_LIMITS;

    return (
        <AdminShell
            title="Animateurs"
            subtitle={<>Ils expliquent les règles avant chaque partie. Une réplique par ligne ; <code>{NICKNAME_TOKEN}</code> est remplacé par un des surnoms de l'animateur.</>}
        >
            {!forms && <div className="adminSkeleton row" aria-hidden />}
            {forms && HOST_IDS.map((id) => {
                const host = HOSTS[id];
                const f = forms[id];
                return (
                    <section key={id} className="adminCard adminHost">
                        <div className="adminCardHead">
                            <HostCharacter host={id} height={96} mood="happy" />
                            <h2 style={{ color: host.color }}>{host.name}</h2>
                            <span className="adminCardSub">{host.title}</span>
                            <label className="adminHostVoice">
                                <input type="checkbox" checked={f.voice} onChange={(e) => edit(id, { voice: e.target.checked })} />
                                Voix activée pour tout le monde
                            </label>
                        </div>
                        <div className="adminHostFields">
                            <label>
                                Intro <span className="adminMuted">(une au hasard, {lines} max, {lineLength} caractères)</span>
                                <textarea rows={4} value={f.intro} onChange={(e) => edit(id, { intro: e.target.value })} />
                            </label>
                            <label>
                                Outro <span className="adminMuted">(une au hasard)</span>
                                <textarea rows={4} value={f.outro} onChange={(e) => edit(id, { outro: e.target.value })} />
                            </label>
                            <label>
                                Surnoms <span className="adminMuted">(au moins un, {nicknames} max, {nicknameLength} caractères)</span>
                                <textarea rows={3} value={f.nicknames} onChange={(e) => edit(id, { nicknames: e.target.value })} />
                            </label>
                        </div>
                        <HostVoiceTest id={id} form={f} />
                        <button type="button" className="adminBtn primary" disabled={busy === id} onClick={() => void save(id)}>
                            <SaveRounded fontSize="small" /> Enregistrer
                        </button>
                    </section>
                );
            })}
        </AdminShell>
    );
}

export default AdminHosts;
