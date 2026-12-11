import { useState } from "react";
import Dialog from "@mui/material/Dialog";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import { CREATION_HELP, type HelpTopic } from "./creationHelp";

/** Bouton « i » qui ouvre l'explication détaillée d'un formulaire de création. */
export default function InfoButton({ topic }: { topic: HelpTopic }) {
    const [open, setOpen] = useState(false);
    const help = CREATION_HELP[topic];
    return (
        <>
            <button type="button" className="qfInfoButton" onClick={() => setOpen(true)}
                aria-label="Comment ça marche ?" title="Comment ça marche ?">
                <InfoOutlined fontSize="small" />
            </button>
            <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth>
                <DialogTitle>{help.title}</DialogTitle>
                <DialogContent>
                    <ul className="qfInfoList">
                        {help.points.map((p) => <li key={p}>{p}</li>)}
                    </ul>
                </DialogContent>
            </Dialog>
        </>
    );
}
