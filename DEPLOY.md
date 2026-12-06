# Despliegue gratuito (Render + Vercel + MongoDB Atlas)

La app tiene tres piezas:

| Pieza | Dónde | Qué hace |
|---|---|---|
| `server/` | **Render** (plan Free) | Servidor de tiempo real (Socket.IO). Guarda las salas y valida cada acción. |
| `client/` | **Vercel** (plan Hobby) | La web que abre cada equipo. |
| Base de datos | **MongoDB Atlas** (M0 gratis) | Guarda las salas y el historial de drafts para siempre. |

Necesitas cuentas gratuitas en **GitHub**, **Render**, **Vercel** y **MongoDB Atlas**.

## 1. Subir el proyecto a GitHub
1. Crea un repositorio vacío en GitHub, por ejemplo `lol-online-draft`.
2. En la carpeta del proyecto:
   ```bash
   git init
   git add .
   git commit -m "LoL online draft"
   git branch -M main
   git remote add origin https://github.com/<tu-usuario>/lol-online-draft.git
   git push -u origin main
   ```

## 1b. Base de datos en MongoDB Atlas
1. Entra en https://www.mongodb.com/cloud/atlas y crea un cluster **M0 (Free)**.
2. **Database Access → Add New Database User**: usuario y contraseña (guárdalos).
3. **Network Access → Add IP Address → Allow access from anywhere** (`0.0.0.0/0`): Render no tiene IP fija.
4. **Connect → Drivers**: copia la cadena `mongodb+srv://usuario:<password>@cluster0.xxxx.mongodb.net/` y reemplaza `<password>` por la contraseña del usuario.
5. Esa cadena va en la variable `MONGODB_URI` de Render (paso 2). Sin ella el servidor funciona, pero el historial se pierde cada vez que Render se duerme.

## 2. Servidor en Render
1. En Render: **New → Blueprint** y elige el repositorio. Render lee `render.yaml` y crea el servicio `lol-draft-server` (Node, plan Free).
2. Te pedirá `CLIENT_ORIGIN` (por ahora `*`; lo afinas en el paso 4) y `MONGODB_URI` (la cadena de Atlas). Si el servicio ya existía, agrega `MONGODB_URI` en **Environment** y guarda.
3. Espera a que termine el deploy y copia la URL, p. ej. `https://lol-draft-server.onrender.com`.
4. Comprueba que responde: `https://lol-draft-server.onrender.com/health` → `{"ok":true,...}`.

## 3. Web en Vercel
1. En Vercel: **Add New → Project** e importa el mismo repositorio.
2. Deja **Root Directory** en la raíz del repo (`./`). `vercel.json` ya indica cómo instalar, compilar (`client/dist`) y redirigir las rutas `/r/...`.
3. En **Environment Variables** añade:
   - `VITE_SERVER_URL` = la URL de Render del paso 2 (sin `/` final).
4. **Deploy**. Copia la URL, p. ej. `https://lol-online-draft.vercel.app`.

## 4. Cerrar el acceso (recomendado)
En Render → servicio → **Environment**: pon `CLIENT_ORIGIN` = la URL de Vercel (sin `/` final) y guarda. Render reinicia el servidor y desde entonces solo acepta conexiones desde tu web.

## Uso
1. Un jugador abre la web de Vercel → **Crear sala** (elige nombre y lado).
2. Copia el enlace `…/r/ABC123` y se lo pasa al otro equipo.
3. El otro abre el enlace y entra automáticamente en el lado libre. Cualquier persona extra entra como espectador.

## Limitaciones del plan gratuito
- **Arranque en frío:** tras ~15 min sin uso Render duerme el servidor. La primera visita lo despierta (≈30–60 s); la web muestra "Despertando servidor…" y se conecta sola.
- Con `MONGODB_URI` configurado, las salas, el draft en curso y el historial se conservan aunque el servidor se duerma o se redespliegue. Sin él, todo vive en memoria y se pierde.
- Si un jugador cambia de dispositivo, puede volver con el mismo enlace desde el mismo navegador; desde otro dispositivo, entra como espectador y pulsa **"Jugar como este equipo"** (solo si ese lado está desconectado).
