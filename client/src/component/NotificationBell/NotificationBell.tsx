import { useContext, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { IconButton, Badge, Popover } from "@mui/material";
import Notifications from "@mui/icons-material/Notifications";
import NotificationsNoneRounded from "@mui/icons-material/NotificationsNoneRounded";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import ReportRounded from "@mui/icons-material/ReportRounded";
import VisibilityOffRounded from "@mui/icons-material/VisibilityOffRounded";
import PersonAddAlt1Rounded from "@mui/icons-material/PersonAddAlt1Rounded";
import GroupRounded from "@mui/icons-material/GroupRounded";
import EmojiEventsRounded from "@mui/icons-material/EmojiEventsRounded";
import MilitaryTechRounded from "@mui/icons-material/MilitaryTechRounded";
import CardGiftcardRounded from "@mui/icons-material/CardGiftcardRounded";
import DoneAllRounded from "@mui/icons-material/DoneAllRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import CheckRounded from "@mui/icons-material/CheckRounded";
import DeleteSweepRounded from "@mui/icons-material/DeleteSweepRounded";
import type { AppNotification, NotificationType } from "shared-types";
import { AuthContext } from "../../context/authentContext";
import makeRequest from "../../tools/requestScheme";
import { confirmDialog } from "../../fx/toast";
import { ago } from "../../tools/relativeTime";
import { respondToRequest, setPanelOpen, useSocial } from "../Friends/socialStore";
import "./NotificationBell.css";

import { ROUTES } from "../../routes";
const KIND: Record<NotificationType, { icon: ReactNode; tone: string }> = {
    question_approved: { icon: <CheckCircleRounded fontSize="small" />, tone: "good" },
    question_rejected: { icon: <ReportRounded fontSize="small" />, tone: "bad" },
    entity_unpublished: { icon: <VisibilityOffRounded fontSize="small" />, tone: "warn" },
    friend_request: { icon: <PersonAddAlt1Rounded fontSize="small" />, tone: "social" },
    friend_accepted: { icon: <GroupRounded fontSize="small" />, tone: "social" },
    challenge_approved: { icon: <EmojiEventsRounded fontSize="small" />, tone: "good" },
    challenge_rejected: { icon: <ReportRounded fontSize="small" />, tone: "bad" },
    achievement_unlocked: { icon: <MilitaryTechRounded fontSize="small" />, tone: "good" },
    cosmetic_granted: { icon: <CardGiftcardRounded fontSize="small" />, tone: "good" },
};

/**
 * Cloche du header : notifications système (modération, cascade de
 * publication) et demandes d'amis. Les 50 dernières (limite serveur), en
 * direct par le socket /social (`notifVersion` du store des amis), rangées en
 * « Nouvelles » et « Déjà lues ». Une demande d'ami traitée, ici ou dans la
 * bulle, est retirée par le serveur.
 */
export default function NotificationBell() {
    const auth = useContext(AuthContext);
    const navigate = useNavigate();
    const { notifVersion } = useSocial();
    const [items, setItems] = useState<AppNotification[] | null>(null);
    const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
    const open = Boolean(anchorEl);

    const load = async () => {
        try {
            const retour = await makeRequest("/notification");
            setItems(retour.items ?? []);
        } catch (e) {
            console.error("Erreur lors du chargement des notifications", e);
        }
    };

    useEffect(() => {
        if (auth?.user) void load();
    }, [auth?.user, notifVersion]);

    if (!auth?.user) return null;

    const list = items ?? [];
    const unread = list.filter((n) => !n.read);
    const read = list.filter((n) => n.read);
    const deletable = list.filter((n) => n.type !== "friend_request");
    const readDeletable = deletable.filter((n) => n.read);
    const close = () => setAnchorEl(null);

    const patch = (id: number, change: Partial<AppNotification> | null) =>
        setItems((prev) => prev && (change
            ? prev.map((n) => (n.notification_id === id ? { ...n, ...change } : n))
            : prev.filter((n) => n.notification_id !== id)));

    const markRead = (n: AppNotification) => {
        if (n.read) return;
        patch(n.notification_id, { read: true });
        void makeRequest(`/notification/${n.notification_id}/read`, "PUT").catch(() => {});
    };

    const markAllRead = () => {
        setItems((prev) => prev && prev.map((n) => ({ ...n, read: true })));
        void makeRequest("/notification/read-all", "PUT").catch(() => {});
    };

    const remove = (n: AppNotification) => {
        patch(n.notification_id, null);
        void makeRequest(`/notification/${n.notification_id}`, "DELETE").catch(() => {});
    };

    // Les demandes d'ami attendent une réponse : le serveur les garde aussi.
    const removeMany = async (onlyRead: boolean) => {
        if (!onlyRead && !(await confirmDialog({
            title: "Tout supprimer ?",
            message: "Toutes tes notifications seront effacées, sauf les demandes d'ami.",
            danger: true,
            confirmLabel: "Tout supprimer",
        }))) return;
        setItems((prev) => prev && prev.filter((n) => n.type === "friend_request" || (onlyRead && !n.read)));
        void makeRequest(`/notification${onlyRead ? "?read=1" : ""}`, "DELETE").catch(() => void load());
    };

    const openNotification = (n: AppNotification) => {
        markRead(n);
        const question = n.payload?.question_id;
        if ((n.type === "question_approved" || n.type === "question_rejected") && question) {
            close();
            navigate(ROUTES.questionEdit(question));
        } else if (n.type === "achievement_unlocked" || n.type === "cosmetic_granted") {
            close();
            navigate(ROUTES.achievements);
        } else if (n.type === "friend_accepted") {
            close();
            setPanelOpen(true);
        }
    };

    const respond = async (n: AppNotification, accept: boolean) => {
        const friendship_id = n.payload?.friendship_id;
        if (!friendship_id) return;
        // Le serveur supprime aussi la notification et prévient la cloche (notifVersion).
        patch(n.notification_id, null);
        await respondToRequest(friendship_id, accept);
    };

    const renderItem = (n: AppNotification) => {
        const kind = KIND[n.type] ?? KIND.question_approved;
        const clickable = n.type !== "friend_request" && n.type !== "entity_unpublished";
        const body = (
            <>
                <span className="nbText">{n.message}</span>
                <span className="nbTime">{ago(n.createdAt)}</span>
            </>
        );
        return (
            <li key={n.notification_id} className={`nbItem${n.read ? "" : " unread"}`}>
                <span className={`nbIcon ${kind.tone}`}>{kind.icon}</span>
                <div className="nbMain">
                    {clickable ? (
                        <button type="button" className="nbBody" onClick={() => openNotification(n)}>{body}</button>
                    ) : (
                        <div className="nbBody" onClick={() => markRead(n)}>{body}</div>
                    )}
                    {n.type === "friend_request" && (
                        <div className="nbActions">
                            <button type="button" className="nbAction primary" onClick={() => void respond(n, true)}>
                                <CheckRounded fontSize="inherit" /> Accepter
                            </button>
                            <button type="button" className="nbAction" onClick={() => void respond(n, false)}>Refuser</button>
                        </div>
                    )}
                </div>
                {!n.read && <i className="nbDot" aria-label="Non lue" />}
                {n.type !== "friend_request" && (
                    <button type="button" className="nbDismiss" onClick={() => remove(n)} aria-label="Supprimer la notification" title="Supprimer">
                        <CloseRounded fontSize="inherit" />
                    </button>
                )}
            </li>
        );
    };

    return (
        <>
            <IconButton
                className={`notificationBellButton bannerIconButton${open ? " open" : ""}`}
                onClick={(e) => { setAnchorEl(e.currentTarget); void load(); }}
                aria-label={`Notifications${unread.length ? ` : ${unread.length} non lue${unread.length > 1 ? "s" : ""}` : ""}`}
                aria-expanded={open}
            >
                <Badge badgeContent={unread.length} max={9} color="error">
                    <Notifications fontSize="small" />
                </Badge>
            </IconButton>
            <Popover
                open={open}
                anchorEl={anchorEl}
                onClose={close}
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                transformOrigin={{ vertical: "top", horizontal: "right" }}
                className="nbPopover"
            >
                <header className="nbHead">
                    <div className="nbHeadText">
                        <h2>Notifications</h2>
                        <span className="nbSub">
                            {unread.length ? `${unread.length} non lue${unread.length > 1 ? "s" : ""}` : "Tout est lu"}
                        </span>
                    </div>
                    {unread.length > 0 && (
                        <button type="button" className="nbHeadBtn" onClick={markAllRead}>
                            <DoneAllRounded fontSize="small" /> Tout lire
                        </button>
                    )}
                    <button type="button" className="nbClose" onClick={close} aria-label="Fermer"><CloseRounded fontSize="small" /></button>
                </header>
                <div className="nbScroll">
                    {items === null && <p className="nbLoading">Chargement…</p>}
                    {items?.length === 0 && (
                        <div className="nbEmpty">
                            <NotificationsNoneRounded />
                            <strong>Rien de neuf</strong>
                            <p>La validation de tes questions et les demandes d'amis arriveront ici.</p>
                        </div>
                    )}
                    {unread.length > 0 && (
                        <section>
                            <h3>Nouvelles</h3>
                            <ul className="nbList">{unread.map(renderItem)}</ul>
                        </section>
                    )}
                    {read.length > 0 && (
                        <section>
                            <h3>Déjà lues</h3>
                            <ul className="nbList">{read.map(renderItem)}</ul>
                        </section>
                    )}
                </div>
                {deletable.length > 0 && (
                    <footer className="nbFoot">
                        {readDeletable.length > 0 && (
                            <button type="button" className="nbFootBtn" onClick={() => void removeMany(true)}>
                                Supprimer les lues
                            </button>
                        )}
                        <button type="button" className="nbFootBtn danger" onClick={() => void removeMany(false)}>
                            <DeleteSweepRounded fontSize="inherit" /> Tout supprimer
                        </button>
                    </footer>
                )}
            </Popover>
        </>
    );
}
