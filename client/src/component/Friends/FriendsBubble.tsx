import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import GroupRounded from "@mui/icons-material/GroupRounded";
import ChatBubbleRounded from "@mui/icons-material/ChatBubbleRounded";
import SendRounded from "@mui/icons-material/SendRounded";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import CheckRounded from "@mui/icons-material/CheckRounded";
import PersonAddAlt1Rounded from "@mui/icons-material/PersonAddAlt1Rounded";
import SportsEsportsRounded from "@mui/icons-material/SportsEsportsRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import type { AvatarConfig, PresenceStatus, SocialFriend } from "shared-types";
import { AuthContext } from "../../context/authentContext";
import { Avatar } from "../Avatar/Avatar";
import { BodyPortal } from "../../fx/BodyPortal";
import { useHotkey } from "../../fx/hooks";
import { Kbd } from "../../fx/GlobalShortcuts";
import { toast } from "../../fx/toast";
import makeRequest from "../../tools/requestScheme";
import {
    closeChat, flushPendingInvites, hasPendingInvites, inviteToRoom, openChat, queueInvite,
    respondToRequest, sendFriendRequest, sendMessage, setPanelOpen, useSocial,
} from "./socialStore";
import "./FriendsBubble.css";

const STATUS_LABEL: Record<PresenceStatus, string> = { online: "En ligne", away: "Absent", offline: "Hors ligne" };
const STATUS_ORDER: PresenceStatus[] = ["online", "away", "offline"];

function FriendAvatar({ name, avatar, status, size = 36 }: { name?: string; avatar: AvatarConfig | null; status?: PresenceStatus; size?: number }) {
    return (
        <span className="fbAvatar" style={{ width: size, height: size }}>
            <Avatar config={avatar} name={name ?? ""} size={size} />
            {status && <i className={`fbDot ${status}`} aria-label={STATUS_LABEL[status]} />}
        </span>
    );
}

interface SearchResult {
    user_id: number;
    username?: string;
    avatar: AvatarConfig | null;
}

/**
 * Bulle d'amis en haut à droite : amis illustrés par leur avatar et leur
 * statut (en ligne, absent, hors ligne), invitation rapide dans un salon et
 * messagerie sans quitter la page. `roomId` : on est dans un salon, l'invitation
 * part tout de suite ; sinon « Inviter à jouer » fait créer un salon d'abord.
 */
export function FriendsBubble({ roomId, inRoom = [], className = "" }: {
    roomId?: string;
    /** Pseudos déjà dans le salon : pas de bouton « Inviter » pour eux. */
    inRoom?: string[];
    className?: string;
}) {
    const auth = useContext(AuthContext);
    const social = useSocial();
    const navigate = useNavigate();
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState<CSSProperties>({});
    const { open, friends, activePeer } = social;

    // Panneau en position fixe, donc dans un BodyPortal (cf. CLAUDE.md : shake() transforme #root).
    useLayoutEffect(() => {
        if (!open) return;
        const place = () => {
            const r = triggerRef.current?.getBoundingClientRect();
            if (!r) return;
            setPos({ top: r.bottom + 10, right: Math.max(8, window.innerWidth - r.right) });
        };
        place();
        window.addEventListener("resize", place);
        window.addEventListener("scroll", place, { passive: true });
        return () => {
            window.removeEventListener("resize", place);
            window.removeEventListener("scroll", place);
        };
    }, [open]);

    // Clic à l'extérieur : on ferme (sauf sur un toast, qui peut ouvrir une conversation).
    useEffect(() => {
        if (!open) return;
        const onDown = (e: PointerEvent) => {
            const t = e.target as Node;
            if (panelRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
            if ((t as HTMLElement).closest?.(".fxToaster, .MuiDialog-root")) return;
            setPanelOpen(false);
        };
        window.addEventListener("pointerdown", onDown);
        return () => window.removeEventListener("pointerdown", onDown);
    }, [open]);

    // Dans un salon : on envoie les invitations préparées avant de le créer.
    useEffect(() => {
        if (roomId && social.connected && social.loaded && hasPendingInvites()) void flushPendingInvites(roomId);
    }, [roomId, social.connected, social.loaded]);

    useHotkey("f", () => setPanelOpen(!open), { enabled: Boolean(auth?.user) });
    useHotkey("Escape", () => {
        if (activePeer !== null) closeChat();
        else setPanelOpen(false);
    }, { enabled: open, allowInInputs: true });

    if (!auth?.user) return null;

    const online = friends.filter((f) => f.status !== "offline");
    const unreadTotal = Object.values(social.unread).reduce((a, b) => a + b, 0) + social.pending.length;
    const shown = online.slice(0, 3);

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                className={`fbTrigger${open ? " open" : ""} ${className}`}
                onClick={() => setPanelOpen(!open)}
                aria-expanded={open}
                aria-label={`Amis : ${online.length} connecté${online.length > 1 ? "s" : ""}${unreadTotal ? `, ${unreadTotal} non lu${unreadTotal > 1 ? "s" : ""}` : ""}`}
                title="Amis (F)"
            >
                {shown.length > 0 ? (
                    <span className="fbStack">
                        {shown.map((f) => <FriendAvatar key={f.user_id} name={f.username} avatar={f.avatar} status={f.status} size={28} />)}
                    </span>
                ) : (
                    <GroupRounded fontSize="small" />
                )}
                <span className="fbTriggerCount">{online.length}</span>
                {unreadTotal > 0 && <span className="fbBadge">{unreadTotal > 9 ? "9+" : unreadTotal}</span>}
            </button>
            {open && (
                <BodyPortal>
                    <div ref={panelRef} className="fbPanel" style={pos} role="dialog" aria-label="Amis">
                        {activePeer !== null
                            ? <ChatView peer={friends.find((f) => f.user_id === activePeer)} peerId={activePeer} myId={Number(auth.user.id)} />
                            : <ListView roomId={roomId} inRoom={inRoom} onPlay={(f) => {
                                queueInvite(f.user_id);
                                setPanelOpen(false);
                                toast.info(`Crée ton salon : ${f.username ?? "ton ami"} recevra l'invitation dès que tu y seras.`);
                                navigate("/play/test");
                            }} />}
                    </div>
                </BodyPortal>
            )}
        </>
    );
}

function ListView({ roomId, inRoom, onPlay }: { roomId?: string; inRoom: string[]; onPlay: (f: SocialFriend) => void }) {
    const social = useSocial();
    const navigate = useNavigate();
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<SearchResult[] | null>(null);
    const [invited, setInvited] = useState<Set<number>>(new Set());
    const [busy, setBusy] = useState<number | null>(null);
    // Le champ d'ajout reste replié derrière le bouton « Ajouter », sauf tant qu'on n'a aucun ami.
    const [adding, setAdding] = useState(social.loaded && social.friends.length === 0);
    const addInputRef = useRef<HTMLInputElement>(null);
    useEffect(() => { if (adding) addInputRef.current?.focus(); }, [adding]);
    const toggleAdding = () => {
        setAdding((a) => !a);
        setQuery("");
        setResults(null);
    };

    const friendIds = new Set(social.friends.map((f) => f.user_id));

    const search = async () => {
        const q = query.trim();
        if (!q) { setResults(null); return; }
        try {
            const users: SearchResult[] = await makeRequest(`/user/search?q=${encodeURIComponent(q)}`);
            setResults(users.filter((u) => !friendIds.has(u.user_id)));
        } catch {
            setResults([]);
        }
    };

    const invite = async (f: SocialFriend) => {
        if (!roomId) { onPlay(f); return; }
        setBusy(f.user_id);
        const res = await inviteToRoom(f.user_id, roomId);
        setBusy(null);
        if (res.ok) {
            setInvited((s) => new Set(s).add(f.user_id));
            toast.success(`Invitation envoyée à ${f.username ?? "ton ami"} !`);
        } else {
            toast.warning(res.message ?? "Invitation impossible.");
        }
    };

    const sorted = [...social.friends].sort((a, b) =>
        STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)
        || (social.unread[b.user_id] ?? 0) - (social.unread[a.user_id] ?? 0)
        || (a.username ?? "").localeCompare(b.username ?? ""));
    const onlineCount = social.friends.filter((f) => f.status === "online").length;
    const awayCount = social.friends.filter((f) => f.status === "away").length;

    return (
        <>
            <header className="fbHead">
                <div>
                    <h2>Amis</h2>
                    <span className="fbSub">
                        {onlineCount} en ligne{awayCount > 0 && ` · ${awayCount} absent${awayCount > 1 ? "s" : ""}`} · {social.friends.length} ami{social.friends.length > 1 ? "s" : ""}
                    </span>
                </div>
                <button
                    type="button"
                    className={`fbAddBtn${adding ? " active" : ""}`}
                    onClick={toggleAdding}
                    aria-expanded={adding}
                >
                    <PersonAddAlt1Rounded fontSize="small" /> Ajouter
                </button>
                <button type="button" className="fbIconBtn" onClick={() => setPanelOpen(false)} aria-label="Fermer"><CloseRounded fontSize="small" /></button>
            </header>

            {adding && (
                <form className="fbAddForm" onSubmit={(e) => { e.preventDefault(); void search(); }}>
                    <div className="fbSearch">
                        <SearchRounded fontSize="small" />
                        <input
                            ref={addInputRef}
                            className="fbField"
                            value={query}
                            onChange={(e) => { setQuery(e.target.value); if (!e.target.value.trim()) setResults(null); }}
                            placeholder="Pseudo de ton ami"
                            aria-label="Pseudo de l'ami à ajouter"
                        />
                    </div>
                    <button type="submit" className="fbAction primary" disabled={!query.trim()}>Chercher</button>
                </form>
            )}

            <div className="fbScroll">
                {results && (
                    <section className="fbSection">
                        <h3>Résultats</h3>
                        {results.length === 0 && <p className="fbEmpty">Personne de nouveau avec ce pseudo.</p>}
                        {results.map((u) => (
                            <div key={u.user_id} className="fbRow static">
                                <FriendAvatar name={u.username} avatar={u.avatar} />
                                <span className="fbName">{u.username}</span>
                                <button type="button" className="fbAction primary" onClick={async () => {
                                    if (await sendFriendRequest(u.user_id)) setResults((r) => r?.filter((x) => x.user_id !== u.user_id) ?? null);
                                }}>
                                    <PersonAddAlt1Rounded fontSize="inherit" /> Ajouter
                                </button>
                            </div>
                        ))}
                    </section>
                )}

                {social.pending.length > 0 && (
                    <section className="fbSection">
                        <h3>Demandes reçues</h3>
                        {social.pending.map((p) => (
                            <div key={p.friendship_id} className="fbRow static">
                                <FriendAvatar name={p.username} avatar={p.avatar} />
                                <span className="fbName">{p.username}</span>
                                <button type="button" className="fbAction primary" onClick={() => respondToRequest(p.friendship_id, true)} aria-label={`Accepter ${p.username}`}>
                                    <CheckRounded fontSize="inherit" />
                                </button>
                                <button type="button" className="fbAction" onClick={() => respondToRequest(p.friendship_id, false)} aria-label={`Refuser ${p.username}`}>
                                    <CloseRounded fontSize="inherit" />
                                </button>
                            </div>
                        ))}
                    </section>
                )}

                <section className="fbSection">
                    {!social.loaded && <p className="fbEmpty">Chargement…</p>}
                    {social.loaded && social.friends.length === 0 && (
                        <div className="fbEmptyState">
                            <GroupRounded />
                            <p>Pas encore d'amis. Envoie une demande à partir de son pseudo.</p>
                            {!adding && (
                                <button type="button" className="fbAction primary" onClick={toggleAdding}>
                                    <PersonAddAlt1Rounded fontSize="inherit" /> Ajouter un ami
                                </button>
                            )}
                        </div>
                    )}
                    {sorted.map((f) => {
                        const unread = social.unread[f.user_id] ?? 0;
                        const offline = f.status === "offline";
                        const here = Boolean(roomId && f.username && inRoom.includes(f.username));
                        const done = invited.has(f.user_id);
                        return (
                            <div key={f.user_id} className={`fbRow${offline ? " offline" : ""}`}>
                                <button type="button" className="fbRowMain" onClick={() => openChat(f.user_id)} aria-label={`Discuter avec ${f.username}`}>
                                    <FriendAvatar name={f.username} avatar={f.avatar} status={f.status} />
                                    <span className="fbRowText">
                                        <span className="fbName">{f.username}</span>
                                        <span className={`fbMeta${unread ? " unread" : ""}`}>
                                            {unread ? social.preview[f.user_id] : <><i className={`fbDot inline ${f.status}`} />{STATUS_LABEL[f.status]}</>}
                                        </span>
                                    </span>
                                    {unread > 0 && <span className="fbUnread">{unread}</span>}
                                </button>
                                {here ? (
                                    <span className="fbAction done">Dans le salon</span>
                                ) : (
                                    <button
                                        type="button"
                                        className={`fbAction${done ? " done" : " primary"}`}
                                        disabled={offline || done || busy === f.user_id}
                                        onClick={() => void invite(f)}
                                        title={offline ? "Hors ligne : invitation impossible" : roomId ? "L'inviter dans ce salon" : "Créer un salon et l'inviter"}
                                    >
                                        {done ? <><CheckRounded fontSize="inherit" /> Invité</> : <><SportsEsportsRounded fontSize="inherit" /> Inviter</>}
                                    </button>
                                )}
                                <button type="button" className="fbIconBtn" onClick={() => openChat(f.user_id)} aria-label={`Écrire à ${f.username}`}>
                                    <ChatBubbleRounded fontSize="small" />
                                </button>
                            </div>
                        );
                    })}
                </section>
            </div>

            <footer className="fbFoot">
                <button type="button" onClick={() => { setPanelOpen(false); navigate("/messages"); }}>Tout voir dans Messages</button>
                <span className="fbHint" aria-hidden><Kbd>F</Kbd> ouvrir / fermer</span>
            </footer>
        </>
    );
}

function ChatView({ peer, peerId, myId }: { peer?: SocialFriend; peerId: number; myId: number }) {
    const social = useSocial();
    const [draft, setDraft] = useState("");
    const [sending, setSending] = useState(false);
    const listRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const thread = social.threads[peerId];

    useEffect(() => { inputRef.current?.focus(); }, [peerId]);
    useLayoutEffect(() => {
        const el = listRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [thread?.length]);

    const send = async () => {
        if (!draft.trim() || sending) return;
        setSending(true);
        const ok = await sendMessage(peerId, draft);
        setSending(false);
        if (ok) setDraft("");
        inputRef.current?.focus();
    };

    const status = peer?.status ?? "offline";
    return (
        <>
            <header className="fbHead chat">
                <button type="button" className="fbIconBtn" onClick={() => closeChat()} aria-label="Retour à la liste"><ArrowBackRounded fontSize="small" /></button>
                <FriendAvatar name={peer?.username} avatar={peer?.avatar ?? null} status={status} size={34} />
                <div className="fbChatWho">
                    <strong>{peer?.username ?? "Ami"}</strong>
                    <span className="fbSub">{STATUS_LABEL[status]}</span>
                </div>
                <button type="button" className="fbIconBtn" onClick={() => setPanelOpen(false)} aria-label="Fermer"><CloseRounded fontSize="small" /></button>
            </header>
            <div className="fbThread" ref={listRef}>
                {!thread && <p className="fbEmpty">Chargement…</p>}
                {thread?.length === 0 && (
                    <div className="fbEmptyState">
                        <ChatBubbleRounded />
                        <p>Aucun message pour l'instant. Dis bonjour à {peer?.username ?? "ton ami"} !</p>
                    </div>
                )}
                {thread?.map((m, i) => {
                    const mine = m.sender === myId;
                    const prev = thread[i - 1];
                    const grouped = prev && prev.sender === m.sender;
                    return (
                        <div key={m.message_id} className={`fbMsg${mine ? " mine" : ""}${grouped ? " grouped" : ""}`}>
                            {!mine && !grouped && <Avatar config={peer?.avatar} name={peer?.username ?? ""} size={24} />}
                            <span className="fbBubble" title={new Date(m.createdAt).toLocaleString()}>{m.content}</span>
                        </div>
                    );
                })}
            </div>
            <form className="fbComposer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
                <input
                    ref={inputRef}
                    className="fbField"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={`Écrire à ${peer?.username ?? "ton ami"}…`}
                    maxLength={2000}
                    aria-label="Message"
                />
                <button type="submit" className="fbSend" disabled={!draft.trim() || sending} aria-label="Envoyer">
                    <SendRounded fontSize="small" />
                </button>
            </form>
        </>
    );
}
