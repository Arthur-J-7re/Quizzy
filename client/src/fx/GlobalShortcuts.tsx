import { useContext, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogTitle, IconButton } from "@mui/material";
import CloseRounded from "@mui/icons-material/CloseRounded";
import { AuthContext } from "../context/authentContext";
import { isTypingTarget, useHotkey } from "./hooks";
import { BodyPortal } from "./BodyPortal";
import { play, toggleMuted } from "./sound";
import "./fx.css";

import { ROUTES } from "../routes";
interface NavTarget {
    key: string;
    path: string;
    label: string;
    auth?: boolean;
}

const NAV: NavTarget[] = [
    { key: "h", path: "/", label: "Accueil" },
    { key: "p", path: ROUTES.play, label: "Jouer" },
    { key: "j", path: ROUTES.roomJoin, label: "Rejoindre un salon" },
    { key: "s", path: ROUTES.roomCreate, label: "Créer un salon" },
    { key: "q", path: ROUTES.questions, label: "Mes questions", auth: true },
    { key: "z", path: ROUTES.quizzes, label: "Mes quizz", auth: true },
    { key: "t", path: ROUTES.themes, label: "Mes thèmes", auth: true },
    { key: "e", path: ROUTES.emissions, label: "Mes émissions", auth: true },
    { key: "c", path: ROUTES.questionNew, label: "Nouvelle question", auth: true },
    { key: "a", path: ROUTES.achievements, label: "Mes succès", auth: true },
];

const CHORD_TIMEOUT = 1500;

export function Kbd({ children }: { children: React.ReactNode }) {
    return <kbd className="fxKbd">{children}</kbd>;
}

/** Premier champ de recherche visible de la page (libellé, placeholder ou aria-label « Recherch… »). */
function findSearchInput(): HTMLInputElement | null {
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>("input:not([type=hidden]):not([disabled])"));
    return (
        inputs.find((input) => {
            if (!input.offsetParent) return false;
            const text = [input.placeholder, input.getAttribute("aria-label"), input.labels?.[0]?.textContent]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
            return text.includes("recherch");
        }) ?? null
    );
}

/**
 * Raccourcis valables sur tout le site :
 * - `?` : aide des raccourcis
 * - `g` puis une lettre : navigation (façon GitHub)
 * - `/` : focus sur la recherche de la page
 * - `m` : couper/rétablir le son
 * Plus un léger « tap » sonore sur chaque bouton cliqué.
 */
export function GlobalShortcuts() {
    const navigate = useNavigate();
    const auth = useContext(AuthContext);
    const connected = Boolean(auth?.user);
    const [helpOpen, setHelpOpen] = useState(false);
    const [chord, setChord] = useState(false);
    const chordTimer = useRef<number | undefined>(undefined);

    useHotkey("?", () => {
        play("pop");
        setHelpOpen((o) => !o);
    }, { allowInModal: true });

    useHotkey("m", () => {
        if (chord) return;
        toggleMuted();
    });

    useHotkey("/", (e) => {
        const input = findSearchInput();
        if (!input) return;
        e.preventDefault();
        input.focus();
        input.select();
    });

    useHotkey("g", () => {
        setChord(true);
        window.clearTimeout(chordTimer.current);
        chordTimer.current = window.setTimeout(() => setChord(false), CHORD_TIMEOUT);
    }, { enabled: !chord });

    // Seconde touche de la séquence « g … ».
    useEffect(() => {
        if (!chord) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
            if (e.key === "Shift") return;
            const target = NAV.find((n) => n.key === e.key.toLowerCase());
            window.clearTimeout(chordTimer.current);
            setChord(false);
            if (!target) return;
            e.preventDefault();
            play("pop");
            navigate(target.auth && !connected ? ROUTES.login : target.path);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [chord, connected, navigate]);

    // « Tap » sonore discret sur les boutons (les cartes de réponse en jeu ont leur propre son).
    useEffect(() => {
        const onDown = (e: PointerEvent) => {
            if (e.button !== 0) return;
            const el = (e.target as HTMLElement | null)?.closest<HTMLElement>("button, [role=button], .MuiButtonBase-root");
            if (!el || el.matches(":disabled, .Mui-disabled, [aria-disabled=true]")) return;
            if (el.closest("[data-sfx=off]")) return;
            play("tap");
        };
        window.addEventListener("pointerdown", onDown, { capture: true });
        return () => window.removeEventListener("pointerdown", onDown, { capture: true });
    }, []);

    return (
        <>
            {chord && (
                <BodyPortal>
                <div className="fxChordHint" role="status">
                    <Kbd>g</Kbd> puis… {NAV.slice(0, 5).map((n) => (
                        <span key={n.key}><Kbd>{n.key}</Kbd> {n.label}</span>
                    ))}
                    <span>· <Kbd>?</Kbd> tout voir</span>
                </div>
                </BodyPortal>
            )}
            <Dialog open={helpOpen} onClose={() => setHelpOpen(false)} maxWidth="xs" fullWidth>
                <DialogTitle sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontWeight: 800 }}>
                    Raccourcis clavier
                    <IconButton size="small" onClick={() => setHelpOpen(false)} aria-label="Fermer">
                        <CloseRounded fontSize="small" />
                    </IconButton>
                </DialogTitle>
                <DialogContent>
                    <div className="fxShortcutsGrid">
                        <h4>Partout</h4>
                        <span className="fxShortcutsKeys"><Kbd>?</Kbd></span><span>Afficher cette aide</span>
                        <span className="fxShortcutsKeys"><Kbd>/</Kbd></span><span>Aller à la recherche</span>
                        <span className="fxShortcutsKeys"><Kbd>M</Kbd></span><span>Couper / rétablir le son</span>
                        <span className="fxShortcutsKeys"><Kbd>F</Kbd></span><span>Amis : ouvrir / fermer la bulle (connecté)</span>
                        <span className="fxShortcutsKeys"><Kbd>Échap</Kbd></span><span>Amis : revenir à la liste, puis fermer</span>

                        <h4>Navigation</h4>
                        {NAV.map((n) => (
                            <span key={n.key} style={{ display: "contents" }}>
                                <span className="fxShortcutsKeys"><Kbd>G</Kbd><Kbd>{n.key.toUpperCase()}</Kbd></span>
                                <span>{n.label}</span>
                            </span>
                        ))}

                        <h4>En partie</h4>
                        <span className="fxShortcutsKeys"><Kbd>1</Kbd>…<Kbd>9</Kbd></span><span>Choisir une réponse</span>
                        <span className="fxShortcutsKeys"><Kbd>A</Kbd>…<Kbd>D</Kbd></span><span>Choisir une réponse (QCM)</span>
                        <span className="fxShortcutsKeys"><Kbd>Entrée</Kbd></span><span>Valider sa réponse</span>
                        <span className="fxShortcutsKeys"><Kbd>Espace</Kbd><Kbd>B</Kbd></span><span>Buzzer (9 points, Face à face, Joker)</span>
                        <span className="fxShortcutsKeys"><Kbd>←</Kbd><Kbd>→</Kbd></span><span>Avatar : option précédente / suivante</span>
                        <span className="fxShortcutsKeys"><Kbd>Espace</Kbd></span><span>Hôte : question suivante</span>
                        <span className="fxShortcutsKeys"><Kbd>T</Kbd></span><span>Chambrer les autres joueurs</span>
                        <span className="fxShortcutsKeys"><Kbd>P</Kbd></span><span>Phare Ouest : revenir à « Prendre le point »</span>
                        <span className="fxShortcutsKeys"><Kbd>←</Kbd><Kbd>→</Kbd> puis <Kbd>1</Kbd>–<Kbd>5</Kbd></span><span>Cinq Étages : choisir l'échelle, puis le barreau</span>
                        <span className="fxShortcutsKeys"><Kbd>←</Kbd><Kbd>↑</Kbd><Kbd>↓</Kbd><Kbd>→</Kbd> puis <Kbd>Entrée</Kbd></span><span>Conquête : choisir une case</span>
                        <span className="fxShortcutsKeys"><Kbd>Espace</Kbd><Kbd>Entrée</Kbd></span><span>Classement final : passer la cérémonie</span>
                        <span className="fxShortcutsKeys"><Kbd>Entrée</Kbd></span><span>Fin de partie : revenir au salon</span>

                        <h4>Salon</h4>
                        <span className="fxShortcutsKeys"><Kbd>Entrée</Kbd></span><span>Entrée du salon : rejoindre (« C'est parti ! »)</span>
                        <span className="fxShortcutsKeys"><Kbd>Entrée</Kbd></span><span>Hôte : lancer la partie</span>
                        <span className="fxShortcutsKeys"><Kbd>Entrée</Kbd></span><span>Présentateur : valider le départage des ex æquo</span>
                        <span className="fxShortcutsKeys"><Kbd>Entrée</Kbd></span><span>Arbitre : valider la correction (Battle Royale)</span>
                        <span className="fxShortcutsKeys"><Kbd>Espace</Kbd></span><span>Hôte : passer les règles de l'animateur</span>
                        <span className="fxShortcutsKeys"><Kbd>1</Kbd>–<Kbd>4</Kbd></span><span>Salon en équipes : rejoindre l'équipe n</span>
                        <span className="fxShortcutsKeys"><Kbd>R</Kbd></span><span>Hôte : répartir les équipes au hasard</span>
                        <span className="fxShortcutsKeys"><Kbd>Entrée</Kbd></span><span>Duel : je suis prêt</span>
                        <span className="fxShortcutsKeys"><Kbd>Échap</Kbd></span><span>Duel : annuler la recherche d'adversaire</span>
                        <span className="fxShortcutsKeys"><Kbd>Entrée</Kbd></span><span>Solo : question suivante</span>
                        <span className="fxShortcutsKeys"><Kbd>1</Kbd>…<Kbd>0</Kbd></span><span>Masque-mot : masquer ou découvrir un mot</span>
                        <span className="fxShortcutsKeys"><Kbd>Entrée</Kbd></span><span>Masque-mot : afficher la question, valider, manche suivante</span>

                        <h4>Paramètres du compte</h4>
                        <span className="fxShortcutsKeys"><Kbd>Ctrl</Kbd><Kbd>S</Kbd></span><span>Enregistrer l'avatar</span>

                        <h4>Création de question</h4>
                        <span className="fxShortcutsKeys"><Kbd>Ctrl</Kbd><Kbd>S</Kbd></span><span>Enregistrer la question</span>

                        <h4>Création sur place (bouton « Nouvelle question » ou « Nouveau thème » d'un éditeur)</h4>
                        <span className="fxShortcutsKeys"><Kbd>Ctrl</Kbd><Kbd>S</Kbd></span><span>Créer et ajouter à l'éditeur</span>
                        <span className="fxShortcutsKeys"><Kbd>Ctrl</Kbd><Kbd>Entrée</Kbd></span><span>Question : créer, ajouter et en écrire une autre</span>
                        <span className="fxShortcutsKeys"><Kbd>Échap</Kbd></span><span>Fermer le panneau (le brouillon est gardé)</span>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
