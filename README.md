# LoL Online Draft

Draft de League of Legends en tiempo real entre dos equipos, cada uno desde su propio dispositivo. Un servidor valida cada acción y la transmite al instante a ambos.

## Orden del draft (22 pasos)
Cada equipo: **1 reserva (opcional) → 3 bans → 3 picks → 2 bans → 2 picks**, con turnos alternados. Blue empieza; Red abre la fase 2.

| Fase | Pasos |
|---|---|
| Reservas (opcionales) | 1 Blue · 2 Red |
| Bans 1 | 3 Blue · 4 Red · 5 Blue · 6 Red · 7 Blue · 8 Red |
| Picks 1 (1-2-2-1) | 9 Blue · 10-11 Red · 12-13 Blue · 14 Red |
| Bans 2 | 15 Red · 16 Blue · 17 Red · 18 Blue |
| Picks 2 (1-2-1) | 19 Red · 20-21 Blue · 22 Red |

## Series, historial y bloqueos
- Cada sala es una **serie**: el mismo enlace sirve para el Draft 1, 2, 3…
- Al terminar un draft se guarda en el **historial** (fecha, equipos, jugadores, picks, bans, reservas, acciones en orden y bloqueos generados). Se consulta en `/r/CODIGO/historial` (botón **Historial** en la sala).
- Los **10 picks** de un draft quedan **bloqueados** en el siguiente: nadie puede elegirlos, reservarlos ni banearlos. Los bans y las reservas no elegidas no bloquean.
- **Sorteo de equipos:** antes de empezar cada draft se escriben 10 jugadores y se reparten al azar 5 y 5.

## Reglas (validadas en el servidor)
- Solo el equipo en turno puede actuar, y solo con el tipo de acción del paso.
- **Reserva:** opcional. Solo el equipo que reservó puede elegir ese campeón; nadie puede banearlo. Si no lo elige, sigue reservado todo el draft.
- Un campeón baneado no se puede elegir; un campeón elegido no se puede volver a elegir ni banear.
- **RESET por votación:** un equipo propone y el draft solo se reinicia si el otro acepta (un draft reiniciado no se guarda).
- Los espectadores (tercera persona en la sala) solo miran.

## Ejecutar en local
```bash
npm install
npm run dev:server   # http://localhost:3001
npm run dev:client   # http://localhost:5173
npm test             # tests del motor y del servidor (Vitest + Socket.IO reales)
npm run build        # compila el cliente y revisa tipos del servidor
```
Para probar los dos equipos en el mismo ordenador usa dos navegadores distintos (o una ventana privada): cada navegador guarda su propio lugar en la sala.

## Estructura
```
shared/   motor del draft (orden, reglas, reducer) + contrato Socket.IO, usado por servidor y cliente
server/   Node + Socket.IO: salas, asientos con token, validación, presencia, historial (MongoDB o memoria)
client/   React + Vite: lobby, sala, panel de equipos, grilla de campeones (Data Dragon)
```

## Despliegue
Ver [DEPLOY.md](DEPLOY.md): servidor en Render, web en Vercel y base de datos en MongoDB Atlas (todo gratis).
