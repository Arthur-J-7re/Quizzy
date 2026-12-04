import { useState } from "react";
import { AVATAR_OPTION_COUNTS, randomAvatar, type AvatarConfig } from "shared-types";
import CasinoRounded from "@mui/icons-material/CasinoRounded";
import { Avatar, AVATAR_COLORS, AVATAR_LABELS } from "./Avatar";
import { play } from "../../fx/sound";
import { useHotkey } from "../../fx/hooks";
import "./Avatar.css";

type Trait = keyof AvatarConfig;

const TABS: { key: Trait; label: string }[] = [
    { key: "color", label: "Couleur" },
    { key: "shape", label: "Forme" },
    { key: "pattern", label: "Motif" },
    { key: "eyes", label: "Yeux" },
    { key: "mouth", label: "Bouche" },
    { key: "accessory", label: "Accessoire" },
];

function optionLabel(trait: Trait, i: number) {
    if (trait === "color") return AVATAR_COLORS[i].name;
    return AVATAR_LABELS[trait][i];
}

/**
 * Éditeur d'avatar : grand aperçu qui sautille à chaque changement, un
 * onglet par trait, et une grille d'aperçus où chaque option est déjà
 * appliquée à l'avatar courant (on voit le résultat avant de cliquer).
 * Flèches ← → : option précédente/suivante du trait affiché.
 */
export function AvatarEditor({
    value,
    onChange,
    name,
    compact = false,
}: {
    value: AvatarConfig;
    onChange: (next: AvatarConfig) => void;
    name: string;
    compact?: boolean;
}) {
    const [tab, setTab] = useState<Trait>("color");
    const [bump, setBump] = useState(0);

    const apply = (next: AvatarConfig, pitch = 1) => {
        onChange(next);
        setBump((b) => b + 1);
        play("select", { pitch });
    };

    const cycle = (delta: number) => {
        const count = AVATAR_OPTION_COUNTS[tab];
        apply({ ...value, [tab]: (value[tab] + delta + count) % count });
    };
    useHotkey("ArrowRight", () => cycle(1));
    useHotkey("ArrowLeft", () => cycle(-1));

    return (
        <div className={`avatarEditor${compact ? " compact" : ""}`}>
            <div className="avatarEditorPreview">
                <span key={bump} className="avatarEditorPop">
                    <Avatar config={value} name={name} size={compact ? 96 : 132} />
                </span>
                <button
                    type="button"
                    className="avatarEditorRandom"
                    onClick={() => {
                        apply(randomAvatar(), 1.2);
                        play("pop");
                    }}
                    aria-label="Avatar aléatoire"
                    title="Avatar aléatoire"
                >
                    <CasinoRounded fontSize="small" /> Surprise !
                </button>
            </div>

            <div className="avatarEditorPanel">
                <div className="avatarEditorTabs" role="tablist">
                    {TABS.map((t) => (
                        <button
                            key={t.key}
                            type="button"
                            role="tab"
                            aria-selected={tab === t.key}
                            className={tab === t.key ? "active" : ""}
                            onClick={() => setTab(t.key)}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
                <div className="avatarEditorOptions" role="tabpanel">
                    {Array.from({ length: AVATAR_OPTION_COUNTS[tab] }, (_, i) => {
                        const selected = value[tab] === i;
                        return (
                            <button
                                key={`${tab}-${i}`}
                                type="button"
                                className={`avatarEditorOption${selected ? " selected" : ""}`}
                                onClick={() => apply({ ...value, [tab]: i }, 1 + i * 0.04)}
                                title={optionLabel(tab, i)}
                                aria-label={optionLabel(tab, i)}
                                aria-pressed={selected}
                                data-sfx="off"
                            >
                                {tab === "color" ? (
                                    <span className="avatarEditorSwatch" style={{ background: AVATAR_COLORS[i].body }} />
                                ) : (
                                    <Avatar config={{ ...value, [tab]: i }} size={compact ? 44 : 52} />
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
