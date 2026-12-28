# Calendario de tareas

PWA en React para apuntar tareas en un calendario.

- Cada tarea tiene una fecha límite y, si quieres, una hora. Sin hora, vence al final del día.
- Estados:
  - **Pendiente**: todavía estás a tiempo.
  - **Completada**: la has marcado como hecha.
  - **Incompleta**: pasó la fecha límite sin completarla. Para recuperarla, edítala y cambia la fecha.
- Los datos se guardan en el propio dispositivo (`localStorage`) y la app funciona sin conexión.

## Desarrollo

```bash
npm install
npm run dev      # servidor local
npm run build    # compila en dist/
npm run icons    # regenera los iconos de public/icons
```

## Instalar en el iPhone

1. Cada push a `main` se publica solo en GitHub Pages (`.github/workflows/deploy.yml`).
2. Abre la URL de Pages en **Safari**.
3. Pulsa **Compartir → Añadir a pantalla de inicio**.
