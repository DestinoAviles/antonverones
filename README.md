# Galería Antón Veronés

Catálogo web interactivo con las **39 pinturas al óleo**, el retrato del autor y el listado oficial de precios extraídos de `anton-verones-obras.pdf` y `Listado de Precios.pdf`.

- **Exposición permanente:** Restaurante El Nogal, Calle San Francisco, Avilés (Asturias)
- **Contacto directo:** 673 78 49 33

## Estructura del proyecto

- `index.html` — Estructura principal de la aplicación
- `styles.css` — Diseño editorial adaptable (móvil, tableta y escritorio) e impresión
- `data.js` — Datos oficiales de las 39 obras, biografía y preguntas desplegables
- `app.js` — Filtros, desplegables, vistas, visor ampliado con simulador de pared, selección y CSV
- `vercel.json` — Configuración estática para Vercel (sin paso de compilación)
- `images/` — 40 imágenes JPG (`anton-verones-retrato.jpg` y `obra-01.jpg` … `obra-39.jpg`)

## Cómo publicar en Vercel (`destino-aviles-projects`)

### Opción 1: Vercel CLI (más rápida)
Dentro de esta carpeta descomprimida:

```bash
npx vercel --prod --scope destino-aviles-projects
```

(Es un sitio estático puro: no requiere `npm install` ni comando de compilación.)

### Opción 2: Desde GitHub y Vercel Web
1. Crea un repositorio en GitHub y sube todos los archivos de esta carpeta.
2. Entra en https://vercel.com/new y selecciona el equipo **Destino Aviles' projects**.
3. Importa el repositorio con *Framework Preset: Other* (sin *Build Command* ni *Output Directory*).
4. Pulsa **Deploy**.
