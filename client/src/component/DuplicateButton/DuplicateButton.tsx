import { Button } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { DUPLICATE_STATE_KEY, duplicateForCreation } from "shared-types";

/**
 * « Dupliquer » des pages de modification : ouvre la page de création
 * pré-remplie avec une copie (sans identifiant, privée, titre « … (copie) »).
 */
export default function DuplicateButton({ source, idKey, createRoute }: { source: Record<string, any> | null | undefined; idKey: string; createRoute: string }) {
    const navigate = useNavigate();
    if (!source) return null;
    return (
        <Button className="Button outline" onClick={() => navigate(createRoute, { state: { [DUPLICATE_STATE_KEY]: duplicateForCreation(source, idKey) } })}>
            Dupliquer
        </Button>
    );
}
