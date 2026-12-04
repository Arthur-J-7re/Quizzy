import { HOST_IDS, type HostId } from "shared-types";
import { svgHtml } from "../svgAsset";
import { getHostPreference } from "./hostPreference";

/**
 * Les animateurs qui expliquent les règles avant une partie. Chacun est
 * dessiné en parties dans `hosts/<id>/*.svg` (cf. hosts/LISEZMOI.md), avec
 * sa voix et ses répliques d'intro/outro (repliques.txt). Le client du chef
 * choisit (préférence ou tirage, cf. pickHostId) ; tout le salon voit le même.
 */
export type HostMood = "neutral" | "happy" | "shocked";

/**
 * Animation CSS d'un calque (Host.css), autour de `origin` (repère du viewBox) :
 * - `sway` : se balance (barbe, chignon) ;
 * - `wobble` / `wobbleAlt` : oscille vite, en sens opposés (antennes, chauve-souris) ;
 * - `stretch` : s'étire en largeur ;
 * - `lift` : se soulève quand il est content, saute quand il est choqué (chapeau, lunettes, ver, revolvers) ;
 * - `bounce` : rebondit sans arrêt, avec écrasement à l'atterrissage (`origin` = point de contact au sol) ;
 * - `brows` : monte quand il est choqué ;
 * - `mouthOpen` / `mouthClosed` : alternent quand il parle.
 */
export type HostAnim = "sway" | "wobble" | "wobbleAlt" | "stretch" | "lift" | "bounce" | "brows" | "mouthOpen" | "mouthClosed";

interface HostLayer {
    /** Nom du fichier dans `hosts/<id>/`, sans `.svg`. */
    part: string;
    anim?: HostAnim;
    origin?: string;
    /** Calque affiché seulement dans cette humeur (les yeux). */
    mood?: HostMood;
}

export interface HostVoice {
    /** Préfixes de langue, par ordre de préférence : une voix étrangère qui lit du français = l'accent. */
    langs: string[];
    /** Noms de voix préférés, parmi celles de la langue retenue. */
    prefer?: RegExp;
    pitch: number;
    rate: number;
}

export interface HostDef {
    id: HostId;
    name: string;
    /** Sous-titre affiché sous le nom. */
    title: string;
    /** Couleur de la bulle (bordure, nom). */
    color: string;
    viewBox: string;
    layers: HostLayer[];
    /**
     * Animateur en image plutôt qu'en calques SVG : posée en (0, 0) du
     * viewBox, qui garde de la place au-dessus pour les « ! » / « ?! ».
     */
    image?: { src: string; width: number; height: number };
    /** `dark` : l'écran des règles passe en sombre pendant qu'il parle. */
    theme?: "dark";
    voice: HostVoice;
    /** Hauteur du marmonnement sans voix de synthèse. */
    mumblePitch: number;
}

const EYES = (origin?: string): HostLayer[] => [
    { part: "yeux-neutre", mood: "neutral", origin },
    { part: "yeux-content", mood: "happy", origin },
    { part: "yeux-choque", mood: "shocked", origin },
];
const MOUTH: HostLayer[] = [
    { part: "bouche-fermee", anim: "mouthClosed" },
    { part: "bouche-ouverte", anim: "mouthOpen" },
];
// Noms des voix françaises courantes (Windows, Edge, macOS, Android) ; « male » seul, pas « female ».
const MALE = /(\bmale|paul|henri|claude|guillaume|antoine|jean|thomas|remy|rémy|gerard|gérard|fabrice|thierry|maxime|daniel|nicolas|alain|yves|jerome|jérôme)/i;
const FEMALE = /(female|hortense|julie|denise|sylvie|amelie|amélie|caroline|ariane|eloise|éloïse|josephine|joséphine|brigitte|celeste|céleste|coralie|vivienne|audrey|marie|aurelie|aurélie|virginie)/i;

export const HOSTS: Record<HostId, HostDef> = {
    quizzy: {
        id: "quizzy",
        name: "Quizzy",
        title: "le Point d'interrogation",
        color: "#16a34a",
        viewBox: "0 -60 320 520",
        layers: [
            { part: "corps" },
            // Son point rebondit sous lui comme une balle.
            { part: "point", anim: "bounce", origin: "176px 442px" },
            // Pas de bouche : quand il parle, seuls ses gros yeux et ses sourcils bougent.
            { part: "sourcils", anim: "brows", origin: "180px 72px" },
            ...EYES(),
        ],
        voice: { langs: ["fr"], pitch: 1.35, rate: 1.12 },
        mumblePitch: 1.5,
    },
    hank: {
        id: "hank",
        name: "Hank",
        title: "le Texan",
        color: "#a16207",
        viewBox: "-60 -300 440 700",
        layers: [
            { part: "corps" },
            { part: "barbe", anim: "sway", origin: "160px 240px" },
            { part: "sourcils", anim: "brows", origin: "160px 214px" },
            ...EYES(),
            { part: "nez" },
            ...MOUTH,
            { part: "paille" },
            { part: "chapeau", anim: "lift", origin: "160px 194px" },
        ],
        voice: { langs: ["fr-ca", "fr"], prefer: MALE, pitch: 0.7, rate: 1.02 },
        mumblePitch: 0.85,
    },
    carcasse: {
        id: "carcasse",
        name: "Kid Carcasse",
        title: "le Squelette flingueur",
        color: "#b91c1c",
        // Pas de calques : une image (client/public), étirée quand il parle,
        // avec « ! » ou « ?! » au-dessus de lui selon l'humeur.
        image: { src: "/12779.jpg", width: 473, height: 709 },
        theme: "dark",
        viewBox: "0 -150 473 859",
        layers: [],
        // Voix d'outre-tombe : très grave et lente.
        voice: { langs: ["fr"], prefer: MALE, pitch: 0.45, rate: 0.85 },
        mumblePitch: 0.55,
    },
    pina: {
        id: "pina",
        name: "Nonna Pina",
        title: "la Mamma",
        color: "#be185d",
        viewBox: "0 -250 320 650",
        layers: [
            // Derrière la tête : seule la tour dépasse.
            { part: "chignon", anim: "sway", origin: "160px 230px" },
            { part: "corps" },
            { part: "sourcils", anim: "brows", origin: "160px 228px" },
            ...EYES(),
            { part: "lunettes", anim: "lift", origin: "160px 262px" },
            { part: "nez" },
            ...MOUTH,
        ],
        voice: { langs: ["fr-ch", "fr-be", "fr"], prefer: FEMALE, pitch: 1.25, rate: 1.08 },
        mumblePitch: 1.3,
    },
    blorp: {
        id: "blorp",
        name: "Blorp",
        title: "l'Extraterrestre",
        color: "#65a30d",
        viewBox: "0 -130 320 530",
        layers: [
            { part: "antenne-gauche", anim: "wobble", origin: "136px 202px" },
            { part: "antenne-droite", anim: "wobbleAlt", origin: "184px 202px" },
            { part: "corps" },
            { part: "sourcils", anim: "brows", origin: "160px 214px" },
            ...EYES(),
            ...MOUTH,
        ],
        voice: { langs: ["fr"], pitch: 2, rate: 1.3 },
        mumblePitch: 2,
    },
    poire: {
        id: "poire",
        name: "L'Homme-Poire",
        title: "le Fruit philosophe",
        color: "#d97706",
        viewBox: "0 -40 320 490",
        layers: [
            // Derrière la poire : seules la feuille et la tête du ver dépassent.
            { part: "tige", anim: "sway", origin: "160px 76px" },
            { part: "ver", anim: "lift", origin: "110px 200px" },
            { part: "corps" },
            { part: "sourcils", anim: "brows", origin: "160px 112px" },
            ...EYES(),
            ...MOUTH,
        ],
        // Grave et lent : une poire ne se presse jamais.
        voice: { langs: ["fr"], prefer: MALE, pitch: 0.6, rate: 0.82 },
        mumblePitch: 0.7,
    },
    elephant: {
        id: "elephant",
        name: "Trompe-l'Œil",
        title: "l'Éléphant cinéphile",
        color: "#7c3aed",
        viewBox: "-40 -120 440 560",
        layers: [
            // Derrière la tête : ses oreilles géantes battent sans arrêt.
            { part: "oreille-gauche", anim: "wobble", origin: "112px 176px" },
            { part: "oreille-droite", anim: "wobbleAlt", origin: "248px 176px" },
            { part: "corps" },
            // La trompe et son clap se balancent, comme pour lancer « Action ! ».
            { part: "trompe", anim: "sway", origin: "180px 208px" },
            { part: "sourcils", anim: "brows", origin: "180px 140px" },
            ...EYES(),
            { part: "lunettes", anim: "lift", origin: "180px 118px" },
            ...MOUTH,
        ],
        // Voix de bande-annonce : grave, posée, un peu théâtrale.
        voice: { langs: ["fr"], prefer: MALE, pitch: 0.75, rate: 0.92 },
        mumblePitch: 0.8,
    },
};

const files = import.meta.glob<string>("./hosts/*/*.svg", { query: "?raw", import: "default", eager: true });

/** Contenu HTML de chaque partie, par animateur. */
export const HOST_PARTS: Record<HostId, Record<string, { __html: string }>> = Object.fromEntries(
    HOST_IDS.map((id) => [id, {} as Record<string, { __html: string }>]),
) as Record<HostId, Record<string, { __html: string }>>;
for (const [path, raw] of Object.entries(files)) {
    const [, id, file] = path.match(/\.\/hosts\/([^/]+)\/([^/]+)\.svg$/) ?? [];
    if (id && id in HOST_PARTS) HOST_PARTS[id as HostId][file] = svgHtml(raw);
}

if (import.meta.env.DEV) {
    for (const host of Object.values(HOSTS)) {
        for (const layer of host.layers) {
            if (!HOST_PARTS[host.id][layer.part]) console.warn(`[Animateur] fichier manquant : hosts/${host.id}/${layer.part}.svg`);
        }
    }
}

const LAST_KEY = "quizzy:lastHost";

/**
 * Animateur de la partie : celui choisi dans les paramètres, sinon (réglage
 * « aléatoire ») un tirage, jamais deux fois de suite le même sur ce navigateur.
 */
export function pickHostId(): HostId {
    const preference = getHostPreference();
    if (preference !== "random") return preference;
    let last: string | null = null;
    try {
        last = sessionStorage.getItem(LAST_KEY);
    } catch {
        /* stockage indisponible : tirage sans mémoire */
    }
    const pool = HOST_IDS.filter((id) => id !== last);
    const id = pool[Math.floor(Math.random() * pool.length)] ?? HOST_IDS[0];
    try {
        sessionStorage.setItem(LAST_KEY, id);
    } catch {
        /* idem */
    }
    return id;
}
