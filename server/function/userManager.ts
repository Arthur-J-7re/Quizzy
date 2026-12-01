import escapeRegex from "../utils/escapeRegex";
import User from "../Collection/user"
import {hashPassword, comparePassword} from '../utils/encryptPassword';
import { signUserToken } from '../utils/jwt';
import type { LoginInput, RegisterInput } from "../validation/userSchemas";
import type { UserRole } from "../../shared-types/user";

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

// Les 4 collections d'un utilisateur, toutes gérées de la même façon.
type UserList = "questions" | "quizz" | "emissions" | "themes";

const addToUserList = async (list : UserList, user_id : number, item_id : number) => {
    try {
        await User.updateOne({ user_id }, { $addToSet: { [list]: item_id } });
        return { success : true };
    } catch (error) {
        console.error(`Erreur lors de l'ajout dans ${list} de l'utilisateur ${user_id}`, error);
        return { success : false };
    }
};

const removeFromUserList = async (list : UserList, user_id : number, item_id : number) => {
    try {
        await User.updateOne({ user_id }, { $pull: { [list]: item_id } });
        return { success : true };
    } catch (error) {
        console.error(`Erreur lors du retrait dans ${list} de l'utilisateur ${user_id}`, error);
        return { success : false };
    }
};

const addQuizzToUser = (user_id : number, quizz_id : number) => addToUserList("quizz", user_id, quizz_id);
const addQuestionToUser = (user_id : number, question_id : number) => addToUserList("questions", user_id, question_id);
const addEmissionToUser = (user_id : number, emission_id : number) => addToUserList("emissions", user_id, emission_id);
const addThemeToUser = (user_id : number, theme_id : number) => addToUserList("themes", user_id, theme_id);

const deleteQuizzFromUser = (user_id : number, quizz_id : number) => removeFromUserList("quizz", user_id, quizz_id);
const deleteQuestionFromUser = (user_id : number, question_id : number) => removeFromUserList("questions", user_id, question_id);
const deleteEmissionFromUser = (user_id : number, emission_id : number) => removeFromUserList("emissions", user_id, emission_id);
const deleteThemeFromUser = (user_id : number, theme_id : number) => removeFromUserList("themes", user_id, theme_id);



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

const listUsersByRole = async (role : UserRole) => {
    try {
        return await User.find().select("user_id username email role").where("role").equals(role);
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
        return await User.find({ username: regex, user_id: { $ne: excludeUserId } })
            .select("user_id username").limit(10);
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



export default {login, register, updateUsername,
usernameExist, emailExist, addQuestionToUser, addQuizzToUser,
addEmissionToUser, addThemeToUser, deleteQuestionFromUser, deleteQuizzFromUser,
deleteEmissionFromUser, deleteThemeFromUser,
getRole, setRole, listUsersByRole, searchUsers, getUsernameById};