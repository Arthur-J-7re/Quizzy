import type { ReactNode } from "react";
import CampaignRounded from "@mui/icons-material/CampaignRounded";
import LiveTvRounded from "@mui/icons-material/LiveTvRounded";
import type { ShowView } from "shared-types";
import "./GameUI.css";

const VIEWS: { view: ShowView; label: string }[] = [
    { view: "live", label: "En direct" },
    { view: "results", label: "Résultats" },
    { view: "scoreboard", label: "Classement" },
];

/**
 * Barre du présentateur : action principale (question suivante…) et choix
 * de ce qu'affiche le grand écran /show.
 */
export function HostBar({
    children,
    onShowView,
}: {
    children?: ReactNode;
    onShowView?: (view: ShowView) => void;
}) {
    return (
        <div className="gHostBar">
            <span className="gHostBarLabel"><CampaignRounded fontSize="small" /> Présentateur</span>
            <div className="gHostBarMain">{children}</div>
            {onShowView && (
                <div className="gHostBarViews" role="group" aria-label="Affichage du grand écran">
                    <LiveTvRounded fontSize="small" />
                    {VIEWS.map((v) => (
                        <button key={v.view} type="button" onClick={() => onShowView(v.view)}>{v.label}</button>
                    ))}
                </div>
            )}
        </div>
    );
}
