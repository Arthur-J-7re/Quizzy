import { useNavigate, useLocation } from "react-router-dom";
import "./QuizzModeNav.css";

/**
 * Onglets de format, communs à la création de quizz et de question : même
 * composant, même place (juste sous le titre de la page), même style.
 */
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

const MODES = [
    { key: "/create-a-quizz", label: "Liste" },
    { key: "/create-a-grid-quizz", label: "Grid (mémoire)" },
    { key: "/create-a-pickban-quizz", label: "Pick & Ban" },
    { key: "/create-a-timer-quizz", label: "Timer" },
    { key: "/create-a-joker-quizz", label: "Joker en folie" },
];

/** Chaque format de quizz a sa page : un onglet navigue vers elle. */
export function QuizzModeNav() {
    const navigate = useNavigate();
    const location = useLocation();
    return <ModeTabs label="Format du quizz" items={MODES} selected={location.pathname} onSelect={(path) => navigate(path)} />;
}

export default QuizzModeNav;
