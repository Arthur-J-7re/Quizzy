import { describe, it, expect } from "vitest";
import { assertSafeImageUrls } from "./imageUrl";

describe("assertSafeImageUrls", () => {
    it("accepte l'absence d'image et les URL http(s)", () => {
        expect(() => assertSafeImageUrls({ img: "", themes: [{ img: "https://exemple.fr/a.png" }, {}] })).not.toThrow();
        expect(() => assertSafeImageUrls({ img: "http://exemple.fr/a.png" })).not.toThrow();
        expect(() => assertSafeImageUrls({ themes: [{ img: "data:image/jpeg;base64,/9j/4AAQSkZJRg==" }] })).not.toThrow();
    });

    it("refuse les autres schémas, les URL invalides et les URL démesurées", () => {
        expect(() => assertSafeImageUrls({ img: "javascript:alert(1)" })).toThrow();
        expect(() => assertSafeImageUrls({ themes: [{ img: "data:image/svg+xml;base64,PHN2Zz4=" }] })).toThrow();
        expect(() => assertSafeImageUrls({ img: "data:text/html;base64,PGI+" })).toThrow();
        expect(() => assertSafeImageUrls({ img: "data:image/png;base64," + "A".repeat(90_001) })).toThrow();
        expect(() => assertSafeImageUrls({ img: "pas une url" })).toThrow();
        expect(() => assertSafeImageUrls({ img: "https://exemple.fr/" + "a".repeat(3000) })).toThrow();
        expect(() => assertSafeImageUrls({ img: { $gt: "" } })).toThrow();
    });
});
