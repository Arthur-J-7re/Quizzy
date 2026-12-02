import { memo, type ReactNode } from "react";
import { defaultAvatar, type AvatarConfig } from "shared-types";
import "./Avatar.css";

/**
 * Avatar de joueur : une petite créature dessinée en SVG (viewBox 100×100),
 * composée de traits indexés (cf. shared-types/avatar.ts). Aucun fichier
 * image : tout est vectoriel, net à toutes les tailles.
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
    shape: ["Rond", "Carré", "Patate", "Œuf"],
    eyes: ["Points", "Joyeux", "Grands yeux", "Clin d'œil", "Endormi", "Étoiles"],
    mouth: ["Sourire", "Rire", "Surpris", "Langue", "Neutre", "Malicieux"],
    accessory: ["Aucun", "Chapeau de fête", "Couronne", "Lunettes", "Casque audio", "Casquette", "Nœud", "Auréole"],
};

const INK = "#1f2937";

function Body({ shape, fill }: { shape: number; fill: string }) {
    switch (shape) {
        case 1:
            return <rect x="17" y="23" width="66" height="67" rx="20" fill={fill} />;
        case 2:
            return <path d="M52 20 C74 19 88 37 85 58 C82 80 68 91 48 90 C27 89 13 76 15 55 C17 35 31 21 52 20 Z" fill={fill} />;
        case 3:
            return <ellipse cx="50" cy="57" rx="31" ry="35" fill={fill} />;
        default:
            return <circle cx="50" cy="57" r="34" fill={fill} />;
    }
}

function star(cx: number, cy: number, r: number) {
    const pts: string[] = [];
    for (let i = 0; i < 10; i++) {
        const rad = (Math.PI / 5) * i - Math.PI / 2;
        const len = i % 2 === 0 ? r : r * 0.45;
        pts.push(`${(cx + Math.cos(rad) * len).toFixed(1)},${(cy + Math.sin(rad) * len).toFixed(1)}`);
    }
    return <polygon points={pts.join(" ")} fill="#facc15" stroke="#ca8a04" strokeWidth="1" strokeLinejoin="round" />;
}

function Eyes({ eyes }: { eyes: number }) {
    const line = { stroke: INK, strokeWidth: 3.5, strokeLinecap: "round" as const, fill: "none" };
    switch (eyes) {
        case 1:
            return (
                <g {...line}>
                    <path d="M34 54 Q39 47 44 54" />
                    <path d="M56 54 Q61 47 66 54" />
                </g>
            );
        case 2:
            return (
                <g>
                    <circle cx="39" cy="52" r="8.5" fill="#fff" />
                    <circle cx="61" cy="52" r="8.5" fill="#fff" />
                    <circle cx="40.5" cy="53.5" r="4.2" fill={INK} />
                    <circle cx="62.5" cy="53.5" r="4.2" fill={INK} />
                    <circle cx="42" cy="52" r="1.4" fill="#fff" />
                    <circle cx="64" cy="52" r="1.4" fill="#fff" />
                </g>
            );
        case 3:
            return (
                <g>
                    <circle cx="39" cy="52" r="4.5" fill={INK} />
                    <path d="M56 53 Q61 48 66 53" {...line} />
                </g>
            );
        case 4:
            return (
                <g {...line}>
                    <path d="M34 51 Q39 56 44 51" />
                    <path d="M56 51 Q61 56 66 51" />
                </g>
            );
        case 5:
            return (
                <g>
                    {star(39, 52, 7)}
                    {star(61, 52, 7)}
                </g>
            );
        default:
            return (
                <g fill={INK}>
                    <circle cx="39" cy="52" r="4.5" />
                    <circle cx="61" cy="52" r="4.5" />
                    <circle cx="40.5" cy="50.5" r="1.3" fill="#fff" />
                    <circle cx="62.5" cy="50.5" r="1.3" fill="#fff" />
                </g>
            );
    }
}

function Mouth({ mouth }: { mouth: number }) {
    const line = { stroke: INK, strokeWidth: 3.5, strokeLinecap: "round" as const, fill: "none" };
    switch (mouth) {
        case 1:
            return (
                <g>
                    <path d="M38 64 Q50 82 62 64 Z" fill={INK} strokeLinejoin="round" stroke={INK} strokeWidth="2" />
                    <path d="M43 72 Q50 78 57 72 Q50 69 43 72 Z" fill="#f472b6" />
                </g>
            );
        case 2:
            return <ellipse cx="50" cy="69" rx="5" ry="6" fill={INK} />;
        case 3:
            return (
                <g>
                    <path d="M47 69 Q50 79 53 69 Z" fill="#f472b6" stroke="#db2777" strokeWidth="1" />
                    <path d="M41 66 Q50 73 59 66" {...line} />
                </g>
            );
        case 4:
            return <path d="M43 68 L57 68" {...line} />;
        case 5:
            return <path d="M42 68 Q52 72 59 63" {...line} />;
        default:
            return <path d="M41 66 Q50 75 59 66" {...line} />;
    }
}

/** Accessoires portés sur la tête : dessinés après le visage (devant). */
function Accessory({ accessory, color }: { accessory: number; color: (typeof AVATAR_COLORS)[number] }) {
    switch (accessory) {
        case 1:
            return (
                <g>
                    <path d="M50 2 L36 29 L64 29 Z" fill="#f472b6" stroke="#db2777" strokeWidth="1.5" strokeLinejoin="round" />
                    <path d="M44 17 L56 17 M41 23 L59 23" stroke="#fde047" strokeWidth="3" strokeLinecap="round" />
                    <circle cx="50" cy="3" r="4" fill="#fde047" />
                </g>
            );
        case 2:
            return (
                <g>
                    <path d="M31 28 L31 12 L41 20 L50 7 L59 20 L69 12 L69 28 Z" fill="#facc15" stroke="#ca8a04" strokeWidth="2" strokeLinejoin="round" />
                    <circle cx="50" cy="22" r="2.6" fill="#ef4444" />
                    <circle cx="39" cy="24" r="2" fill="#3b82f6" />
                    <circle cx="61" cy="24" r="2" fill="#3b82f6" />
                </g>
            );
        case 3:
            return (
                <g stroke={INK} strokeWidth="3" fill="rgba(255,255,255,0.28)">
                    <circle cx="39" cy="52" r="10" />
                    <circle cx="61" cy="52" r="10" />
                    <path d="M49 51 Q50 48 51 51" fill="none" />
                    <path d="M29 50 L18 46 M71 50 L82 46" fill="none" strokeLinecap="round" />
                </g>
            );
        case 4:
            return (
                <g>
                    <path d="M16 58 Q16 16 50 16 Q84 16 84 58" stroke={INK} strokeWidth="6" fill="none" strokeLinecap="round" />
                    <rect x="8" y="48" width="14" height="22" rx="6" fill={INK} />
                    <rect x="78" y="48" width="14" height="22" rx="6" fill={INK} />
                    <rect x="11" y="52" width="6" height="14" rx="3" fill={color.body} />
                    <rect x="83" y="52" width="6" height="14" rx="3" fill={color.body} />
                </g>
            );
        case 5:
            return (
                <g>
                    <path d="M22 33 Q24 9 50 9 Q76 9 78 33 Z" fill={color.dark} />
                    <path d="M50 30 L92 30 Q94 37 84 38 L50 38 Z" fill={color.dark} />
                    <circle cx="50" cy="10" r="3" fill="#fff" opacity="0.8" />
                </g>
            );
        case 6:
            return (
                <g transform="translate(68 24) rotate(15)">
                    <path d="M0 0 L-14 -9 L-14 9 Z" fill="#f472b6" stroke="#db2777" strokeWidth="1.5" strokeLinejoin="round" />
                    <path d="M0 0 L14 -9 L14 9 Z" fill="#f472b6" stroke="#db2777" strokeWidth="1.5" strokeLinejoin="round" />
                    <circle cx="0" cy="0" r="4" fill="#db2777" />
                </g>
            );
        case 7:
            return <ellipse cx="50" cy="12" rx="19" ry="5" fill="none" stroke="#facc15" strokeWidth="4" />;
        default:
            return null;
    }
}

function AvatarSvg({ config, title }: { config: AvatarConfig; title?: string }) {
    const color = AVATAR_COLORS[config.color] ?? AVATAR_COLORS[0];
    return (
        <svg viewBox="0 0 100 100" role="img" aria-label={title} className="avatarSvg">
            {title && <title>{title}</title>}
            <Body shape={config.shape} fill={color.body} />
            {/* reflet et joues : volume « jouet » */}
            <ellipse cx="34" cy="36" rx="9" ry="5" fill="#fff" opacity="0.28" transform="rotate(-25 34 36)" />
            <circle cx="30" cy="64" r="5.5" fill="#fb7185" opacity="0.35" />
            <circle cx="70" cy="64" r="5.5" fill="#fb7185" opacity="0.35" />
            <Eyes eyes={config.eyes} />
            <Mouth mouth={config.mouth} />
            <Accessory accessory={config.accessory} color={color} />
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
