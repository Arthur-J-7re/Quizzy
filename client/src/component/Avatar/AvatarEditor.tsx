import { useEffect, useState } from "react";
import { BodyPortal } from "../../fx/BodyPortal";
import {
    ACHIEVEMENTS, AVATAR_OPTION_COUNTS, CATALOG_TRAITS, canUsePiece, pieceStatus, piecesDiffer, randomAvatar, restrictAvatar, sortPieces,
    type AvatarConfig, type PieceAccess,
} from "shared-types";
import CasinoRounded from "@mui/icons-material/CasinoRounded";
import Lock from "@mui/icons-material/Lock";
import { getToken } from "../../tools/requestScheme";
import { useAchievements } from "../Achievements/achievementStore";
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

// L'index stocké ne bouge jamais (les avatars enregistrés changeraient) : l'ordre d'affichage est à part.
const DISPLAY_ORDER: Partial<Record<Trait, number[]>> = {
    shape: [0, 1, 6, 2, 3, 5, 4],
};
if (import.meta.env.DEV) {
    for (const [t, order] of Object.entries(DISPLAY_ORDER) as [Trait, number[]][]) {
        if ([...order].sort((a, b) => a - b).join() !== Array.from({ length: AVATAR_OPTION_COUNTS[t] }, (_, i) => i).join()) {
            console.warn(`[Avatar] DISPLAY_ORDER.${t} doit lister chaque index une fois (AVATAR_OPTION_COUNTS.${t}).`);
        }
    }
}
// Libres d'abord, puis les pièces de mission groupées par type (cf. sortPieces) ; les couleurs gardent leur ordre.
const displayOrder = (t: Trait) => {
    const base = DISPLAY_ORDER[t] ?? Array.from({ length: AVATAR_OPTION_COUNTS[t] }, (_, i) => i);
    return t === "color" ? base : sortPieces(t, base);
};

function optionLabel(trait: Trait, i: number) {
    if (trait === "color") return AVATAR_COLORS[i].name;
    return AVATAR_LABELS[trait][i];
}

type Mission = (typeof ACHIEVEMENTS)[number];
type Piece = { visible: boolean; usable: boolean; hint?: string; mission?: Mission };

/** Tout sauf la couleur est au catalogue (cf. CATALOG_TRAITS). */
function piece(trait: Trait, i: number, access: PieceAccess): Piece {
    if (trait === "color") return { visible: true, usable: true };
    const ref = { trait, index: i };
    if (canUsePiece(access, ref)) return { visible: true, usable: true };
    const status = pieceStatus(ref);
    const ach = status.kind === "achievement" ? ACHIEVEMENTS.find((a) => a.id === status.achievementId) : undefined;
    // Pièce réservée (donnée par l'admin) ou de mission cachée : invisible tant qu'on ne l'a pas.
    if (!ach || ach.hidden) return { visible: false, usable: false };
    const label = ach.label;
    return { visible: true, usable: false, hint: access ? label : `${label} · Crée un compte pour débloquer`, mission: ach };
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

    const { summary, access } = useAchievements();
    // Bulle de mission d'une pièce verrouillée : survol, focus clavier ou toucher.
    const [tip, setTip] = useState<{ index: number; rect: DOMRect } | null>(null);
    useEffect(() => setTip(null), [tab]);

    // Avatar mémorisé avec une pièce devenue inaccessible. Un compte dont le résumé
    // n'est pas encore arrivé n'est pas jugé : on lui retirerait des pièces à tort.
    useEffect(() => {
        if (!summary && getToken()) return;
        const next = restrictAvatar(value, access);
        if (piecesDiffer(next, value)) onChange(next);
    }, [value, access, summary, onChange]);

    const apply = (next: AvatarConfig, pitch = 1) => {
        onChange(next);
        setBump((b) => b + 1);
        play("select", { pitch });
    };

    const cycle = (delta: number) => {
        const order = displayOrder(tab);
        const count = order.length;
        const at = Math.max(0, order.indexOf(value[tab]));
        // Saute les pièces verrouillées ou cachées.
        for (let step = 1; step <= count; step++) {
            const i = order[(at + delta * step + count * step) % count];
            if (piece(tab, i, access).usable) {
                apply({ ...value, [tab]: i });
                return;
            }
        }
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
                        const next = randomAvatar();
                        for (const trait of CATALOG_TRAITS) {
                            const ok = Array.from({ length: AVATAR_OPTION_COUNTS[trait] }, (_, i) => i).filter((i) => piece(trait, i, access).usable);
                            next[trait] = ok[Math.floor(Math.random() * ok.length)];
                        }
                        apply(next, 1.2);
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
                    {displayOrder(tab).map((i) => {
                        const selected = value[tab] === i;
                        const p = piece(tab, i, access);
                        if (!p.visible) return null;
                        return (
                            <button
                                key={`${tab}-${i}`}
                                type="button"
                                className={`avatarEditorOption${selected ? " selected" : ""}${p.usable ? "" : " locked"}`}
                                onClick={(e) => p.usable
                                    ? apply({ ...value, [tab]: i }, 1 + i * 0.04)
                                    : setTip(tip?.index === i ? null : { index: i, rect: e.currentTarget.getBoundingClientRect() })}
                                onMouseEnter={(e) => !p.usable && setTip({ index: i, rect: e.currentTarget.getBoundingClientRect() })}
                                onFocus={(e) => !p.usable && setTip({ index: i, rect: e.currentTarget.getBoundingClientRect() })}
                                onMouseLeave={() => setTip(null)}
                                onBlur={() => setTip(null)}
                                title={p.usable ? optionLabel(tab, i) : undefined}
                                aria-label={optionLabel(tab, i)}
                                aria-pressed={selected}
                                // aria-disabled plutôt que disabled : l'infobulle d'un bouton désactivé ne s'affiche pas.
                                aria-disabled={!p.usable}
                                data-sfx="off"
                            >
                                {tab === "color" ? (
                                    <span className="avatarEditorSwatch" style={{ background: AVATAR_COLORS[i].body }} />
                                ) : (
                                    <Avatar config={{ ...value, [tab]: i }} size={compact ? 44 : 52} />
                                )}
                                {!p.usable && <Lock className="avatarEditorLock" fontSize="inherit" />}
                            </button>
                        );
                    })}
                </div>
            </div>
            {tip && <MissionTip trait={tab} index={tip.index} rect={tip.rect} piece={piece(tab, tip.index, access)} counters={summary?.counters} />}
        </div>
    );
}

/** Bulle au-dessus d'une pièce verrouillée : nom, mission et progression (ou invitation à créer un compte). */
function MissionTip({ trait, index, rect, piece: p, counters }: {
    trait: Trait; index: number; rect: DOMRect; piece: Piece; counters?: Partial<Record<string, number>>;
}) {
    const m = p.mission;
    const done = m && counters ? Math.min(counters[m.counter] ?? 0, m.threshold) : null;
    // Ancrée au bouton en position fixe : la grille d'options défile et rognerait une bulle en absolu.
    const below = rect.top < 150;
    const left = Math.min(Math.max(rect.left + rect.width / 2, 130), window.innerWidth - 130);
    return (
        <BodyPortal>
            <div
                className={`avatarTip${below ? " below" : ""}`}
                role="tooltip"
                style={{ left, top: below ? rect.bottom + 10 : rect.top - 10 }}
            >
                <span className="avatarTipKicker"><Lock fontSize="inherit" /> À débloquer</span>
                <strong className="avatarTipName">{optionLabel(trait, index)}</strong>
                {m ? (
                    <>
                        <span className="avatarTipMission">Mission : {m.label}</span>
                        {done !== null ? (
                            <span className="avatarTipProgress">
                                <span className="avatarTipBar"><i style={{ width: `${(done / m.threshold) * 100}%` }} /></span>
                                {done} / {m.threshold}
                            </span>
                        ) : (
                            <span className="avatarTipGuest">Créez un compte pour suivre vos missions.</span>
                        )}
                    </>
                ) : (
                    <span className="avatarTipMission">{p.hint}</span>
                )}
            </div>
        </BodyPortal>
    );
}
