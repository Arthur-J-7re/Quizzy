import logger from "../utils/logger";
import { FORCED_TYPE_ALLOWED_MODES, ForcedQuestionType } from "../../shared-types/scoring";

export function verify (name : string, question : any, answer : any){
    logger.debug("ça verifie la réponse de : ", name);

    switch (question.mode){
        case "QCM" :
            return (answer === question.answer)
        case "FREE" :
            return verifyFreeText(answer, question.answers);

        case "VF" :
            return ((answer === "vrai" && question.truth) || (answer === "faux" && (!question.truth)))

        case "DCC" :
            return verifyDcc(name,question, answer);
        // Réponse libre comme FREE (cf. shared-types/question.ts, IFaceAFaceQuestion).
        case "FACE_A_FACE" :
            return verifyFreeText(answer, question.answers);
        // Le joueur pointe l'entrée qu'il pense fausse parmi les 7 (index dans `entries`).
        case "INTRUS" :
            return (Number(answer) === question.intrusIndex)
        default:
            return false;
    }
}

export function verifyDcc (name : string, question: any,answer : any){
    const mode = answer.mode;
    if (mode){
        switch(mode){
            case "CASH":
                let success = false;
                let normalizedUserAnswer = normalizeText(String(answer.value));
        
                question.cash.forEach((answer: string) => {
                    const normalizedExpectedAnswer = normalizeText(answer);
        
                    if (normalizedUserAnswer === normalizedExpectedAnswer) {
                        success = true;
                    }
                });
        
                return success;
            case "DUO":
            case "CARRE":
                return (answer.value === question.answer)
            default :
                return false;
        }
    } else {
        return false
    }
}

/** Comparaison texte normalisée (cf. normalizeText) — partagée entre FREE et FACE_A_FACE. */
function verifyFreeText(answer: unknown, candidates: string[]): boolean {
    const normalizedUserAnswer = normalizeText(String(answer));
    return candidates.some((candidate) => normalizeText(candidate) === normalizedUserAnswer);
}

export function filterQuestionsByForcedType(questions: any[], forcedType: ForcedQuestionType | undefined): any[] {
    const allowed = FORCED_TYPE_ALLOWED_MODES[forcedType ?? "ALL"];
    return questions.filter((question) => allowed.includes(question?.mode));
}

/**
 * Sous-mode DCC réellement joué pour une question donnée : QCM/CASH forcent
 * toujours le même sous-mode (Carré/Cash) ; en ALL (pas de contrainte), tirage
 * 50/50 Carré/Cash déterministe à partir du seed (même mécanisme que
 * `shuffledChoiceOrder`/`shuffledPairOrder`) — identique pour tous les
 * joueurs de la manche, jamais un choix laissé individuellement à chacun. En
 * DCC (contrainte "DCC uniquement", pensée pour un barème gradué par
 * sous-mode), renvoie `undefined` : le joueur choisit librement entre
 * Duo/Carré/Cash, rien n'est forcé — les appelants ne doivent alors PAS
 * écraser le choix réel du joueur (cf. enforceDccMode dans chaque moteur).
 */
export function resolveDccMode(seed: string, forcedType: ForcedQuestionType | undefined): "CARRE" | "CASH" | undefined {
    if (forcedType === "QCM") return "CARRE";
    if (forcedType === "CASH") return "CASH";
    if (forcedType === "DCC") return undefined;
    return seededRandom(seed)() < 0.5 ? "CARRE" : "CASH";
}

/** PRNG déterministe (mulberry32) seedé à partir d'une chaîne (xmur3). */
function seededRandom(seed: string): () => number {
    let h = 1779033703 ^ seed.length;
    for (let i = 0; i < seed.length; i++) {
        h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
        h = (h << 13) | (h >>> 19);
    }
    return function () {
        h = Math.imul(h ^ (h >>> 16), 2246822507);
        h = Math.imul(h ^ (h >>> 13), 3266489909);
        h ^= h >>> 16;
        return (h >>> 0) / 4294967296;
    };
}

/** Permutation déterministe de [1..n] à partir du seed — partagée par `shuffledChoiceOrder`/`shuffledEntryOrder`. */
function shuffledRange(seed: string, n: number): number[] {
    const rand = seededRandom(seed);
    const order = Array.from({ length: n }, (_, i) => i + 1);
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
}

/**
 * Ordre d'affichage des 4 propositions d'une question QCM, mélangé de façon
 * déterministe à partir du seed (room + question) : même ordre pour tous les
 * joueurs d'une room, stable en cas de ré-émission (reconnexion, requeue).
 */
export function shuffledChoiceOrder(seed: string): number[] {
    return shuffledRange(seed, 4);
}

/** Même principe que `shuffledChoiceOrder`, généralisé aux 7 (ou N) entrées d'une question INTRUS jouée nativement. */
export function shuffledEntryOrder(seed: string, entryCount: number): number[] {
    return shuffledRange(seed, entryCount);
}

/**
 * Transforme une question INTRUS en question QCM 4 choix (l'intrus + 3
 * distracteurs corrects tirés au hasard parmi les autres entrées) : c'est
 * l'unique façon dont une question INTRUS peut être tirée hors de son quizz
 * Coup par Coup dédié (cf. FORCED_TYPE_ALLOWED_MODES.QCM) — jamais sous sa
 * forme native (7 entrées), toujours déjà convertie en QCM indiscernable
 * d'une vraie question QCM pour verify()/sanitizeQuestionForBroadcast.
 */
export function resolveIntrusAsQcm(question: any, seed: string): any {
    // Champs propres au mode natif retirés explicitement : le résultat ne
    // doit garder aucune trace de la forme Intrus (7 entrées, titre "point
    // commun") une fois converti en QCM.
    const { entries: rawEntries, intrusIndex: rawIntrusIndex, qcmTitle, title: _nativeTitle, ...rest } = question;
    const entries: string[] = rawEntries ?? [];
    const intrusIndex: number = rawIntrusIndex;
    const correctIndices = entries.map((_, i) => i).filter((i) => i !== intrusIndex);

    const rand = seededRandom(seed);
    for (let i = correctIndices.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [correctIndices[i], correctIndices[j]] = [correctIndices[j], correctIndices[i]];
    }
    // 4 index dans `entries` : l'intrus + 3 distracteurs corrects, puis mélangés ensemble.
    const pool = [intrusIndex, ...correctIndices.slice(0, 3)];
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const choices: Record<string, string> = {};
    let answer = 1;
    pool.forEach((entryIndex, slot) => {
        choices[`ans${slot + 1}`] = entries[entryIndex];
        if (entryIndex === intrusIndex) answer = slot + 1;
    });

    return { ...rest, mode: "QCM", title: qcmTitle, choices, answer };
}

/**
 * Ordre d'affichage des 2 propositions du mode Duo (a, b), mélangé de façon
 * déterministe à partir du seed — même principe que `shuffledChoiceOrder`.
 */
export function shuffledPairOrder<T>(seed: string, a: T, b: T): [T, T] {
    const rand = seededRandom(seed);
    return rand() < 0.5 ? [a, b] : [b, a];
}

/** Article en tête, suivi d'une espace (ou d'une apostrophe) : « Lens » et « Un » seul restent entiers. */
const LEADING_ARTICLE = /^(?:(?:de )?l'\s*|d'\s*|(?:de la|le|la|les|un|une|des|du|the) )(?=\S)/;

/**
 * Forme comparée des réponses tapées : accents, casse, espaces, article de
 * tête, apostrophes, guillemets, traits d'union et ponctuation finale ne
 * comptent pas. Les claviers d'iPhone tapent « ’ » et non « ' ».
 */
export function normalizeText(str: string): string {
    const base = str
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/œ/g, "oe").replace(/æ/g, "ae")
        .replace(/[’‘`´ʼ]/g, "'")
        .replace(/["«»“”]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    const bare = base
        .replace(LEADING_ARTICLE, "")
        .replace(/(\p{L})[-‐‑–](?=\p{L})/gu, "$1")
        .replace(/[.!?…]+$/, "")
        .replace(/['\s]/g, "");
    // Réponse faite seulement de ponctuation : on la garde telle quelle plutôt que vide.
    return bare || base.replace(/\s/g, "");
}
