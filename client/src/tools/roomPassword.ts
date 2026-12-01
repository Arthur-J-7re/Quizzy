// Majuscules et chiffres sans les ambigus (0/O, 1/I/L) : se dicte à voix haute.
// 31^6 ≈ 887 millions de combinaisons, face à 10 essais par IP toutes les 15 min côté serveur.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export const generateRoomPassword = (length = 6): string =>
    Array.from(crypto.getRandomValues(new Uint32Array(length)), (n) => ALPHABET[n % ALPHABET.length]).join("");
