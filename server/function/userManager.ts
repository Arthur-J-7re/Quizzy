import escapeRegex from "../utils/escapeRegex";
import User from "../Collection/user"
import {hashPassword, comparePassword} from '../utils/encryptPassword';
import { signUserToken } from '../utils/jwt';
import type { LoginInput, RegisterInput } from "../validation/userSchemas";
import type { UserRole } from "../../shared-types/user";
import { sanitizeAvatar, type AvatarConfig } from "../../shared-types/avatar";
import { restrictAvatar } from "../../shared-types/achievements";
import achievementManager from "./achievementManager";

const regexEmail = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

// Message unique volontaire : ne pas révéler si c'est l'identifiant ou le mot
// de passe qui est faux (évite l'énumération de comptes).
const BAD_CREDENTIALS = "Mauvais mot de passe ou identifiant.";

export interface AuthResult {
    success: boolean;
    message?: string;
    data?: { id: number; token: string; username: string; role: UserRole };
}

// Hash factice au même coût que les vrais : comparé quand le compte n'existe
// pas, pour que la réponse prenne autant de temps (sinon le délai révélait
// quels pseudos/e-mails ont un compte).
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword("compte-inexistant"));

const login = async (data : LoginInput) : Promise<AuthResult> => {
    const field = regexEmail.test(data.username) ? "email" : "username";
    const user = await User.findOne().select("user_id username role password").where(field).equals(data.username);
    const hash = user?.password || await getDummyHash();
    const passwordOk = await comparePassword(data.password, hash);
    if (!user || !passwordOk || user.user_id === null || user.user_id === undefined){
        return {success : false, message : BAD_CREDENTIALS};
    }
    // On renvoie bien le username stocké : connexion par e-mail comprise.
    return {
        success : true,
        data : {id : user.user_id, token : signUserToken(user.user_id), username : user.username ?? "", role : (user.role as UserRole | undefined) ?? "user"}
    };
};

const register = async (data : RegisterInput) : Promise<AuthResult> => {
    if (await emailExist(data.email)){
        return {success : false, message : "Cette adresse e-mail est déjà utilisée."};
    }
    if (await usernameExist(data.username)){
        return {success : false, message : "Ce nom d'utilisateur est déjà pris."};
    }
    try {
        const newUser = await User.create({
            username: data.username,
            email: data.email,
            password: await hashPassword(data.password),
        });
        // user_id est posé par le plugin mongoose-sequence, donc typé optionnel.
        const id = newUser.user_id;
        if (id === null || id === undefined){
            return {success : false, message : "La création du compte a échoué."};
        }
        return {success : true, data : {id : id, token : signUserToken(id), username : data.username, role : (newUser.role as UserRole | undefined) ?? "user"}};
    } catch(error) {
        console.error("Erreur lors de la création du compte", error);
        // L'index unique de Mongo peut encore rejeter en cas de course entre
        // deux inscriptions simultanées sur la même adresse.
        if (error && typeof error === "object" && (error as {code?: number}).code === 11000){
            return {success : false, message : "Cette adresse e-mail est déjà utilisée."};
        }
        return {success : false, message : "La création du compte a échoué."};
    }
};

const updateUsername = async (id : number, username : string) => {
    try {
        await User.updateOne({ user_id: id },{$set : { username : username }});
        return ({success : true, username : username});
    } catch (error) {
        console.error("Erreur lors de l'update du username", error);
        return ({success : false});
    }
};


/** Avatar du compte, ou null s'il n'en a pas choisi (ou si la donnée stockée est invalide). */
const getAvatar = async (id : number) : Promise<AvatarConfig | null> => {
    const user = await User.findOne({ user_id: id }).select("avatar").lean();
    const avatar = sanitizeAvatar(user?.avatar);
    // Une pièce devenue verrouillée depuis l'enregistrement se relit « Aucun », sans erreur.
    return avatar && restrictAvatar(avatar, await achievementManager.getAccess(id));
};

/** `avatar` doit déjà être passé par sanitizeAvatar. */
const updateAvatar = async (id : number, avatar : AvatarConfig) : Promise<boolean> => {
    const result = await User.updateOne({ user_id: id }, { $set: { avatar } });
    return result.matchedCount > 0;
};


const usernameExist = async (name : string) : Promise<boolean> => {
    try {
        return (await User.findOne().where("username").equals(name)) !== null;
    } catch (error) {
        console.error("Erreur lors de la recherche par username", error);
        return false;
    }
};

const emailExist = async (mail : string) : Promise<boolean> => {
    try {
        // Le champ s'appelle "email" dans le schéma : chercher sur "mail"
        // renvoyait toujours null, donc aucun doublon n'était jamais détecté.
        return (await User.findOne().where("email").equals(mail)) !== null;
    } catch (error) {
        console.error("Erreur lors de la recherche par email", error);
        return false;
    }
};

const getRole = async (user_id : number) : Promise<UserRole | undefined> => {
    try {
        const retour = await User.findOne().select("role").where("user_id").equals(user_id);
        return (retour?.role as UserRole | undefined) ?? "user";
    } catch (error) {
        console.error("erreur lors de la récupération du rôle", error);
        return undefined;
    }
};

// Ne gère jamais "superadmin" : ce rôle ne se distribue que via le script de
// bootstrap (cf. server/scripts/setSuperAdmin.ts), jamais via une route HTTP.
const setRole = async (user_id : number, role : "user" | "admin") => {
    try {
        const retour = await User.updateOne({ user_id }, { $set: { role } });
        if (retour.matchedCount === 0){
            return { success : false, message : "Cet utilisateur n'existe pas." };
        }
        return { success : true };
    } catch (error) {
        console.error("erreur lors de la mise à jour du rôle", error);
        return { success : false };
    }
};

/** Ramène à « Aucun » les pièces auxquelles chaque compte n'a pas droit (une requête pour tous). */
const restrictAvatars = async <T extends { user_id?: number | null; avatar: AvatarConfig | null }>(rows : T[]) : Promise<T[]> => {
    const access = await achievementManager.getAccessMany(rows.flatMap((r) => typeof r.user_id === "number" ? [r.user_id] : []));
    return rows.map((r) => r.avatar && typeof r.user_id === "number" ? { ...r, avatar: restrictAvatar(r.avatar, access.get(r.user_id) ?? null) } : r);
};

const listUsersByRole = async (role : UserRole) => {
    try {
        const users = await User.find().select("user_id username email role avatar createdAt").where("role").equals(role).sort({ username: 1 }).lean();
        return await restrictAvatars(users.map((u) => ({ ...u, avatar: sanitizeAvatar(u.avatar) })));
    } catch (error) {
        console.error("erreur lors de la récupération des utilisateurs par rôle", error);
        return [];
    }
};

// Même recette que tagManager.searchTags : regex échappée + limite basse.
const searchUsers = async (query : string, excludeUserId : number) => {
    try {
        const safe = query.trim();
        if (!safe) return [];
        const regex = new RegExp(escapeRegex(safe), "i");
        const users = await User.find({ username: regex, user_id: { $ne: excludeUserId } })
            .select("user_id username avatar").limit(10).lean();
        return await restrictAvatars(users.map((u) => ({ user_id: u.user_id, username: u.username, avatar: sanitizeAvatar(u.avatar) })));
    } catch (error) {
        console.error("erreur lors de la recherche d'utilisateurs", error);
        return [];
    }
};

const getUsernameById = async (user_id : number) : Promise<string | undefined> => {
    try {
        const retour = await User.findOne().select("username").where("user_id").equals(user_id);
        return retour?.username ?? undefined;
    } catch (error) {
        console.error("erreur lors de la récupération du username", error);
        return undefined;
    }
};

/** Pseudo et avatar de plusieurs comptes en une requête (liste d'amis). */
const getProfiles = async (ids : number[]) : Promise<Map<number, { username?: string; avatar: AvatarConfig | null }>> => {
    const profiles = new Map<number, { username?: string; avatar: AvatarConfig | null }>();
    if (ids.length === 0) return profiles;
    const users = await User.find({ user_id: { $in: ids } }).select("user_id username avatar").lean();
    const rows = await restrictAvatars(users.map((u) => ({ user_id: u.user_id, username: u.username, avatar: sanitizeAvatar(u.avatar) })));
    for (const u of rows) {
        if (typeof u.user_id === "number") profiles.set(u.user_id, { username: u.username ?? undefined, avatar: u.avatar });
    }
    return profiles;
};

export default {login, register, updateUsername, getAvatar, updateAvatar,
usernameExist, emailExist,
getRole, setRole, listUsersByRole, searchUsers, getUsernameById, getProfiles, restrictAvatars};