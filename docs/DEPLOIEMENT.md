# Mise en production sur Hetzner — de A à Z

Ce guide part de zéro : pas de serveur, juste un nom de domaine acheté.
Compte environ une demi-journée la première fois.

## Vue d'ensemble

```
Navigateur ──HTTPS──▶ VPS Hetzner
                      ├─ Caddy (ports 80/443)   : HTTPS auto, sert le client React,
                      │                            relaie /local-api et /socket.io
                      ├─ server (Node, port 3000 interne uniquement)
                      └─ mongo  (port 27017, joignable seulement depuis le VPS)
```

Tout tourne dans Docker, décrit par `docker-compose.prod.yml` :

| Fichier | Rôle |
|---|---|
| `docker-compose.prod.yml` | Les 3 services et leurs réglages |
| `deploy/server.Dockerfile` | Compile et lance le serveur Node |
| `deploy/caddy.Dockerfile` | Compile le client et l'embarque dans Caddy |
| `deploy/Caddyfile` | HTTPS, routes, en-têtes de sécurité (CSP...) |
| `deploy/backup.sh` | Sauvegarde quotidienne de la base |
| `.env.prod.example` | Modèle des secrets, à copier en `.env` sur le serveur |

Les points de `SECURITE.md` sont couverts : `NODE_ENV=production` (dans l'image du serveur),
`TRUST_PROXY=1`, CSP et en-têtes dans le Caddyfile, mot de passe Mongo propre, pas de mongo-express.

Dans les commandes ci-dessous, remplace `IP` par l'IP du serveur et `quizzy.bzh` par ton domaine.
Les commandes précédées de `[PC]` se tapent sur ta machine (WSL), celles avec `[VPS]` sur le serveur.

---

## 1. Créer ta clé SSH (une seule fois)

La clé SSH remplace le mot de passe pour te connecter au serveur. Elle est impossible à deviner.

```bash
[PC] ls ~/.ssh/id_ed25519.pub   # si le fichier existe déjà, passe à l'étape 2
[PC] ssh-keygen -t ed25519 -C "quizzy-vps"
```

Appuie sur Entrée pour l'emplacement, et mets une phrase de passe (recommandé).
Affiche la clé **publique** (celle qu'on peut donner) :

```bash
[PC] cat ~/.ssh/id_ed25519.pub
```

Le fichier sans `.pub` est ta clé **privée** : il ne quitte jamais ta machine.

## 2. Créer le serveur chez Hetzner

1. Crée un compte sur <https://console.hetzner.cloud> (une vérification d'identité peut être demandée).
2. Crée un projet « Quizzy », puis **Add Server** :
   - **Location** : Nuremberg ou Falkenstein (Allemagne, le plus proche de la France).
   - **Image** : Ubuntu 24.04.
   - **Type** : *Shared vCPU*, x86 avec **au moins 2 Go de RAM** (gamme CX, ou CPX si CX est indisponible, ex. CPX12).
     2 Go suffisent pour l'app ; le swap de l'étape 4 couvre le pic de la compilation du client. 1 Go est trop juste.
   - **Networking** : IPv4 et IPv6 cochés.
   - **SSH keys** : *Add SSH key*, colle le contenu de `id_ed25519.pub`.
   - **Backups** : coche (≈ +20 % du prix). Hetzner garde 7 copies quotidiennes du disque entier.
   - **Firewalls** : *Create Firewall*, avec ces règles entrantes :
     - TCP 22 (SSH)
     - TCP 80 (HTTP, nécessaire pour obtenir le certificat HTTPS)
     - TCP 443 (HTTPS)
     - UDP 443 (HTTP/3, optionnel)

     Ce pare-feu est appliqué *devant* le serveur. C'est mieux que `ufw` sur la machine,
     car Docker contourne `ufw` quand il publie des ports.
   - **Name** : `quizzy-prod`.
3. **Create & Buy now**. Note l'IPv4 affichée.

## 3. Faire pointer le domaine

Dans la zone DNS chez ton registrar (one.com, OVH...) :

| Type | Nom | Valeur |
|---|---|---|
| A | `@` (domaine nu) | IPv4 du serveur |
| A | `www` | IPv4 du serveur |
| AAAA | `@` | IPv6 du serveur (optionnel) |
| AAAA | `www` | IPv6 du serveur (optionnel) |

Supprime les anciens enregistrements A/AAAA de `@` et `www` (souvent une page parking du registrar).
Vérifie la propagation (de quelques minutes à quelques heures) :

```bash
[PC] dig +short quizzy.bzh        # doit afficher l'IP du serveur
```

## 4. Première connexion et sécurisation

```bash
[PC] ssh root@IP
```

À la première connexion, réponds `yes` à la question sur l'empreinte du serveur.

**Mettre le système à jour :**

```bash
[VPS] apt update && apt upgrade -y
```

**Ajouter 2 Go de swap** (mémoire de secours sur le disque, évite que la compilation du client soit tuée faute de RAM) :

```bash
[VPS] fallocate -l 2G /swapfile && chmod 600 /swapfile
[VPS] mkswap /swapfile && swapon /swapfile
[VPS] echo '/swapfile none swap sw 0 0' >> /etc/fstab   # garde le swap après un redémarrage
[VPS] free -h                                           # la ligne Swap doit afficher 2,0Gi
```

Si `free -h` montre le swap très utilisé en permanence (hors déploiement), le serveur manque de RAM : passe à la taille au-dessus.

**Créer ton utilisateur** (on évite de travailler en root) :

```bash
[VPS] adduser deploy                      # choisis un mot de passe (utile pour sudo)
[VPS] usermod -aG sudo deploy
[VPS] rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy
```

**Interdire la connexion par mot de passe et en root :**

```bash
[VPS] cat > /etc/ssh/sshd_config.d/99-durcissement.conf <<'EOF'
PasswordAuthentication no
PermitRootLogin no
EOF
[VPS] systemctl restart ssh
```

> ⚠️ **Ne ferme pas cette session tout de suite.** Ouvre un second terminal et vérifie
> que `ssh deploy@IP` fonctionne. Si ça échoue, tu peux encore corriger depuis la première.
> Si tu es bloqué dehors, la console Hetzner propose un accès « Console » de secours.

Depuis la nouvelle session `deploy@IP` :

```bash
[VPS] sudo apt install -y fail2ban unattended-upgrades
[VPS] sudo dpkg-reconfigure -plow unattended-upgrades   # réponds "Oui"
```

- `fail2ban` bannit les IP qui enchaînent les tentatives de connexion SSH.
- `unattended-upgrades` installe seul les correctifs de sécurité.

Astuce : ajoute ceci à `~/.ssh/config` sur ton PC pour taper simplement `ssh quizzy` :

```
Host quizzy
    HostName IP
    User deploy
```

## 5. Installer Docker

```bash
[VPS] curl -fsSL https://get.docker.com | sudo sh
[VPS] sudo usermod -aG docker deploy
[VPS] exit
[PC]  ssh deploy@IP        # se reconnecter pour que le groupe docker soit pris en compte
[VPS] docker run --rm hello-world   # doit afficher "Hello from Docker!"
```

## 6. Récupérer le code

Le repo est public, un clone HTTPS suffit :

```bash
[VPS] sudo mkdir -p /srv/quizzy /srv/backups
[VPS] sudo chown deploy:deploy /srv/quizzy /srv/backups
[VPS] git clone https://github.com/Arthur-J-7re/Quizzy.git /srv/quizzy
[VPS] cd /srv/quizzy
```

## 7. Créer le fichier de secrets `.env`

```bash
[VPS] cp .env.prod.example .env
[VPS] chmod 600 .env                 # lisible par toi seul
[VPS] openssl rand -hex 24           # → à coller dans MONGO_ROOT_PASSWORD
[VPS] openssl rand -hex 32           # → à coller dans JWT_SECRET
[VPS] nano .env                      # remplis DOMAIN, MONGO_ROOT_PASSWORD, JWT_SECRET
```

Dans nano : Ctrl+O puis Entrée pour enregistrer, Ctrl+X pour quitter.

- `DOMAIN=quizzy.bzh`, sans `https://` ni `www`.
- Garde une copie de ces secrets dans un gestionnaire de mots de passe.
- **Ne change plus `MONGO_ROOT_PASSWORD` ensuite.** Mongo ne l'enregistre qu'au tout premier
  démarrage. Le modifier plus tard dans `.env` casserait la connexion du serveur.
- Changer `JWT_SECRET` déconnecte tout le monde, ce qui peut servir en cas de fuite.

## 8. Lancer

```bash
[VPS] cd /srv/quizzy
[VPS] docker compose up -d --build
```

Le premier build prend quelques minutes. Ensuite :

```bash
[VPS] docker compose ps              # les 3 services doivent être "running" (mongo "healthy")
[VPS] docker compose logs -f caddy   # Ctrl+C pour quitter
```

Dans les logs de Caddy, cherche `certificate obtained successfully`.
Ouvre ensuite `https://quizzy.bzh` : le site doit s'afficher avec le cadenas.
Teste aussi une partie à deux appareils, pour valider les WebSockets.

`docker compose` trouve seul le bon fichier grâce à `COMPOSE_FILE` dans `.env`.

## 9. Créer ton compte super admin

Inscris-toi normalement sur le site, puis :

```bash
[VPS] docker compose exec server node dist/server/scripts/setSuperAdmin.js ton@email.fr
```

## 10. (Optionnel) Reprendre les données de ta base locale

```bash
[PC]  docker exec quizzy-mongo mongodump -u root -p localdevpassword \
        --authenticationDatabase admin --db quizzy --archive --gzip > quizzy-local.gz
[PC]  scp quizzy-local.gz deploy@IP:/srv/backups/
[VPS] cd /srv/quizzy
[VPS] docker compose exec -T mongo sh -c \
        'mongorestore -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip --drop' \
        < /srv/backups/quizzy-local.gz
```

`--drop` **remplace** les collections existantes en prod. Ne le fais qu'avant l'ouverture au public.

## 11. Sauvegardes

`deploy/backup.sh` exporte la base dans `/srv/backups/quizzy-AAAA-MM-JJ.gz` et garde 14 jours.
Pour le lancer chaque nuit à 3 h :

```bash
[VPS] crontab -e
```

Ajoute cette ligne :

```
0 3 * * * /srv/quizzy/deploy/backup.sh >> /srv/backups/backup.log 2>&1
```

Teste-le tout de suite :

```bash
[VPS] /srv/quizzy/deploy/backup.sh && ls -lh /srv/backups
```

**Restaurer une sauvegarde** (écrase la base actuelle) :

```bash
[VPS] cd /srv/quizzy
[VPS] docker compose exec -T mongo sh -c \
        'mongorestore -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip --drop' \
        < /srv/backups/quizzy-2026-12-01.gz
```

**Garder une copie hors du serveur.** Les Backups Hetzner protègent contre une panne disque,
mais pas contre la suppression du serveur ou un problème de compte. De temps en temps, rapatrie une copie :

```bash
[PC] scp deploy@IP:/srv/backups/quizzy-*.gz ~/sauvegardes-quizzy/
```

Pour l'automatiser plus tard : une Hetzner Storage Box ou Backblaze B2, avec `rclone`.

## 12. Consulter la base de prod avec MongoDB Compass

Mongo n'est joignable que depuis le serveur lui-même. On y accède par un **tunnel SSH** :
le trafic passe dans ta connexion SSH, et rien n'est exposé sur Internet.

1. Installe [MongoDB Compass](https://www.mongodb.com/products/tools/compass) sur ton PC.
2. Crée un utilisateur **en lecture seule** pour consulter sans risque de casser quoi que ce soit :

   ```bash
   [VPS] cd /srv/quizzy
   [VPS] openssl rand -hex 16          # → mot de passe du lecteur
   [VPS] docker compose exec mongo sh -c 'mongosh -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin'
   ```

   Puis, dans le shell Mongo :

   ```js
   use admin
   db.createUser({ user: "lecteur", pwd: "COLLE_LE_MOT_DE_PASSE", roles: [{ role: "read", db: "quizzy" }] })
   exit
   ```

3. Ouvre le tunnel (laisse ce terminal ouvert pendant que tu utilises Compass) :

   ```bash
   [PC] ssh -N -L 27018:127.0.0.1:27017 deploy@IP
   ```

4. Dans Compass, nouvelle connexion :

   ```
   mongodb://lecteur:MOT_DE_PASSE@localhost:27018/quizzy?authSource=admin&directConnection=true
   ```

Le port local `27018` évite le conflit avec ta Mongo de dev sur `27017`.
Pour une vraie intervention (correction de données), utilise `root` avec le mot de passe de `.env`, et fais une sauvegarde juste avant.

## 13. Mettre à jour l'application

Après un `git push` sur `main` :

```bash
[VPS] cd /srv/quizzy
[VPS] /srv/quizzy/deploy/backup.sh               # par précaution
[VPS] git pull
[VPS] docker compose up -d --build
[VPS] docker image prune -f                       # libère l'espace des anciennes images
```

Pendant la reconstruction, le site reste en ligne. Les parties en cours sont coupées au redémarrage du serveur Node.
Évite donc de déployer pendant une soirée de jeu.

Si une migration est nécessaire (scripts `server/scripts/migrate*.ts`), elles sont compilées dans l'image :

```bash
[VPS] docker compose exec server node dist/server/scripts/migrateXxx.js
```

## 14. Surveillance

- **Le site répond-il ?** Crée une sonde HTTPS gratuite sur [UptimeRobot](https://uptimerobot.com) vers `https://quizzy.bzh` : tu reçois un mail s'il tombe.
- **État des services :** `docker compose ps`
- **Logs :** `docker compose logs --tail 100 server` (ou `caddy`, `mongo`)
- **Disque :** `df -h /`
- **Mémoire :** `free -h`

Les conteneurs redémarrent seuls après un plantage ou un reboot du serveur (`restart: unless-stopped`).

Après une mise à jour du noyau, `unattended-upgrades` ne redémarre pas le serveur.
Quand `ssh` affiche `*** System restart required ***`, fais `sudo reboot` à une heure creuse.

## 15. Dépannage

| Symptôme | Piste |
|---|---|
| Pas de cadenas, ou erreur de certificat | DNS pas encore propagé (`dig +short quizzy.bzh`), ou port 80 fermé dans le Firewall Hetzner. Regarde `docker compose logs caddy`. |
| Erreur 502 | Le serveur Node est arrêté ou planté : `docker compose logs server`. |
| `MongoServerError: Authentication failed` | `MONGO_ROOT_PASSWORD` modifié après le premier lancement. Remets l'ancien. |
| Page blanche | Console du navigateur (F12) : une erreur CSP indique une ressource bloquée, à autoriser dans `deploy/Caddyfile`. |
| Build qui s'arrête net (`Killed`) | Manque de RAM pendant la compilation : vérifie que le swap est actif (`free -h`, étape 4), sinon passe à un serveur de 4 Go. |
| Les parties ne se synchronisent pas | WebSocket bloqué : vérifie que `/socket.io/` passe bien par Caddy (`docker compose logs caddy`). |

## Coût mensuel indicatif

Serveur CPX12 ≈ 12 € (prix affichés fin 2026), Backups ≈ +20 %, soit **environ 15 €/mois**, plus le domaine quizzy.bzh (~50–60 €/an).
Hetzner facture à l'heure, avec un plafond au prix mensuel.
