import { memo, useId, type CSSProperties, type ReactNode } from "react";
import { AVATAR_OPTION_COUNTS, defaultAvatar, type AvatarConfig } from "shared-types";
import { numberedSvgs, svgHtml } from "../svgAsset";
import visageSvg from "./svg/visage.svg?raw";
import "./Avatar.css";

/**
 * Avatar de joueur : une petite créature dessinée en SVG (viewBox 100×100),
 * composée de traits indexés (cf. shared-types/avatar.ts). Chaque variante
 * de trait est un fichier .svg de ./svg, assemblé en calques ici.
 */

export const AVATAR_COLORS = [
    { body: "#22c55e", dark: "#15803d", bg: "#dcfce7", name: "Menthe" },
    { body: "#6366f1", dark: "#4338ca", bg: "#e0e7ff", name: "Indigo" },
    { body: "#ec4899", dark: "#be185d", bg: "#fce7f3", name: "Bonbon" },
    { body: "#f97316", dark: "#c2410c", bg: "#ffedd5", name: "Mandarine" },
    { body: "#facc15", dark: "#ca8a04", bg: "#fef9c3", name: "Citron" },
    { body: "#0ea5e9", dark: "#0369a1", bg: "#e0f2fe", name: "Lagon" },
    { body: "#ef4444", dark: "#b91c1c", bg: "#fee2e2", name: "Cerise" },
    { body: "#a855f7", dark: "#7e22ce", bg: "#f3e8ff", name: "Lavande" },
    { body: "#14b8a6", dark: "#0f766e", bg: "#ccfbf1", name: "Turquoise" },
    { body: "#64748b", dark: "#334155", bg: "#e2e8f0", name: "Ardoise" },
];

export const AVATAR_LABELS = {
    shape: ["Rond", "Carré", "Patate", "Œuf", "Fantôme", "Point d'interrogation", "Triangle"],
    eyes: [
        "Points", "Joyeux", "Grands yeux", "Clin d'œil", "Endormi", "Étoiles", "Cœurs", "Spirales", "Colère", "Cyclope",
        "Pétillants", "Louchon", "Larmes", "K.O.", "Blasé", "Robot", "Reptile", "Trois yeux", "Cils", "Méfiant",
    ],
    mouth: [
        "Sourire", "Rire", "Surpris", "Langue", "Neutre", "Malicieux", "Triste",
        "Bisou", "Crocs", "Dents de lapin", "Grimace", "Nauséeux", "Bec", "Grand sourire",
    ],
    accessory: [
        "Aucun", "Chapeau de fête", "Couronne", "Lunettes", "Casque audio", "Casquette", "Nœud", "Auréole",
        "Haut-de-forme", "Moustache", "Fleur", "Cornes", "Antennes", "Bonnet", "Chapeau de sorcier", "Cache-œil",
        "Lunettes de soleil", "Monocle", "Masque de héros", "Bandeau", "Casquette à hélice", "Toque de chef", "Casque de viking", "Écharpe",
        "Micro", "Badge fondateur", "Pinceau", "Bonnet de Père Noël", "Chapeau de cow-boy", "Bonnet de bouffon", "Étoile de shérif",
        "Chaussures de course",
    ],
    pattern: ["Aucun", "Taches", "Marinière", "Pois", "Ventre", "Tigre", "Étoiles", "Trempé", "Doré"],
};

// Un dossier par trait, un fichier par variante (cf. svg/LISEZMOI.md).
const glob = {
    shape: import.meta.glob<string>("./svg/corps/*.svg", { query: "?raw", import: "default", eager: true }),
    eyes: import.meta.glob<string>("./svg/yeux/*.svg", { query: "?raw", import: "default", eager: true }),
    mouth: import.meta.glob<string>("./svg/bouche/*.svg", { query: "?raw", import: "default", eager: true }),
    accessory: import.meta.glob<string>("./svg/accessoire/*.svg", { query: "?raw", import: "default", eager: true }),
    pattern: import.meta.glob<string>("./svg/motif/*.svg", { query: "?raw", import: "default", eager: true }),
};
const LAYERS = {
    shape: numberedSvgs(glob.shape),
    eyes: numberedSvgs(glob.eyes),
    mouth: numberedSvgs(glob.mouth),
    accessory: numberedSvgs(glob.accessory),
    pattern: numberedSvgs(glob.pattern),
};
const FACE = svgHtml(visageSvg);

if (import.meta.env.DEV) {
    for (const trait of Object.keys(LAYERS) as (keyof typeof LAYERS)[]) {
        if (LAYERS[trait].length !== AVATAR_OPTION_COUNTS[trait] || AVATAR_LABELS[trait].length !== AVATAR_OPTION_COUNTS[trait]) {
            console.warn(
                `[Avatar] « ${trait} » : ${LAYERS[trait].length} fichiers .svg, ${AVATAR_LABELS[trait].length} libellés, ` +
                    `${AVATAR_OPTION_COUNTS[trait]} attendus (AVATAR_OPTION_COUNTS dans shared-types/avatar.ts).`,
            );
        }
    }
}

/**
 * Calques dans l'ordre : corps, motif, reflet et joues, yeux, bouche,
 * accessoire (devant). Les couleurs du joueur passent par `--av-body` et
 * `--av-dark`, utilisées dans les fichiers (`fill="var(--av-body, #22c55e)"`).
 *
 * Le motif déborde volontairement : il est découpé par un `<mask>` qui
 * reprend le fichier du corps (peint en blanc par `.avatarMask`). L'id du
 * masque vient de `useId`, unique par avatar affiché : un id écrit dans les
 * fichiers serait en double dès deux avatars sur la page.
 */
export function AvatarSvg({ config, title }: { config: AvatarConfig; title?: string }) {
    const maskId = `avm${useId().replace(/:/g, "")}`;
    const color = AVATAR_COLORS[config.color] ?? AVATAR_COLORS[0];
    const layer = (trait: keyof typeof LAYERS) => LAYERS[trait][config[trait]] ?? LAYERS[trait][0];
    const pattern = layer("pattern");
    return (
        <svg
            viewBox="0 0 100 100"
            role="img"
            aria-label={title}
            className="avatarSvg"
            style={{ "--av-body": color.body, "--av-dark": color.dark } as CSSProperties}
        >
            {title && <title>{title}</title>}
            <g dangerouslySetInnerHTML={layer("shape")} />
            <mask id={maskId} className="avatarMask" dangerouslySetInnerHTML={layer("shape")} />
            {pattern.__html && <g mask={`url(#${maskId})`} dangerouslySetInnerHTML={pattern} />}
            {/* Reflet et joues découpés aussi : le reflet sortait du triangle, trop étroit en haut. */}
            <g mask={`url(#${maskId})`} dangerouslySetInnerHTML={FACE} />
            <g dangerouslySetInnerHTML={layer("eyes")} />
            <g dangerouslySetInnerHTML={layer("mouth")} />
            <g dangerouslySetInnerHTML={layer("accessory")} />
        </svg>
    );
}

/**
 * `config` absent : avatar par défaut dérivé du pseudo (stable d'une session
 * à l'autre). `ring` : contour coloré (joueur courant, hôte…). `badge` :
 * pastille en bas à droite (couronne d'hôte, statut…).
 */
export const Avatar = memo(function Avatar({
    config,
    name = "",
    size = 48,
    ring,
    badge,
    className,
    bounce = false,
}: {
    config?: AvatarConfig | null;
    name?: string;
    size?: number;
    ring?: string;
    badge?: ReactNode;
    className?: string;
    bounce?: boolean;
}) {
    const cfg = config ?? defaultAvatar(name);
    const color = AVATAR_COLORS[cfg.color] ?? AVATAR_COLORS[0];
    return (
        <span
            className={`avatar${bounce ? " avatarBounce" : ""}${className ? " " + className : ""}`}
            style={{ width: size, height: size, background: color.bg, boxShadow: ring ? `0 0 0 3px ${ring}` : undefined }}
        >
            <AvatarSvg config={cfg} title={name || undefined} />
            {badge && <span className="avatarBadge">{badge}</span>}
        </span>
    );
});
