/**
 * Illustrations vectorielles des modes de jeu (viewBox 64×64), dessinées
 * pour Quizzy : pas d'image à charger, nettes à toutes les tailles.
 */

const INK = "#1f2937";

function Points() {
    return (
        <svg viewBox="0 0 64 64" aria-hidden>
            <circle cx="30" cy="34" r="24" fill="#dcfce7" />
            <circle cx="30" cy="34" r="17" fill="#22c55e" />
            <circle cx="30" cy="34" r="10" fill="#fff" />
            <circle cx="30" cy="34" r="4.5" fill="#ef4444" />
            <path d="M30 34 L52 12" stroke={INK} strokeWidth="3" strokeLinecap="round" />
            <path d="M52 12 L46 11 M52 12 L53 18" stroke={INK} strokeWidth="3" strokeLinecap="round" />
            <path d="M54 30 l2 4 4 .6 -3 3 .7 4 -3.7 -2 -3.7 2 .7 -4 -3 -3 4 -.6z" fill="#facc15" stroke="#ca8a04" strokeWidth="1" strokeLinejoin="round" />
        </svg>
    );
}

function BattleRoyale() {
    return (
        <svg viewBox="0 0 64 64" aria-hidden>
            <path d="M32 6 L54 14 V30 C54 44 44 54 32 58 C20 54 10 44 10 30 V14 Z" fill="#e0e7ff" stroke="#6366f1" strokeWidth="3" strokeLinejoin="round" />
            <path d="M32 24 C29 19 21 20 21 27 C21 33 32 40 32 40 C32 40 43 33 43 27 C43 20 35 19 32 24 Z" fill="#ef4444" />
            <path d="M44 46 L50 40 M48 50 L56 42" stroke="#6366f1" strokeWidth="3" strokeLinecap="round" />
            <circle cx="27" cy="26" r="2" fill="#fff" opacity="0.7" />
        </svg>
    );
}

function Grid() {
    const colors = ["#22c55e", "#e2e8f0", "#6366f1", "#e2e8f0", "#f97316", "#e2e8f0", "#ec4899", "#e2e8f0", "#22c55e"];
    return (
        <svg viewBox="0 0 64 64" aria-hidden>
            <rect x="6" y="6" width="52" height="52" rx="10" fill="#f1f5f9" />
            {colors.map((c, i) => (
                <rect key={i} x={11 + (i % 3) * 15} y={11 + Math.floor(i / 3) * 15} width="12" height="12" rx="3" fill={c} />
            ))}
            <path d="M44 40 l9 4 -4 1.5 -1.5 4z" fill={INK} stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
    );
}

function PickBan() {
    return (
        <svg viewBox="0 0 64 64" aria-hidden>
            <rect x="8" y="14" width="24" height="34" rx="5" fill="#fee2e2" stroke="#ef4444" strokeWidth="2.5" transform="rotate(-10 20 31)" />
            <path d="M15 24 L25 36 M25 24 L15 36" stroke="#ef4444" strokeWidth="3.5" strokeLinecap="round" transform="rotate(-10 20 31)" />
            <rect x="32" y="12" width="24" height="34" rx="5" fill="#dcfce7" stroke="#22c55e" strokeWidth="2.5" transform="rotate(8 44 29)" />
            <path d="M38 29 L43 34 L51 24" stroke="#16a34a" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" transform="rotate(8 44 29)" />
            <rect x="20" y="40" width="24" height="16" rx="4" fill="#facc15" />
            <text x="32" y="52" textAnchor="middle" fontSize="10" fontWeight="900" fill={INK}>VS</text>
        </svg>
    );
}

function Joker() {
    return (
        <svg viewBox="0 0 64 64" aria-hidden>
            <rect x="14" y="8" width="36" height="50" rx="6" fill="#fff" stroke="#a855f7" strokeWidth="3" />
            <path d="M20 28 Q24 16 32 22 Q40 16 44 28 Z" fill="#a855f7" />
            <circle cx="20" cy="28" r="3" fill="#facc15" />
            <circle cx="44" cy="28" r="3" fill="#facc15" />
            <circle cx="32" cy="20" r="3" fill="#facc15" />
            <circle cx="32" cy="38" r="7" fill="#fce7f3" />
            <path d="M28 39 Q32 44 36 39" stroke={INK} strokeWidth="2" fill="none" strokeLinecap="round" />
            <circle cx="29.5" cy="36" r="1.2" fill={INK} />
            <circle cx="34.5" cy="36" r="1.2" fill={INK} />
            <text x="19" y="54" fontSize="8" fontWeight="900" fill="#a855f7">J</text>
        </svg>
    );
}

function Auto() {
    return (
        <svg viewBox="0 0 64 64" aria-hidden>
            <path d="M12 52 L40 24" stroke={INK} strokeWidth="5" strokeLinecap="round" />
            <path d="M34 30 L40 24" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
            <path d="M44 8 l2.5 6 6 2.5 -6 2.5 -2.5 6 -2.5 -6 -6 -2.5 6 -2.5z" fill="#facc15" />
            <path d="M54 30 l1.5 3.5 3.5 1.5 -3.5 1.5 -1.5 3.5 -1.5 -3.5 -3.5 -1.5 3.5 -1.5z" fill="#22c55e" />
            <path d="M24 12 l1.5 3.5 3.5 1.5 -3.5 1.5 -1.5 3.5 -1.5 -3.5 -3.5 -1.5 3.5 -1.5z" fill="#ec4899" />
            <circle cx="50" cy="50" r="3" fill="#0ea5e9" />
        </svg>
    );
}

function Emission() {
    return (
        <svg viewBox="0 0 64 64" aria-hidden>
            <rect x="8" y="16" width="48" height="34" rx="6" fill={INK} />
            <rect x="12" y="20" width="40" height="26" rx="3" fill="#0ea5e9" />
            <path d="M28 27 L38 33 L28 39 Z" fill="#fff" />
            <path d="M24 6 L32 15 L40 6" stroke={INK} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="20" y="52" width="24" height="5" rx="2.5" fill={INK} />
            <circle cx="50" cy="12" r="5" fill="#ef4444" />
        </svg>
    );
}

function List() {
    return (
        <svg viewBox="0 0 64 64" aria-hidden>
            <rect x="12" y="8" width="40" height="50" rx="7" fill="#fff" stroke="#22c55e" strokeWidth="3" />
            <rect x="22" y="4" width="20" height="9" rx="4" fill="#22c55e" />
            {[20, 31, 42].map((y, i) => (
                <g key={y}>
                    <rect x="19" y={y} width="8" height="8" rx="2" fill={i < 2 ? "#22c55e" : "#e2e8f0"} />
                    {i < 2 && <path d={`M20.5 ${y + 4} l2 2 3.5 -4`} stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
                    <rect x="31" y={y + 2} width="15" height="4" rx="2" fill="#cbd5e1" />
                </g>
            ))}
        </svg>
    );
}

function Timer() {
    return (
        <svg viewBox="0 0 64 64" aria-hidden>
            <rect x="26" y="4" width="12" height="7" rx="2.5" fill={INK} />
            <path d="M48 16 L52 12" stroke={INK} strokeWidth="4" strokeLinecap="round" />
            <circle cx="32" cy="37" r="23" fill="#fff7ed" stroke="#f97316" strokeWidth="4" />
            <path d="M32 37 L32 37 A15 15 0 0 1 47 37 Z" fill="#fed7aa" />
            <path d="M32 37 L32 22" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
            <path d="M32 37 L42 43" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" />
            <circle cx="32" cy="37" r="3" fill={INK} />
        </svg>
    );
}

function Duel() {
    return (
        <svg viewBox="0 0 64 64" aria-hidden>
            <path d="M10 54 L40 14 L46 10 L44 17 Z" fill="#cbd5e1" stroke="#64748b" strokeWidth="2" strokeLinejoin="round" />
            <path d="M54 54 L24 14 L18 10 L20 17 Z" fill="#cbd5e1" stroke="#64748b" strokeWidth="2" strokeLinejoin="round" />
            <path d="M14 42 L24 50 M50 42 L40 50" stroke="#6366f1" strokeWidth="5" strokeLinecap="round" />
            <circle cx="32" cy="34" r="9" fill="#facc15" stroke="#ca8a04" strokeWidth="2" />
            <text x="32" y="38" textAnchor="middle" fontSize="9" fontWeight="900" fill={INK}>VS</text>
        </svg>
    );
}

function NinePoints() {
    return (
        <svg viewBox="0 0 64 64" aria-hidden>
            <ellipse cx="32" cy="50" rx="24" ry="8" fill={INK} />
            <rect x="8" y="40" width="48" height="10" fill={INK} />
            <ellipse cx="32" cy="40" rx="24" ry="8" fill="#334155" />
            <path d="M14 36 Q14 18 32 18 Q50 18 50 36 Q50 42 32 42 Q14 42 14 36 Z" fill="#ef4444" />
            <ellipse cx="26" cy="26" rx="6" ry="3" fill="#fff" opacity="0.35" />
            <circle cx="32" cy="10" r="7" fill="#facc15" stroke="#ca8a04" strokeWidth="1.5" />
            <text x="32" y="13.5" textAnchor="middle" fontSize="9" fontWeight="900" fill={INK}>9</text>
        </svg>
    );
}

export const MODE_ART: Record<string, () => JSX.Element> = {
    List,
    Timer,
    Duel,
    NinePoints,
    Points,
    BR: BattleRoyale,
    Grid,
    PickBan,
    Joker,
    Auto,
    Personalise: Emission,
};
