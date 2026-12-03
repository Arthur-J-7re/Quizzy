import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@mui/material";
import { AuthContext } from "../../context/authentContext";
import makeRequest from "../../tools/requestScheme";
import type { AvatarConfig } from "shared-types";
import { Avatar } from "../../component/Avatar/Avatar";
import { FriendAvatar } from "../../component/Friends/FriendAvatar";
import { STATUS_LABEL } from "../../component/Friends/friendStatus";
import {
    loadThread, refreshFriends, respondToRequest, sendFriendRequest, sendMessage, setReadingPeer, useSocial,
} from "../../component/Friends/socialStore";
import "../CommonCss.css";
import "../Profil/profil.css";
import "./Messages.css";

interface NotificationItem {
    notification_id: number;
    type: string;
    message: string;
    read: boolean;
    createdAt: string;
    payload?: { question_id?: number };
}

type NotificationFilter = "all" | "moderation" | "publication" | "friends";

const FILTERS: { key: NotificationFilter; label: string; types: string[] }[] = [
    { key: "all", label: "Toutes", types: [] },
    { key: "moderation", label: "Modération", types: ["question_approved", "question_rejected"] },
    { key: "publication", label: "Publication", types: ["entity_unpublished"] },
    { key: "friends", label: "Amis", types: ["friend_request", "friend_accepted"] },
];

interface SearchResult {
    user_id: number;
    username?: string;
    avatar: AvatarConfig | null;
}

/**
 * Messagerie entre amis (cf. ROADMAP.md, Phase 5) : DM réservés aux amis.
 * Les discussions partagent le store de la bulle d'amis (socialStore) :
 * avatars, statuts, demandes et messages arrivent en direct par le socket /social.
 */
export function Messages() {
    const auth = useContext(AuthContext);
    const myId = Number(auth?.user?.id);
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const activeTab = searchParams.get("tab") === "notifications" ? "notifications" : "chat";

    const [notifications, setNotifications] = useState<NotificationItem[]>([]);
    const [notifFilter, setNotifFilter] = useState<NotificationFilter>("all");
    const [unreadOnly, setUnreadOnly] = useState(false);

    const social = useSocial();
    const { friends, pending } = social;
    const [searchQuery, setSearchQuery] = useState("");
    const [searchResults, setSearchResults] = useState<SearchResult[]>([]);

    const [activePeerId, setActivePeerId] = useState<number | null>(null);
    const activePeer = friends.find((f) => f.user_id === activePeerId) ?? null;
    const activeMessages = activePeerId !== null ? social.threads[activePeerId] : undefined;
    const [draft, setDraft] = useState("");
    const threadRef = useRef<HTMLDivElement>(null);

    // Un nouveau message (envoyé ou reçu en direct) fait défiler le fil en bas.
    useLayoutEffect(() => {
        const el = threadRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [activeMessages?.length, activePeerId]);

    // Quitter la page : les messages de cet ami redeviennent des non-lus (toast compris).
    useEffect(() => () => setReadingPeer(null), []);

    const loadNotifications = useCallback(async () => {
        try {
            const retour = await makeRequest("/notification");
            setNotifications(retour.items ?? []);
        } catch (e) {
            console.error("Erreur lors du chargement des notifications", e);
        }
    }, []);

    useEffect(() => { if (auth?.user && activeTab === "notifications") loadNotifications(); }, [auth?.user, activeTab, loadNotifications]);

    const setActiveTab = (tab: "chat" | "notifications") => {
        setSearchParams(tab === "notifications" ? { tab } : {});
    };

    const markNotificationRead = async (notification_id: number) => {
        await makeRequest(`/notification/${notification_id}/read`, "PUT");
        setNotifications((prev) => prev.map((n) => (n.notification_id === notification_id ? { ...n, read: true } : n)));
    };

    const markAllNotificationsRead = async () => {
        await makeRequest("/notification/read-all", "PUT");
        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    };

    const openNotification = (n: NotificationItem) => {
        if (!n.read) markNotificationRead(n.notification_id);
        if ((n.type === "question_approved" || n.type === "question_rejected") && n.payload?.question_id) {
            navigate(`/modify-a-question/${n.payload.question_id}`);
        }
    };

    const visibleNotifications = notifications.filter((n) => {
        const filter = FILTERS.find((f) => f.key === notifFilter);
        if (filter && filter.types.length > 0 && !filter.types.includes(n.type)) return false;
        if (unreadOnly && n.read) return false;
        return true;
    });
    const notifUnreadCount = notifications.filter((n) => !n.read).length;

    useEffect(() => { if (auth?.user) void refreshFriends(); }, [auth?.user]);

    const search = async () => {
        if (!searchQuery.trim()) { setSearchResults([]); return; }
        try {
            setSearchResults(await makeRequest(`/user/search?q=${encodeURIComponent(searchQuery.trim())}`));
        } catch (e) {
            console.error("Erreur lors de la recherche d'utilisateurs", e);
        }
    };

    const addFriend = async (recipient_id: number) => {
        if (await sendFriendRequest(recipient_id)) {
            setSearchResults((prev) => prev.filter((u) => u.user_id !== recipient_id));
        }
    };

    const openConversation = (peerId: number) => {
        setActivePeerId(peerId);
        setReadingPeer(peerId);
        void loadThread(peerId);
    };

    const send = async () => {
        if (activePeerId === null || !draft.trim()) return;
        if (await sendMessage(activePeerId, draft)) setDraft("");
    };

    // Liste triée comme dans la bulle : connectés d'abord, puis non-lus, puis alphabétique.
    const STATUS_RANK = { online: 0, away: 1, offline: 2 } as const;
    const sortedFriends = [...friends].sort((a, b) =>
        STATUS_RANK[a.status] - STATUS_RANK[b.status]
        || (social.unread[b.user_id] ?? 0) - (social.unread[a.user_id] ?? 0)
        || (a.username ?? "").localeCompare(b.username ?? ""));

    if (!auth?.user) {
        return (
            <div>
                <div className="PleaseLogin">
                    <h1>Veuillez vous connecter pour accéder à vos messages</h1>
                </div>
            </div>
        );
    }

    return (
        <div>
            <div className="profilBlock messagesPage">
                <h1>Messages</h1>
                <div className="messagesTabs">
                    <button
                        className={`messagesTab${activeTab === "chat" ? " active" : ""}`}
                        onClick={() => setActiveTab("chat")}
                    >
                        Discussions
                    </button>
                    <button
                        className={`messagesTab${activeTab === "notifications" ? " active" : ""}`}
                        onClick={() => setActiveTab("notifications")}
                    >
                        Notifications
                    </button>
                </div>

                {activeTab === "notifications" ? (
                    <div className="notificationsPage">
                        <div className="notificationsToolbar">
                            <div className="notificationsFilters">
                                {FILTERS.map((f) => (
                                    <button
                                        key={f.key}
                                        className={`notificationsFilterChip${notifFilter === f.key ? " active" : ""}`}
                                        onClick={() => setNotifFilter(f.key)}
                                    >
                                        {f.label}
                                    </button>
                                ))}
                            </div>
                            <label className="notificationsUnreadToggle">
                                <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
                                Non lues seulement
                            </label>
                            {notifUnreadCount > 0 && (
                                <Button size="small" onClick={markAllNotificationsRead}>Tout marquer comme lu</Button>
                            )}
                        </div>

                        {visibleNotifications.length === 0 && <p className="messagesEmpty">Aucune notification.</p>}
                        <ul className="notificationsList">
                            {visibleNotifications.map((n) => (
                                <li
                                    key={n.notification_id}
                                    className={`notificationsListItem${n.read ? "" : " unread"}`}
                                    onClick={() => openNotification(n)}
                                >
                                    <span className="notificationsListMessage">{n.message}</span>
                                    <span className="notificationsListDate">{new Date(n.createdAt).toLocaleString()}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : (
                <div className="messagesLayout">
                    <div className="messagesSidebar">
                        <div className="messagesSearch">
                            <input
                                type="text"
                                placeholder="Rechercher un joueur..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onKeyDown={(e) => { if (e.key === "Enter") search(); }}
                            />
                            <Button className="Button" onClick={search}>Chercher</Button>
                        </div>
                        {searchResults.length > 0 && (
                            <ul className="messagesSearchResults">
                                {searchResults.map((u) => (
                                    <li key={u.user_id}>
                                        <span className="messagesPerson">
                                            <FriendAvatar name={u.username} avatar={u.avatar} size={32} />
                                            {u.username}
                                        </span>
                                        <Button size="small" onClick={() => addFriend(u.user_id)}>Ajouter</Button>
                                    </li>
                                ))}
                            </ul>
                        )}

                        {pending.length > 0 && (
                            <div className="messagesPending">
                                <h3>Demandes reçues</h3>
                                <ul>
                                    {pending.map((p) => (
                                        <li key={p.friendship_id}>
                                            <span className="messagesPerson">
                                                <FriendAvatar name={p.username} avatar={p.avatar} size={32} />
                                                {p.username}
                                            </span>
                                            <div>
                                                <Button size="small" color="success" onClick={() => respondToRequest(p.friendship_id, true)}>Accepter</Button>
                                                <Button size="small" color="error" onClick={() => respondToRequest(p.friendship_id, false)}>Refuser</Button>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <h3>Amis</h3>
                        {social.loaded && friends.length === 0 && <p className="messagesEmpty">Aucun ami pour l'instant — cherchez un joueur ci-dessus.</p>}
                        <ul className="messagesFriendList">
                            {sortedFriends.map((f) => {
                                const unread = social.unread[f.user_id] ?? 0;
                                const isActive = activePeerId === f.user_id;
                                return (
                                    <li
                                        key={f.user_id}
                                        className={`messagesFriendItem${isActive ? " active" : ""}${f.status === "offline" ? " offline" : ""}`}
                                        onClick={() => openConversation(f.user_id)}
                                    >
                                        <FriendAvatar name={f.username} avatar={f.avatar} status={f.status} size={40} />
                                        <div className="messagesFriendText">
                                            <div className="messagesFriendName">
                                                {f.username}
                                                {unread > 0 && <span className="messagesUnreadBadge">{unread}</span>}
                                            </div>
                                            <div className={`messagesFriendPreview${unread ? " unread" : ""}`}>{social.preview[f.user_id] ?? "Nouvelle conversation"}</div>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>

                    <div className="messagesThread">
                        {!activePeer ? (
                            <p className="messagesEmpty">Sélectionnez un ami pour discuter.</p>
                        ) : (
                            <>
                                <header className="messagesThreadHead">
                                    <FriendAvatar name={activePeer.username} avatar={activePeer.avatar} status={activePeer.status} size={44} />
                                    <div>
                                        <h2>{activePeer.username}</h2>
                                        <span className="messagesThreadStatus">{STATUS_LABEL[activePeer.status]}</span>
                                    </div>
                                </header>
                                <div className="messagesThreadList" ref={threadRef}>
                                    {!activeMessages && <p className="messagesEmpty">Chargement…</p>}
                                    {activeMessages?.length === 0 && <p className="messagesEmpty">Aucun message pour l'instant. Dis bonjour !</p>}
                                    {activeMessages?.map((m, i) => {
                                        const mine = m.sender === myId;
                                        const grouped = activeMessages[i - 1]?.sender === m.sender;
                                        return (
                                            <div key={m.message_id} className={`messagesMsg${mine ? " mine" : ""}${grouped ? " grouped" : ""}`}>
                                                {!mine && !grouped && <Avatar config={activePeer.avatar} name={activePeer.username ?? ""} size={28} />}
                                                <div className={`messagesBubble${mine ? " mine" : ""}`} title={new Date(m.createdAt).toLocaleString()}>
                                                    {m.content}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="messagesComposer">
                                    <input
                                        type="text"
                                        placeholder="Écrire un message..."
                                        value={draft}
                                        onChange={(e) => setDraft(e.target.value)}
                                        onKeyDown={(e) => { if (e.key === "Enter") void send(); }}
                                        maxLength={2000}
                                    />
                                    <Button className="Button" onClick={() => void send()}>Envoyer</Button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
                )}
            </div>
        </div>
    );
}

export default Messages;
