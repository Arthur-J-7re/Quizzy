import { describe, it, expect, vi, beforeEach } from "vitest";

const getRole = vi.hoisted(() => vi.fn());
const setGrants = vi.hoisted(() => vi.fn(async () => {}));
const summary = vi.hoisted(() => vi.fn(async () => ({ grants: ["crown"] })));
vi.mock("../function/achievementManager", () => ({ default: { setGrants, summary, invalidateAccess: () => {} } }));
vi.mock("../function/userManager", () => ({ default: { getRole } }));
vi.mock("../function/statsManager", () => ({ default: {} }));
vi.mock("../social/socialSocket", () => ({ presence: {} }));
vi.mock("../Collection/hostSettings", () => ({ default: {} }));
vi.mock("../utils/jwt", () => ({ default: { verifyToken: (req: any, _r: any, next: any) => { req.user = { id: 1 }; next(); } } }));

import routes from "./adminRoutes";

/** Fait passer la requête par verifyToken, requireRole puis la route, comme Express. */
async function call(method: "get" | "put", path: string, params: any, body?: unknown) {
    const stack: any[] = (routes as any).stack;
    const route = stack.find((l) => l.route?.path === path && l.route.methods[method]);
    const handlers = [...stack.filter((l) => !l.route).map((l) => l.handle), ...route.route.stack.map((l: any) => l.handle)];
    return new Promise<{ status: number; json?: any; error?: any }>((resolve) => {
        let status = 200;
        const res: any = {
            status: (s: number) => { status = s; return res; },
            json: (json: any) => resolve({ status, json }),
        };
        const req: any = { params, body };
        const run = (i: number): void => {
            if (i === handlers.length) return;
            const out = handlers[i](req, res, (error?: any) => (error ? resolve({ status, error }) : run(i + 1)));
            if (out?.catch) out.catch((error: any) => resolve({ status, error }));
        };
        run(0);
    });
}

beforeEach(() => { vi.clearAllMocks(); getRole.mockResolvedValue("superadmin"); });

describe("PUT /admin/cosmetics/:userId", () => {
    it("refuse un admin simple avec 403", async () => {
        getRole.mockResolvedValue("admin");
        const r = await call("put", "/cosmetics/:userId", { userId: "7" }, { grants: ["crown"] });
        expect(r.status).toBe(403);
        expect(setGrants).not.toHaveBeenCalled();
    });

    it("refuse une clé inconnue avec 400", async () => {
        const r = await call("put", "/cosmetics/:userId", { userId: "7" }, { grants: ["sceptre"] });
        expect(r.error.status ?? r.error.statusCode).toBe(400);
        expect(setGrants).not.toHaveBeenCalled();
    });

    it("enregistre les pièces valides, sans doublon", async () => {
        const r = await call("put", "/cosmetics/:userId", { userId: "7" }, { grants: ["crown", "crown", "brush"] });
        expect(setGrants).toHaveBeenCalledWith(7, ["crown", "brush"]);
        expect(r.json).toEqual({ grants: ["crown", "brush"] });
    });
});
