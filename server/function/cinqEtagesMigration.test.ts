import { describe, expect, it } from "vitest";
import { convertBigBucket } from "./cinqEtagesMigration";

describe("convertBigBucket", () => {
    const theme = { theme_id: 3, title: "Cinéma", questions: [1, 2, 3, 4, 5] };

    it("passe un quizz Big Bucket en Cinq Étages sans toucher aux thèmes", () => {
        expect(convertBigBucket({ mode: "BIGBUCKET", __t: "BIGBUCKET", themes: [theme], width: 3, height: 5 }))
            .toEqual({ set: { mode: "CINQETAGES", __t: "CINQETAGES" }, unset: { width: "", height: "" } });
    });

    it("ne touche pas un quizz déjà converti", () => {
        expect(convertBigBucket({ mode: "CINQETAGES", themes: [theme] })).toBeNull();
    });
});
