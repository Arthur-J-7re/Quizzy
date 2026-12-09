import { useContext, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import LockRounded from "@mui/icons-material/LockRounded";
import EmojiEventsRounded from "@mui/icons-material/EmojiEventsRounded";
import { ACHIEVEMENTS, RESERVED_PIECES, defaultAvatar, type AvatarConfig, type PieceRef, type ReservedKey } from "shared-types";
import { AuthContext } from "../../context/authentContext";
import { Avatar, AVATAR_LABELS } from "../../component/Avatar/Avatar";
import { useMyAvatar } from "../../component/Avatar/avatarStore";
import { useAchievements } from "../../component/Achievements/achievementStore";
import { ROUTES } from "../../routes";
import "./Achievements.css";

const dateFr = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

/** Succès du compte (route /profil/succes, préfixe ach) : un par carte, avec la pièce gagnée sur l'avatar du joueur. */
export function Achievements() {
    const auth = useContext(AuthContext);
    const navigate = useNavigate();
    const myAvatar = useMyAvatar();
    const { summary, reload } = useAchievements();
    const name = auth?.user?.Username ?? "";
    const base: AvatarConfig = myAvatar ?? defaultAvatar(name);

    useEffect(() => { if (auth?.user) reload(); }, [auth?.user]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!auth?.user) {
        return (
            <div className="achPage">
                <div className="achEmpty">
                    <EmojiEventsRounded />
                    <h1>Crée un compte pour débloquer des pièces</h1>
                    <p>Joue, gagne, crée : chaque succès offre un accessoire ou un motif pour ton avatar. Les invités n'ont que les pièces de base.</p>
                    <button type="button" className="achBtn" onClick={() => navigate(ROUTES.login)}>Se connecter ou s'inscrire</button>
                </div>
            </div>
        );
    }

    const unlockedAt = new Map(summary?.unlocked.map((u) => [u.id, u.at]));
    const owned = (summary?.grants ?? []) as ReservedKey[];
    const label = (r: PieceRef) => AVATAR_LABELS[r.trait][r.index];
    const preview = (r: PieceRef): AvatarConfig => ({ ...base, [r.trait]: r.index });
    // Mission cachée : invisible (et hors du total) tant qu'elle n'est pas débloquée.
    const shownAchievements = ACHIEVEMENTS.filter((a) => !a.hidden || unlockedAt.has(a.id));

    return (
        <div className="achPage">
            <header className="achHero">
                <Avatar config={base} name={name} size={68} />
                <div className="achHeroText">
                    <span className="achKicker">Ta collection</span>
                    <h1>Mes succès</h1>
                    <p>{summary ? `${unlockedAt.size} succès débloqué${unlockedAt.size > 1 ? "s" : ""} sur ${shownAchievements.length}` : "Chargement…"}</p>
                </div>
            </header>

            <ul className="achGrid">
                {shownAchievements.map((a) => {
                    const at = unlockedAt.get(a.id);
                    const value = summary?.counters[a.counter] ?? 0;
                    const shown = at ? a.threshold : Math.min(value, a.threshold);
                    return (
                        <li key={a.id} className={`achCard${at ? " done" : ""}`}>
                            <div className="achPreview"><Avatar config={preview(a.reward)} name={name} size={64} /></div>
                            <div className="achBody">
                                {a.hidden && <span className="achKicker">Mission cachée</span>}
                                <strong>{a.label}</strong>
                                <span className="achReward">{label(a.reward)}</span>
                                <div className="achBar" role="progressbar" aria-valuemin={0} aria-valuemax={a.threshold} aria-valuenow={shown} aria-label={a.label}>
                                    <span style={{ width: `${(shown / a.threshold) * 100}%` }} />
                                </div>
                                <span className="achMeta">
                                    {at ? `Débloqué le ${dateFr(at)}` : <><LockRounded fontSize="inherit" /> {shown} / {a.threshold}</>}
                                </span>
                            </div>
                        </li>
                    );
                })}
            </ul>

            {owned.length > 0 && (
                <section className="achSpecial">
                    <h2>Pièces spéciales</h2>
                    <ul className="achGrid">
                        {owned.map((k) => (
                            <li key={k} className="achCard done">
                                <div className="achPreview"><Avatar config={preview(RESERVED_PIECES[k])} name={name} size={64} /></div>
                                <div className="achBody">
                                    <strong>{RESERVED_PIECES[k].label}</strong>
                                    <span className="achMeta">Offert par l'équipe</span>
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
}

export default Achievements;
