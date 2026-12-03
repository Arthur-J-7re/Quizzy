import type { HostVoice } from "./hosts";

/**
 * Voix des animateurs : synthèse vocale du navigateur, toujours en français.
 * Le navigateur ne sait pas « ajouter un accent » : chaque animateur prend une
 * voix française régionale si l'appareil en a une (québécoise pour Hank,
 * belge ou suisse pour les autres), sinon la voix française standard. Les
 * voix étrangères lisant du français ont été abandonnées (incompréhensibles).
 * Préférence « voix coupée » mémorisée par navigateur (clic sur l'animateur).
 */
// Clé historique (du temps où Hank était le seul animateur) : garde le choix déjà fait.
const VOICE_KEY = "quizzy:hankVoice";

export function pickVoice(spec: HostVoice): SpeechSynthesisVoice | null {
    if (typeof speechSynthesis === "undefined") return null;
    const voices = speechSynthesis.getVoices();
    for (const lang of spec.langs) {
        const matching = voices.filter((v) => v.lang?.toLowerCase().replace("_", "-").startsWith(lang));
        if (!matching.length) continue;
        return (spec.prefer && matching.find((v) => spec.prefer!.test(v.name))) || matching[0];
    }
    return null;
}

export function readVoicePref(): boolean {
    try {
        return localStorage.getItem(VOICE_KEY) !== "off";
    } catch {
        return true;
    }
}

export function saveVoicePref(on: boolean) {
    try {
        localStorage.setItem(VOICE_KEY, on ? "on" : "off");
    } catch {
        /* navigation privée : préférence non persistée */
    }
}

export function stopSpeaking() {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}
