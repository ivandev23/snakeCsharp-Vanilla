# Guía de Despliegue (Render + Neon)

## Pendiente al desplegar en Render
Cuando subas el proyecto a Render (usando `Dockerfile` o `render.yaml`), recuerda agregar la variable de entorno secreta en el panel de Render (**Environment → Add Environment Variable**):

- **Key:** `DATABASE_URL`
- **Value:** la cadena de conexión **pooled** (`-pooler`) de tu proyecto **Neon** (`culebrita-db`, ID `spring-water-05992448`), que ya tienes guardada en tu archivo local `.env` (ignorado por Git).

## Notas importantes
- **En local:** `Culebrita.Web/Program.cs` lee automáticamente el archivo `.env` en la raíz del proyecto, así que el ranking se conecta directo a Neon al ejecutar `dotnet run --project Culebrita.Web`.
- **Esquema SQL:** La tabla `jugadores_ranking` e índice están definidos en `Culebrita.Web/Data/schema.sql` (y `RankingService` también asegura su creación si se usa una rama nueva).
- **Docker:** El archivo `.env` está excluido en `.dockerignore` para no empaquetar credenciales dentro de la imagen.
