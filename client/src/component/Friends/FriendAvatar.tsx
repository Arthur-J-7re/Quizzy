import type { AvatarConfig, PresenceStatus } from "shared-types";
import { Avatar } from "../Avatar/Avatar";
import { STATUS_LABEL } from "./friendStatus";
import "./FriendAvatar.css";


/** Avatar d'un ami avec la pastille de son statut (bulle d'amis, page Messages). */
export function FriendAvatar({ name, avatar, status, size = 36 }: { name?: string; avatar: AvatarConfig | null; status?: PresenceStatus; size?: number }) {
    return (
        <span className="fbAvatar" style={{ width: size, height: size }}>
            <Avatar config={avatar} name={name ?? ""} size={size} />
            {status && <i className={`fbDot ${status}`} aria-label={STATUS_LABEL[status]} />}
        </span>
    );
}
