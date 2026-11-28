# Regresión logística

Web para estimar cancelación de servicios de telefonía e internet con los parámetros del modelo original de scikit-learn y sus preprocesadores. Los seis `.joblib` se conservan en el repositorio.

## Uso

1. Completa Cliente, Servicios y Facturación, o pulsa **Al azar**.
2. Todo campo editado a mano queda protegido y marcado con un candado. **Al azar** puede volver a cambiar los campos automáticos, pero nunca los manuales.
3. **Limpiar todo** vacía los campos, libera las protecciones y borra la predicción.
4. Pulsa **Calcular predicción**. El total acumulado es opcional y se imputa si no está disponible.
5. El selector **Español / English** cambia el idioma sin borrar valores, protecciones ni resultados. En inglés, los campos muestran los nombres originales del dataset y las opciones conservan sus valores originales.

Los perfiles aleatorios son ficticios. El generador mantiene coherencia entre teléfono, líneas e internet y conserva los valores manuales incluso si son cero. Si los valores manuales se contradicen, muestra el problema y no los sustituye.

## Importar en Vercel

1. En Vercel, selecciona **Add New → Project** e importa este repositorio.
2. Usa la raíz del repositorio como **Root Directory**.
3. Selecciona **Other** como framework si se pregunta. `vercel.json` configura el build `npm run build` y la carpeta `dist`.
4. Despliega. No se requieren variables de entorno ni claves de API.

El proyecto combina archivos estáticos con la función Python `POST /api/predict`. Necesita un despliegue completo de Vercel, no GitHub Pages ni una subida aislada de `dist`. Python se fija en 3.12. Vercel instala únicamente NumPy y ejecuta la exportación numérica del modelo en el servidor. La instalación principal utiliza npm; no compila pandas ni scikit-learn.

No se ha desplegado automáticamente en Vercel. La primera solicitud puede tardar más por la carga inicial de las librerías.

## Modelo original

Los seis archivos originales se conservan en `artifacts/`. No se ha reentrenado ni calibrado el modelo. `scripts/export_model.py` extrae sus parámetros aprendidos a `artifacts/model_runtime.json`. La función web reproduce el escalamiento, la imputación KNN, el OneHotEncoder y la regresión logística con NumPy, evitando empaquetar pandas, SciPy y scikit-learn.

La versión original que carga los `.joblib` está en `reference/predict_joblib.py`. Las pruebas comparan la exportación con esa implementación, incluidas entradas con importes faltantes. Los archivos de referencia y los `.joblib` se excluyen del despliegue para reducir su tamaño; permanecen en GitHub. Las huellas SHA-256 de los seis archivos originales están registradas en la exportación.

La inferencia reproduce el notebook:

1. Seleccionar las 19 columnas originales.
2. Convertir importes a números, conservando los faltantes.
3. Aplicar `StandardScaler` y después `KNNImputer` a las tres columnas numéricas.
4. Aplicar `OneHotEncoder` a las categorías.
5. Restaurar el orden de las 30 columnas del modelo.
6. Calcular la función logística y decodificar la clase con las etiquetas originales.

No se usa `fit`, `fit_transform` ni balanceo durante una predicción. La exportación y las pruebas de referencia usan scikit-learn **1.6.1**, la versión serializada; el servidor no necesita instalarlo. El cliente de referencia del notebook devuelve `0.912706813822333`, que se presenta como **91,3 %** y clase **Cancela**. Es la estimación del modelo, no una garantía individual.

## Desarrollo local

```bash
python -m venv .venv
# Windows:
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python dev.py
# macOS / Linux:
# .venv/bin/python -m pip install -r requirements.txt
# .venv/bin/python dev.py
```

Abre `http://127.0.0.1:8765`. Para otro puerto: `python dev.py --port 8766`.

## Verificación

```bash
node --test tests/random.test.mjs
python -m unittest discover -s tests -p test_prediction.py -v
```

Las pruebas HTTP (`test_prediction.py`) necesitan el servidor local activo. `TEST_BASE_URL` permite indicar otro puerto.

Para exportar de nuevo los parámetros o ejecutar las pruebas de equivalencia:

```bash
python -m pip install -r requirements-reference.txt
python scripts/export_model.py
python -m unittest discover -s tests -p test_equivalence.py -v
```

Estas dependencias de referencia no se instalan en Vercel. `CHURN_REFERENCE_CSV` permite comparar también un CSV original completo, sin subirlo al repositorio. La comparación numérica utiliza tolerancia de 1e-12 y exige las mismas clases.

Se verifican la predicción de referencia del Colab, la imputación de importes ausentes, la validación de entradas, la coherencia de servicios, la protección de los archivos del modelo, 2.000 perfiles aleatorios y la conservación de los valores manuales.

## Datos y archivos

El formulario no envía nombres ni identificadores. La aplicación no guarda perfiles ni cuerpos de solicitudes. Las entradas se validan en el servidor y los errores no exponen trazas al usuario. El frontend está en `public/`. Los `.joblib` y la exportación numérica están fuera de esa carpeta y de `dist`; no se sirven como archivos públicos.

El notebook y el CSV de entrenamiento no se incluyen en este repositorio. El imputador serializado conserva las observaciones numéricas que necesita para buscar vecinos.
