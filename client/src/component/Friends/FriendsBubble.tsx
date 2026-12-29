import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import GroupRounded from "@mui/icons-material/GroupRounded";
import ChatBubbleRounded from "@mui/icons-material/ChatBubbleRounded";
import SendRounded from "@mui/icons-material/SendRounded";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import CheckRounded from "@mui/icons-material/CheckRounded";
import PersonAddAlt1Rounded from "@mui/icons-material/PersonAddAlt1Rounded";
import PersonSearchRounded from "@mui/icons-material/PersonSearchRounded";
import SportsEsportsRounded from "@mui/icons-material/SportsEsportsRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import type { AvatarConfig, PresenceStatus, SocialFriend } from "shared-types";
import { FriendAvatar } from "./FriendAvatar";
import { STATUS_LABEL } from "./friendStatus";
import { AuthContext } from "../../context/authentContext";
import { Avatar } from "../Avatar/Avatar";
import { BodyPortal } from "../../fx/BodyPortal";
import { useHotkey } from "../../fx/hooks";
import { Kbd } from "../../fx/GlobalShortcuts";
import { toast } from "../../fx/toast";
import makeRequest from "../../tools/requestScheme";
import {
    closeChat, inviteToRoom, openChat, respondToRequest, sendFriendRequest, sendMessage,
    setAdding, setPanelOpen, useSocial,
} from "./socialStore";
import "./FriendsBubble.css";

const STATUS_GROUPS: { status: PresenceStatus; label: string }[] = [
    { status: "online", label: "En ligne" },
    { status: "away", label: "Absents" },
    { status: "offline", label: "Hors ligne" },
];

interface SearchResult {
    user_id: number;
    username?: string;
    avatar: AvatarConfig | null;
}

/**
 * Bulle d'amis en haut à droite : amis illustrés par leur avatar et leur
 * statut (en ligne, absent, hors ligne), messagerie sans quitter la page et,
 * dans un salon (`roomId`), invitation rapide. Trois vues : la liste, « Ajouter
 * un ami » et une conversation ; fermer la bulle la remet sur la liste.
 */
export function FriendsBubble({ roomId, inRoom = [], className = "" }: {
    roomId?: string;
    /** Pseudos déjà dans le salon : pas de bouton « Inviter » pour eux. */
    inRoom?: string[];
    className?: string;
}) {
    const auth = useContext(AuthContext);
    const social = useSocial();
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState<CSSProperties>({});
    const { open, friends, activePeer, adding } = social;

    // Panneau en position fixe, donc dans un BodyPortal (cf. CLAUDE.md : shake() transforme #root).
    useLayoutEffect(() => {
        if (!open) return;
        const place = () => {
            const r = triggerRef.current?.getBoundingClientRect();
            if (!r) return;
            // Zone réellement visible : sur iPhone, le clavier recouvre la page sans la redimensionner,
            // et les messages restaient cachés derrière lui ou au-dessus de l'écran.
            const vv = window.visualViewport;
            const viewTop = vv?.offsetTop ?? 0;
            const viewBottom = viewTop + (vv?.height ?? window.innerHeight);
            let top = Math.max(r.bottom + 10, viewTop + 8);
            if (viewBottom - top < 360) top = viewTop + 8;
            setPos({ top, right: Math.max(8, window.innerWidth - r.right), maxHeight: viewBottom - top - 8 });
        };
        place();
        window.visualViewport?.addEventListener("resize", place);
        window.visualViewport?.addEventListener("scroll", place);
        window.addEventListener("resize", place);
        window.addEventListener("scroll", place, { passive: true });
        return () => {
            window.visualViewport?.removeEventListener("resize", place);
            window.visualViewport?.removeEventListener("scroll", place);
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

    useHotkey("f", () => setPanelOpen(!open), { enabled: Boolean(auth?.user) });
    useHotkey("Escape", () => {
        if (activePeer !== null) closeChat();
        else if (adding) setAdding(false);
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
                            : adding ? <AddView /> : <ListView roomId={roomId} inRoom={inRoom} />}
                    </div>
                </BodyPortal>
            )}
        </>
    );
}

const CloseButton = () => (
    <button type="button" className="fbIconBtn" onClick={() => setPanelOpen(false)} aria-label="Fermer"><CloseRounded fontSize="small" /></button>
);

function ListView({ roomId, inRoom }: { roomId?: string; inRoom: string[] }) {
    const social = useSocial();
    const [invited, setInvited] = useState<Set<number>>(new Set());
    const [busy, setBusy] = useState<number | null>(null);

    const invite = async (f: SocialFriend) => {
        if (!roomId) return;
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

    const byName = (a: SocialFriend, b: SocialFriend) =>
        (social.unread[b.user_id] ?? 0) - (social.unread[a.user_id] ?? 0) || (a.username ?? "").localeCompare(b.username ?? "");
    const count = (st: PresenceStatus) => social.friends.filter((f) => f.status === st).length;

    return (
        <>
            <header className="fbHead">
                <div className="fbHeadText">
                    <h2>Amis</h2>
                    <span className="fbSub">
                        {count("online")} en ligne · {social.friends.length} ami{social.friends.length > 1 ? "s" : ""}
                    </span>
                </div>
                <button type="button" className="fbAddBtn" onClick={() => setAdding(true)}>
                    <PersonAddAlt1Rounded fontSize="small" /> Ajouter
                </button>
                <CloseButton />
            </header>

            <div className="fbScroll">
                {social.pending.length > 0 && (
                    <section className="fbSection">
                        <h3>Demandes reçues · {social.pending.length}</h3>
                        {social.pending.map((p) => (
                            <div key={p.friendship_id} className="fbRow static">
                                <FriendAvatar name={p.username} avatar={p.avatar} />
                                <span className="fbName">{p.username}</span>
                                <button type="button" className="fbAction primary" onClick={() => respondToRequest(p.friendship_id, true)} aria-label={`Accepter ${p.username}`}>
                                    <CheckRounded fontSize="inherit" /> Accepter
                                </button>
                                <button type="button" className="fbIconBtn" onClick={() => respondToRequest(p.friendship_id, false)} aria-label={`Refuser ${p.username}`} title="Refuser">
                                    <CloseRounded fontSize="small" />
                                </button>
                            </div>
                        ))}
                    </section>
                )}

                {!social.loaded && <p className="fbEmpty">Chargement…</p>}
                {social.loaded && social.friends.length === 0 && (
                    <div className="fbEmptyState">
                        <GroupRounded />
                        <p>Pas encore d'amis. Envoie une demande à partir de son pseudo.</p>
                        <button type="button" className="fbAction" onClick={() => setAdding(true)}>
                            <PersonAddAlt1Rounded fontSize="inherit" /> Ajouter un ami
                        </button>
                    </div>
                )}

                {STATUS_GROUPS.map(({ status, label }) => {
                    const group = social.friends.filter((f) => f.status === status).sort(byName);
                    if (group.length === 0) return null;
                    return (
                        <section key={status} className="fbSection">
                            <h3>{label} · {group.length}</h3>
                            {group.map((f) => {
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
                                        {/* Inviter n'a de sens que depuis un salon, et pour un ami connecté. */}
                                        {roomId && !offline && (here ? (
                                            <span className="fbAction done">Dans le salon</span>
                                        ) : (
                                            <button
                                                type="button"
                                                className={`fbAction${done ? " done" : " primary"}`}
                                                disabled={done || busy === f.user_id}
                                                onClick={() => void invite(f)}
                                                title="L'inviter dans ce salon"
                                            >
                                                {done ? <><CheckRounded fontSize="inherit" /> Invité</> : <><SportsEsportsRounded fontSize="inherit" /> Inviter</>}
                                            </button>
                                        ))}
                                        <button type="button" className="fbIconBtn" onClick={() => openChat(f.user_id)} aria-label={`Écrire à ${f.username}`} title="Écrire">
                                            <ChatBubbleRounded fontSize="small" />
                                        </button>
                                    </div>
                                );
                            })}
                        </section>
                    );
                })}
            </div>

            <footer className="fbFoot" aria-hidden>
                <span><Kbd>F</Kbd> ouvrir / fermer</span>
                <span><Kbd>Échap</Kbd> retour</span>
            </footer>
        </>
    );
}

function AddView() {
    const social = useSocial();
    const [query, setQuery] = useState("");
    const [searched, setSearched] = useState("");
    const [results, setResults] = useState<SearchResult[] | null>(null);
    const [sent, setSent] = useState<Set<number>>(new Set());
    const inputRef = useRef<HTMLInputElement>(null);
    useEffect(() => { inputRef.current?.focus(); }, []);

    const friendIds = new Set(social.friends.map((f) => f.user_id));
    const requesters = new Map(social.pending.map((p) => [p.requester, p.friendship_id]));

    // Filtré au rendu : une demande acceptée ici fait sortir le joueur des résultats.
    const found = results?.filter((u) => !friendIds.has(u.user_id)) ?? null;

    const search = async () => {
        const q = query.trim();
        if (!q) { setResults(null); return; }
        try {
            setResults(await makeRequest(`/user/search?q=${encodeURIComponent(q)}`));
        } catch {
            setResults([]);
        }
        setSearched(q);
    };

    return (
        <>
            <header className="fbHead sub">
                <button type="button" className="fbIconBtn" onClick={() => setAdding(false)} aria-label="Retour à la liste"><ArrowBackRounded fontSize="small" /></button>
                <div className="fbHeadText">
                    <h2>Ajouter un ami</h2>
                    <span className="fbSub">Recherche par pseudo</span>
                </div>
                <CloseButton />
            </header>

            <form className="fbAddForm" onSubmit={(e) => { e.preventDefault(); void search(); }}>
                <div className="fbSearch">
                    <SearchRounded fontSize="small" />
                    <input
                        ref={inputRef}
                        className="fbField"
                        value={query}
                        onChange={(e) => { setQuery(e.target.value); if (!e.target.value.trim()) setResults(null); }}
                        placeholder="Pseudo du joueur"
                        aria-label="Pseudo du joueur à ajouter"
                    />
                </div>
                <button type="submit" className="fbAction primary" disabled={!query.trim()}>Chercher</button>
            </form>

            <div className="fbScroll">
                {found === null && (
                    <div className="fbEmptyState">
                        <PersonSearchRounded />
                        <p>Tape le pseudo d'un joueur : il recevra ta demande dans sa bulle d'amis et pourra l'accepter.</p>
                    </div>
                )}
                {found?.length === 0 && <p className="fbEmpty">Aucun nouveau joueur pour « {searched} ».</p>}
                {found && found.length > 0 && (
                    <section className="fbSection">
                        <h3>Joueurs trouvés · {found.length}</h3>
                        {found.map((u) => {
                            const request = requesters.get(u.user_id);
                            return (
                                <div key={u.user_id} className="fbRow static">
                                    <FriendAvatar name={u.username} avatar={u.avatar} />
                                    <span className="fbName">{u.username}</span>
                                    {request !== undefined ? (
                                        <button type="button" className="fbAction primary" onClick={() => respondToRequest(request, true)}>
                                            <CheckRounded fontSize="inherit" /> Accepter sa demande
                                        </button>
                                    ) : sent.has(u.user_id) ? (
                                        <span className="fbAction done"><CheckRounded fontSize="inherit" /> Demande envoyée</span>
                                    ) : (
                                        <button type="button" className="fbAction primary" onClick={async () => {
                                            if (await sendFriendRequest(u.user_id)) setSent((s) => new Set(s).add(u.user_id));
                                        }}>
                                            <PersonAddAlt1Rounded fontSize="inherit" /> Ajouter
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </section>
                )}
            </div>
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
        if (!el) return;
        const toEnd = () => { el.scrollTop = el.scrollHeight; };
        toEnd();
        // Le clavier du téléphone raccourcit le fil : le dernier message doit rester visible.
        const observer = new ResizeObserver(toEnd);
        observer.observe(el);
        return () => observer.disconnect();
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
            <header className="fbHead sub">
                <button type="button" className="fbIconBtn" onClick={() => closeChat()} aria-label="Retour à la liste"><ArrowBackRounded fontSize="small" /></button>
                <FriendAvatar name={peer?.username} avatar={peer?.avatar ?? null} status={status} size={34} />
                <div className="fbHeadText">
                    <strong>{peer?.username ?? "Ami"}</strong>
                    <span className="fbSub">{STATUS_LABEL[status]}</span>
                </div>
                <CloseButton />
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
