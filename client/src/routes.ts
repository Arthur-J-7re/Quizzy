/**
 * Toutes les URLs du site, en un seul endroit : les pages et les liens passent
 * par ici plutôt que de recopier des chaînes. Les anciennes URLs (anglaises,
 * /play/test…) redirigent vers celles-ci (cf. LEGACY_REDIRECTS dans main.tsx).
 */
type Id = string | number;

/** Segment d'URL de chaque mode de quizz ("" = quizz classique, mode LIST). */
export const QUIZZ_MODE_SLUG: Record<string, string> = {
    LIST: "",
    GRID: "grid",
    PICKANDBAN: "pickban",
    TIMER: "timer",
    JOKER: "joker",
    CINQETAGES: "cinq-etages",
    CONQUETE: "conquete",
    // Quizz réservés aux modèles d'émission : pages ouvertes depuis l'éditeur d'émission seulement.
    NINE_POINTS: "9-points",
    FACE_A_FACE_LIST: "face-a-face",
    COUP_PAR_COUP: "coup-par-coup",
    FOUR_IN_A_ROW: "4-a-la-suite",
};

const quizzBase = (mode = "LIST") => {
    const slug = QUIZZ_MODE_SLUG[mode] ?? "";
    return slug ? `/quizz/${slug}` : "/quizz";
};

export const ROUTES = {
    home: "/",
    login: "/connexion",
    profile: "/profil",
    accountEdit: "/profil/modifier",
    achievements: "/profil/succes",
    qrShare: "/qr",

    play: "/jouer",
    roomCreate: "/jouer/creer",
    roomJoin: "/jouer/rejoindre",
    room: (id: Id) => `/jouer/salon/${id}`,
    roomScreen: (id: Id) => `/jouer/ecran/${id}`,
    playDuo: "/jouer/duo",
    /** Choix d'un duel : contre un inconnu (file d'attente) ou un ami (salon par code). */
    playDuel: (opponent: "hasard" | "ami") => `/jouer/duo/duel/${opponent}`,
    playMasqueMot: "/jouer/duo/masque-mot",
    leaderboard: "/jouer/classements",
    playSolo: "/jouer/solo",
    playTraining: "/jouer/solo/entrainement",
    playChallenges: "/jouer/solo/defis",
    playChallenge: (id: Id) => `/jouer/solo/defis/${id}`,

    questions: "/questions",
    questionNew: "/questions/nouvelle",
    questionEdit: (id: Id) => `/questions/${id}/modifier`,

    quizzes: "/quizz",
    /** `mode` : valeur `mode` du quizz (LIST, GRID, PICKANDBAN, TIMER, JOKER). */
    quizzNew: (mode?: string) => `${quizzBase(mode)}/nouveau`,
    quizzEdit: (id: Id, mode?: string) => `${quizzBase(mode)}/${id}/modifier`,

    themes: "/themes",
    themeNew: "/themes/nouveau",
    themeEdit: (id: Id) => `/themes/${id}/modifier`,

    emissions: "/emissions",
    emissionNew: "/emissions/nouvelle",
    emissionEdit: (id: Id) => `/emissions/${id}/modifier`,

    adminDashboard: "/admin",
    adminModeration: "/admin/moderation",
    adminChallenges: "/admin/defis",
    adminTeam: "/admin/equipe",
    adminHosts: "/admin/animateurs",
    adminCosmetics: "/admin/pieces",
} as const;

/** Page de modification (`…/:id/modifier`) plutôt que de création. */
export const isEditPath = (pathname: string) => pathname.endsWith("/modifier");

/** Pages de jeu sous /jouer : elles partagent un même socket (cf. PlayRoutes). */
export const isPlayPath = (pathname: string) => pathname === ROUTES.play || pathname.startsWith(`${ROUTES.play}/`);
