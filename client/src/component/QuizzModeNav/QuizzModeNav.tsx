import { useNavigate, useLocation } from "react-router-dom";
import "./QuizzModeNav.css";
import { CreationCard } from "../CreationLayout/CreationLayout";
import { MODE_ART } from "../GameUI/ModeArt";
import { ROUTES } from "../../routes";

/** Onglets de format (aperçu Pick & Ban). */
export function ModeTabs<K extends string>({
    label,
    items,
    selected,
    onSelect,
}: {
    label: string;
    items: { key: K; label: string }[];
    selected: K;
    onSelect: (key: K) => void;
}) {
    return (
        <div className="quizzModeSelector" role="tablist" aria-label={label}>
            <span className="quizzModeLabel">{label}</span>
            <div className="quizzModeRail">
                {items.map((item) => (
                    <button
                        key={item.key}
                        type="button"
                        role="tab"
                        aria-selected={item.key === selected}
                        className={["modeTab", item.key === selected ? "modeTabActive" : ""].join(" ")}
                        onClick={() => onSelect(item.key)}
                    >
                        {item.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

// `art` : illustration de la création de salon (component/GameUI/modes/<art>.svg).
const MODES = [
    { path: ROUTES.quizzNew(), art: "List", label: "Liste", desc: "Tes questions, dans l'ordre que tu choisis." },
    { path: ROUTES.quizzNew("GRID"), art: "Grid", label: "Grid mémoire", desc: "Mémorise la grille, vise les cases de ton thème." },
    { path: ROUTES.quizzNew("PICKANDBAN"), art: "PickBan", label: "Pick & Ban", desc: "Choisis, bannis, puis défends tes thèmes." },
    { path: ROUTES.quizzNew("TIMER"), art: "Timer", label: "Timer", desc: "Chacun son thème, un max de réponses avant la fin du chrono." },
    { path: ROUTES.quizzNew("JOKER"), art: "Joker", label: "Joker en folie", desc: "Bloque, vole et double grâce à tes jokers." },
    { path: ROUTES.quizzNew("CINQETAGES"), art: "CinqEtages", label: "Cinq Étages", desc: "Choisis ta marche : 1 à 5 points selon la difficulté." },
    { path: ROUTES.quizzNew("CONQUETE"), art: "Conquete", label: "Conquête", desc: "Colorie la grille à ta couleur." },
];

/**
 * Carte « Format » de la création de quizz, comme celle des questions. Chaque
 * format a sa propre page : une tuile navigue vers elle.
 */
export function QuizzModeNav({ step }: { step: number }) {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    return (
        <CreationCard step={step} title="Format">
            <div className="qfModes" role="radiogroup" aria-label="Format du quizz">
                {MODES.map((m) => {
                    const Art = MODE_ART[m.art];
                    const on = pathname === m.path;
                    return (
                        <button
                            type="button"
                            key={m.path}
                            role="radio"
                            aria-checked={on}
                            className={`qfMode${on ? " on" : ""}`}
                            onClick={() => !on && navigate(m.path)}
                        >
                            <span className="qfModeIcon qfModeArt" aria-hidden><Art /></span>
                            <span className="qfModeLabel">{m.label}</span>
                            <span className="qfModeDesc">{m.desc}</span>
                        </button>
                    );
                })}
            </div>
        </CreationCard>
    );
}

export default QuizzModeNav;
