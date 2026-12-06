import { useContext, useEffect, useState } from "react";
import { Button } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { defaultAvatar, type AvatarConfig } from "shared-types";
import { AuthContext } from "../../context/authentContext";
import { AvatarEditor } from "../../component/Avatar/AvatarEditor";
import { useMyAvatar } from "../../component/Avatar/avatarStore";
import { saveAccountAvatar } from "../../component/Avatar/avatarAccount";
import { errorMessage, toast } from "../../fx/toast";
import { useHotkey } from "../../fx/hooks";
import { HostPreferencePicker } from "../../component/Host/HostPreferencePicker";
import "./profil.css";
import makeRequest from "../../tools/requestScheme";

import { ROUTES } from "../../routes";
const sameAvatar = (a: AvatarConfig, b: AvatarConfig) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Paramètres du compte : avatar, animateur préféré et nom d'utilisateur.
 * L'avatar est enregistré sur le serveur (il suit le compte d'un appareil à
 * l'autre) et sert de base dans chaque salon rejoint.
 */
export function AccountUpdate() {
    const auth = useContext(AuthContext);
    const navigate = useNavigate();
    const username = auth?.user?.Username ?? "";

    // Avatar : brouillon local, enregistré sur demande.
    const myAvatar = useMyAvatar();
    const saved = myAvatar ?? defaultAvatar(username);
    const [draft, setDraft] = useState<AvatarConfig>(saved);
    const [savingAvatar, setSavingAvatar] = useState(false);
    // L'avatar du compte arrive du serveur après le premier rendu.
    const savedKey = JSON.stringify(saved);
    useEffect(() => {
        setDraft(JSON.parse(savedKey) as AvatarConfig);
    }, [savedKey]);
    const avatarChanged = !sameAvatar(draft, saved);

    const saveAvatar = async () => {
        if (!avatarChanged || savingAvatar) return;
        setSavingAvatar(true);
        try {
            await saveAccountAvatar(draft);
            toast.success("Avatar enregistré !", { celebrate: true });
        } catch (err) {
            toast.error(errorMessage(err, "L'enregistrement de l'avatar a échoué."));
        } finally {
            setSavingAvatar(false);
        }
    };
    useHotkey("mod+s", (e) => {
        e.preventDefault();
        void saveAvatar();
    }, { enabled: avatarChanged, allowInInputs: true });

    // Nom d'utilisateur.
    const [newName, setNewName] = useState(username);
    const [error, setError] = useState("");
    useEffect(() => {
        setNewName(username);
    }, [username]);
    const nameChanged = newName.trim() !== "" && newName.trim() !== username;

    const saveName = async () => {
        if (!nameChanged) return;
        setError("");
        try {
            // L'id n'est pas envoyé : le serveur le déduit du token.
            const response = await makeRequest("/user/updateUsername", "PUT", { username: newName.trim() });
            auth?.updateUser(response.username);
            toast.success("Nom d'utilisateur modifié.");
        } catch (err) {
            setError(errorMessage(err, "La modification a échoué."));
        }
    };

    if (!auth?.user) {
        return (
            <div className="floatingForm">
                <div className="accountCard accountCardCenter">
                    <h1 className="accountTitle">Connecte-toi pour modifier ton compte</h1>
                    <Button className="update" onClick={() => navigate(ROUTES.login)}>Page de connexion</Button>
                </div>
            </div>
        );
    }

    return (
        <div className="floatingForm">
            <div className="accountSettings">
                <h1 className="accountTitle">Paramètres du compte</h1>

                <section className="accountCard" aria-labelledby="account-avatar">
                    <header className="accountCardHeader">
                        <h2 id="account-avatar">Ton avatar</h2>
                        <p>Enregistré sur ton compte : tu le retrouves dans chaque salon, sur tous tes appareils.</p>
                    </header>
                    <AvatarEditor value={draft} onChange={setDraft} name={username} />
                    <div className="accountActions">
                        <Button className="accountCancel" disabled={!avatarChanged || savingAvatar} onClick={() => setDraft(saved)}>
                            Annuler
                        </Button>
                        <Button className={`update${avatarChanged ? " fxPulse" : ""}`} disabled={!avatarChanged || savingAvatar} onClick={() => void saveAvatar()}>
                            {savingAvatar ? "Enregistrement…" : "Enregistrer l'avatar"}
                        </Button>
                    </div>
                </section>

                <section className="accountCard" aria-labelledby="account-host">
                    <header className="accountCardHeader">
                        <h2 id="account-host">Animateur des règles</h2>
                        <p>Celui qui explique les règles avant les parties que tu lances, à tout le salon. Réglage gardé sur cet appareil.</p>
                    </header>
                    <HostPreferencePicker />
                </section>

                <section className="accountCard" aria-labelledby="account-name">
                    <header className="accountCardHeader">
                        <h2 id="account-name">Nom d'utilisateur</h2>
                    </header>
                    <form
                        className="accountNameRow"
                        onSubmit={(e) => {
                            e.preventDefault();
                            void saveName();
                        }}
                    >
                        <input
                            type="text"
                            id="username"
                            aria-label="Nom d'utilisateur"
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                            required
                        />
                        <Button type="submit" disabled={!nameChanged} className="update">Modifier</Button>
                    </form>
                    {error && <div className="login-error">{error}</div>}
                </section>
            </div>
        </div>
    );
}
