// Clés localStorage par salon, partagées entre RoomHub (joueur) et ShowPage (grand écran).

// Un joueur sans compte n'a rien qui survit à la fermeture de l'onglet : on
// mémorise son pseudo par salon pour pouvoir le reconnecter automatiquement.
export const roomUsernameKey = (room_id : string) => `quizzy_room_${room_id}_username`;
// Jeton secret remis par le serveur à l'arrivée : seule preuve acceptée pour
// reprendre sa place, ou ouvrir le grand écran d'un salon privé sans mot de passe.
export const roomTokenKey = (room_id : string) => `quizzy_room_${room_id}_token`;
