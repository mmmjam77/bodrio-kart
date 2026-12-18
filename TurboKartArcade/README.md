# TurboKart Arcade (Android)

Prototipo jugable offline de carreras arcade estilo Mario Kart para Android, construido con **HTML5 Canvas 2D + Web Audio API** dentro de un contenedor nativo ligero en **Kotlin/Gradle** (orientación horizontal, pantalla completa, sin dependencias ni assets externos).

## Características incluidas
- **Física arcade**: aceleración, frenado/reversa, dirección, rebote suave en paredes, reducción de velocidad fuera de pista y reubicación automática en el último waypoint válido.
- **Derrape con 3 niveles de Mini-Turbo**: azul → naranja → arcoíris al soltar.
- **Circuito cerrado**: curvas variadas, pianos, paneles de turbo, checkpoints en orden y carrera de 3 vueltas.
- **4 ítems + cajas reaparecibles**: Turbo (`🍄`), Caparazón verde recto (`🐢`), Caparazón rojo teledirigido (`🎯`) y Escudo temporal (`🛡️`).
- **5 rivales con IA**: seguimiento por waypoints, líneas de carrera variadas, uso de ítems y goma elástica suave (*rubber-banding*).
- **Controles táctiles multitouch + PC**: izquierda/derecha, gas/freno (con opción de **Auto-Acelerar**), deriva, usar ítem, pausa y silencio. En PC: `Flechas`/`WASD`, `Shift` (deriva), `Espacio`/`E` (ítem), `P`/`Esc` (pausa).

## Cómo compilar el APK en GitHub Actions

1. **Crea un repositorio nuevo** en GitHub (público o privado), por ejemplo `TurboKartArcade`.
2. **Descomprime este archivo `.zip`** en tu computadora.
3. **Sube todos los archivos y carpetas** (incluyendo la carpeta oculta `.github/workflows/build-apk.yml`) a la raíz de la rama `main`:
   - Con Git desde la terminal dentro de la carpeta descomprimida:
     ```bash
     git init
     git branch -M main
     git add .
     git commit -m "Initial commit: TurboKart Arcade"
     git remote add origin https://github.com/TU_USUARIO/TurboKartArcade.git
     git push -u origin main
     ```
   - Nota: si subes archivos desde la interfaz web de GitHub, asegúrate de activar archivos ocultos para incluir `.github/workflows/build-apk.yml`.
4. **Espera a que termine el Action**:
   - Ve a la pestaña **Actions** de tu repositorio.
   - Verás ejecutándose automáticamente **Build Android Debug APK** (también puedes lanzarlo manualmente con **Run workflow**).
5. **Descarga e instala el APK**:
   - Abre la ejecución finalizada en verde.
   - En la sección **Artifacts**, descarga `TurboKartArcade-debug-apk`.
   - Descomprime el artefacto para obtener `app-debug.apk` e instálalo en tu celular Android (activando *"Instalar apps de origen desconocido"* si el sistema lo pide).
