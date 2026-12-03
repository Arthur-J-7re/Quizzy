/**
 * Voix de Hank : synthèse vocale du navigateur avec une voix ANGLAISE (en-US
 * de préférence masculine) qui lit le texte français — d'où l'accent texan.
 * Préférence « voix coupée » mémorisée par navigateur (clic sur Hank).
 */
const VOICE_KEY = "quizzy:hankVoice";

export function pickVoice(): SpeechSynthesisVoice | null {
    if (typeof speechSynthesis === "undefined") return null;
    const voices = speechSynthesis.getVoices();
    const us = voices.filter((v) => v.lang?.toLowerCase().startsWith("en-us"));
    const male = /(male|guy|david|alex|fred|daniel|mark|tom|aaron|christopher|eric|roger|steffan)/i;
    return us.find((v) => male.test(v.name)) ?? us[0] ?? voices.find((v) => v.lang?.toLowerCase().startsWith("en")) ?? null;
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
