/**
 * Textes du bouton « Comment ça marche ? » des formulaires de création et des panneaux sur place.
 * Regroupés ici pour être relus et corrigés d'un coup ; ils doivent suivre les contrôles des formulaires.
 */
export type HelpTopic =
    | "question" | "theme" | "quizz" | "grid" | "pickban" | "timer" | "joker" | "cinqEtages" | "conquete" | "emission"
    | "ninePoints" | "faceAFace" | "coupParCoup" | "fourInARow"
    | "quickQuestion" | "quickTheme";

const PUBLICATION = "Un quizz, un thème ou une émission n'est public que si vous le demandez (case « Privé » décochée) et que toutes ses questions sont validées par un admin. Envoyez-les en validation depuis « Mes questions », ou toutes d'un coup depuis l'encart de publication du formulaire.";
const FROM_EMISSION = "Ce quizz sert uniquement au modèle d'émission : une fois enregistré, vous revenez à l'émission et il est choisi dans son étape.";
const CREATE_ON_THE_SPOT = "Il vous manque une question ? « Nouvelle question » la crée sans quitter la page et l'ajoute tout de suite.";
const CREATE_THEME_ON_THE_SPOT = "Il vous manque un thème ? « Nouveau thème » le crée à partir de questions existantes et l'ajoute tout de suite.";

export const CREATION_HELP: Record<HelpTopic, { title: string; points: string[] }> = {
    question: {
        title: "Créer une question",
        points: [
            "Une question sert dans tous les modes de jeu : les quizz que vous composez, mais aussi les tirages au hasard (Points, Battle Royale, émission automatique…).",
            "Le format décide de la façon d'y répondre : QCM (4 propositions, une bonne), réponse libre (le joueur tape, plusieurs réponses acceptées possibles), Duo / Carré / Cash (2, 4 ou aucune proposition, au choix du joueur, et plus de points sans aide), Vrai ou faux, Intrus (7 entrées, une fausse) et Face à face (4 indices de plus en plus faciles).",
            "La difficulté va de 1 à 10. Elle range les questions par niveau, par exemple les barreaux de Cinq Étages.",
            "Les tags servent au tirage au hasard : une question sans tag n'est jamais tirée. Il en faut au moins un.",
            "Une nouvelle question est privée. Elle ne sert aux tirages au hasard qu'une fois validée par un admin : envoyez-la en validation dès l'enregistrement, ou plus tard depuis « Mes questions ».",
            "« Ajouter directement à… » la range en même temps dans vos thèmes ou quizz Liste.",
            "Ctrl+S enregistre.",
        ],
    },
    theme: {
        title: "Créer un thème",
        points: [
            "Un thème regroupe des questions sur un même sujet. Il sert dans les modes à thèmes : Grid, Pick & Ban, Timer, Cinq Étages et l'étape « 4 à la suite » d'une émission.",
            "Chaque mode a son minimum : 1 question pour le Timer, 2 pour Pick & Ban, autant que de cases par thème pour la Grid, 5 pour une échelle de Cinq Étages.",
            "Cherchez des questions par texte ou par tag, puis cliquez pour les ajouter ou les retirer.",
            CREATE_ON_THE_SPOT,
            "Les tags (5 au plus) servent au remplissage automatique des quizz à thèmes.",
            PUBLICATION,
        ],
    },
    quizz: {
        title: "Créer un quizz Liste",
        points: [
            "Le quizz Liste pose ses questions dans l'ordre choisi, à tout le salon en même temps. On le joue en mode Quizz ou dans une étape d'émission.",
            "Le type imposé limite les formats joués (QCM seulement, Cash…). Une question d'un autre format est ignorée en partie, et le panneau « Nouvelle question » ne la propose pas.",
            "Le barème choisit comment les points sont comptés (fixes, selon la rapidité…).",
            "Cliquez sur une question pour l'ajouter ; l'ordre de la liste est l'ordre de la partie.",
            CREATE_ON_THE_SPOT,
            "Défi : un quizz d'au moins 5 questions, toutes validées, peut être proposé en défi solo. Il devient public et passe en modération.",
            PUBLICATION,
        ],
    },
    grid: {
        title: "Créer un quizz Grid",
        points: [
            "Chaque joueur reçoit un thème et sa couleur. Les couleurs s'affichent quelques secondes au début, puis se cachent : à chacun de retenir où sont ses cases.",
            "Choisissez au moins 2 thèmes, un par joueur attendu. Chaque thème doit compter au moins autant de questions que de cases par thème.",
            "Les cases sans thème prennent des questions génériques : ajoutez-en assez pour les remplir.",
            CREATE_THEME_ON_THE_SPOT,
            "Le rythme règle la mémorisation et le temps de réponse ; le barème, les points d'une case.",
            PUBLICATION,
        ],
    },
    pickban: {
        title: "Créer un quizz Pick & Ban",
        points: [
            "La partie commence par 1 min 30 de découverte des thèmes (avec leur image), puis une draft : chacun prend un thème, en bannit un (si activé) ou en donne un à un autre, 30 s par choix.",
            "Ensuite, chacun répond aux questions des thèmes obtenus.",
            "Choisissez au moins 2 thèmes, avec au moins 2 questions chacun. Prévoyez plus de thèmes que de joueurs, sinon la draft n'a pas d'intérêt.",
            CREATE_THEME_ON_THE_SPOT,
            "« Voir en jeu » montre les thèmes comme les joueurs les verront.",
            PUBLICATION,
        ],
    },
    timer: {
        title: "Créer un quizz Timer",
        points: [
            "Chacun son tour, un joueur a un temps limité pour répondre au plus de questions possible de son thème.",
            "Une mauvaise réponse remet la question en fin de file, et le chrono continue de tourner.",
            "Choisissez au moins 2 thèmes, un par joueur attendu.",
            CREATE_THEME_ON_THE_SPOT,
            "Le rythme règle le temps de chaque tour ; le barème, les points d'une bonne réponse.",
            PUBLICATION,
        ],
    },
    joker: {
        title: "Créer un quizz Joker en folie",
        points: [
            "Trois manches : QCM, QCM de rapidité, puis buzzer en réponse libre. Avant chaque question, les joueurs voient le thème et peuvent jouer un joker (bloquer, voler, doubler).",
            "Il faut au moins 15 questions : deux tiers à choix (QCM, Duo / Carré / Cash, Intrus) dans la 1ʳᵉ colonne, un tiers à réponse libre (libre ou Cash) dans la 2ᵉ. Le total doit être un multiple de 3.",
            "Chaque colonne ne propose que les formats qu'elle accepte, y compris pour une nouvelle question.",
            CREATE_ON_THE_SPOT,
            PUBLICATION,
        ],
    },
    cinqEtages: {
        title: "Créer un quizz Cinq Étages",
        points: [
            "Chaque thème devient une échelle de 5 barreaux, de 1 point en bas à 5 points en haut. Chacun son tour, un joueur choisit un barreau libre et répond seul.",
            "Il faut de 3 à 6 échelles. Seuls les thèmes d'au moins 5 questions peuvent devenir une échelle.",
            "Les barreaux sont pré-remplis par difficulté ; changez la question d'un barreau avec sa liste. Une même question ne peut pas occuper deux barreaux.",
            CREATE_THEME_ON_THE_SPOT,
            PUBLICATION,
        ],
    },
    conquete: {
        title: "Créer un quizz Conquête",
        points: [
            "Une grille de 5×5 à 8×8. Chacun son tour, un joueur choisit une case libre et répond seul : juste, la case et ses 4 voisines prennent sa couleur ; faux, la case se grise.",
            "Chaque case a une question et un indice (40 caractères au plus) que les joueurs voient avant de choisir. Les cases sont nommées comme aux échecs : A1 en haut à gauche, les lettres pour les colonnes et les chiffres pour les lignes.",
            "Cliquez sur une case, puis choisissez sa question ou créez-la avec « Nouvelle question ». L'indice est pré-rempli avec le premier tag de la question et reste modifiable.",
            "En série (« en écrire une autre »), le panneau passe à la case vide suivante, et se ferme quand la grille est pleine.",
            "Réduire la grille demande confirmation si des cases remplies disparaissent.",
            PUBLICATION,
        ],
    },
    emission: {
        title: "Créer une émission",
        points: [
            "Une émission enchaîne plusieurs étapes dans un même salon : quizz Liste, Points, Battle Royale, Grid, Pick & Ban, Timer, Duel…",
            "Partez d'un modèle ou composez le déroulé étape par étape. Chaque étape a son mode et, selon le mode, son quizz ou ses réglages.",
            "Entre deux étapes, une coupe peut éliminer les derniers du classement.",
            "Une étape qui demande un quizz ne s'enregistre pas sans lui : choisissez-en un, ou « Créer un quizz » pour ouvrir la page de création du bon mode : l'émission en cours est gardée, et le nouveau quizz est choisi dans l'étape à votre retour. « Modifier ce quizz » fonctionne de la même façon.",
            CREATE_ON_THE_SPOT,
            PUBLICATION,
        ],
    },
    ninePoints: {
        title: "Créer un quizz « 9 points gagnants »",
        points: [
            "Première manche de « Questions pour un Champion » : les questions sont posées à tous, le premier qui répond juste marque.",
            "Les questions valent 1, 2 puis 3 points, en boucle : rangez-les de la plus facile à la plus difficile.",
            "Il faut au moins 30 questions, en réponse libre ou Duo / Carré / Cash.",
            "« Remplir automatiquement » complète avec des questions validées ; « Nouvelle question » en crée une sans quitter la page.",
            FROM_EMISSION,
        ],
    },
    faceAFace: {
        title: "Créer un quizz « Face à face »",
        points: [
            "Duel final de « Questions pour un Champion » : chaque question se dévoile indice par indice.",
            "Il faut au moins 30 questions au format Face à face (4 indices, du plus difficile au plus facile).",
            "Les questions sont posées dans l'ordre de la liste.",
            "« Nouvelle question » crée une question Face à face sans quitter la page.",
            FROM_EMISSION,
        ],
    },
    coupParCoup: {
        title: "Créer un quizz « Coup par Coup »",
        points: [
            "Deuxième manche des « 12 Coups de Midi » : chacun son tour, un joueur choisit une entrée et doit éviter l'intrus.",
            "Seules les questions Intrus à exactement 7 entrées sont acceptées.",
            "Les questions sont posées dans l'ordre de la liste.",
            "« Nouvelle question » crée un Intrus sans quitter la page.",
            FROM_EMISSION,
        ],
    },
    fourInARow: {
        title: "Créer un quizz « 4 à la suite »",
        points: [
            "Deuxième manche de « Questions pour un Champion » : chacun son tour, un joueur choisit un thème et doit enchaîner 4 bonnes réponses d'affilée avant la fin du chrono.",
            "Il faut exactement 4 thèmes, d'au moins 12 questions chacun. Un thème trop court est refusé, y compris au lancement d'un ancien quizz.",
            "Cochez le thème mystère : son titre reste caché aux joueurs tant qu'il n'est pas choisi.",
            "L'ordre des thèmes est celui de l'affichage. « Nouveau thème » en crée un à partir de questions existantes.",
            "La durée d'un tour se règle dans l'étape de l'émission.",
            FROM_EMISSION,
        ],
    },
    quickQuestion: {
        title: "Créer une question sur place",
        points: [
            "La question est créée dans votre bibliothèque, puis ajoutée tout de suite à l'éditeur ouvert, même s'il n'est pas encore enregistré.",
            "Seuls les formats jouables là où la question va servir sont proposés (type imposé du quizz, colonne du Joker…).",
            "Il faut un intitulé, les réponses du format et au moins un tag.",
            "Ctrl+S crée la question et ferme le panneau. Ctrl+Entrée la crée et repart sur une question vide en gardant format, difficulté et tags, pratique pour en écrire plusieurs à la suite.",
            "Échap ferme le panneau sans rien perdre : le brouillon vous attend à la réouverture.",
            "La question est privée. Envoyez-la en validation pour qu'elle serve aux tirages au hasard et que le quizz puisse devenir public.",
        ],
    },
    quickTheme: {
        title: "Créer un thème sur place",
        points: [
            "Le thème est créé dans votre bibliothèque, puis ajouté tout de suite au quizz ouvert.",
            "Il se compose uniquement de questions existantes : cherchez-les par texte ou par tag et cliquez pour les ajouter. Pour écrire une question, passez par « Mes questions » ou un éditeur de quizz.",
            "Le panneau indique le minimum de questions demandé par ce mode.",
            "Ctrl+S crée le thème, Échap ferme le panneau.",
        ],
    },
};
