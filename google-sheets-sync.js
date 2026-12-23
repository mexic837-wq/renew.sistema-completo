const { google } = require('googleapis');
const path = require('path');
const fs = require('fs');
const os = require('os');

const SHEET_ID = '18fw_U53uO4HSZB1bzyC9re8Y9QsQztc4YYWA5Ri4RS4';
const RANGE = 'LISTA UNIFICADA!A1:O1000'; // Assuming data doesn't exceed 1000 rows

// "c-a04 " y "C-A04" son el mismo código
const normCodigo = (c) => String(c ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
const normNombre = (n) => String(n ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9+]/gi, '').toUpperCase();

// El orden de los códigos en el Excel se guarda en un archivo del servidor (la tabla no tiene dónde ponerlo)
const ORDEN_FILE = process.env.ORDEN_EXCEL_PATH || path.join(os.homedir(), '.renew-orden-excel.json');
let ordenCodigos = {};
try { ordenCodigos = JSON.parse(fs.readFileSync(ORDEN_FILE, 'utf8')) || {}; } catch (e) { /* aún no se ha sincronizado */ }
const ordenExcel = (codigo) => ordenCodigos[normCodigo(codigo)] || 0;

// Una sincronización a la vez: si ya hay una en marcha se espera esa misma
let enMarcha = null;
function syncPreciosFromSheets(supabase) {
    enMarcha ??= sincronizar(supabase).finally(() => { enMarcha = null; });
    return enMarcha;
}

async function sincronizar(supabase) {
    try {
        console.log('[GoogleSheets Sync] Iniciando sincronización...');
        const auth = new google.auth.GoogleAuth({
            keyFile: path.join(__dirname, 'credenciales-calendario.json'),
            scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly']
        });

        const sheets = google.sheets({ version: 'v4', auth });
        const res = await sheets.spreadsheets.values.get({
            spreadsheetId: SHEET_ID,
            range: RANGE
        });

        const rows = res.data.values;
        if (!rows || rows.length === 0) {
            console.log('[GoogleSheets Sync] No se encontraron datos en la hoja.');
            return { success: false, error: 'No data found' };
        }

        // Estructura de columnas en LISTA UNIFICADA:
        // A: CODIGO (index 0)
        // B: PRODUCTO (index 1)
        // C: MEDIDA (index 2)
        // D: BOTON (index 3)
        // E: COLOR (index 4)
        // F: OFICINA (index 5)
        // G: ANALISTA (index 6)
        // H: VENDEDOR (index 7)
        // I: JUNIOR (index 8)
        // J: INICIANTE (index 9)
        // K: NOVATO (index 10)
        // L: DEALER (index 11)
        // M: PRECIO MIN (index 12)
        // N: PRECIO MAX (index 13)

        const productsToUpsert = [];
        const sinCodigo = [];
        let currentCategory = 'GENERAL';

        // La data real empieza después de los encabezados (fila 4 en Excel = index 3)
        for (let i = 3; i < rows.length; i++) {
            const row = rows[i];
            if (!row || row.length === 0) continue;

            const codigo = String(row[0] ?? '').replace(/\s+/g, ' ').trim();
            
            // Detectar si es una fila de categoría (ej: "LÍNEA RENEW ECONÓMICA")
            // Ahora CODIGO es row[0], PRODUCTO es row[1], OFICINA es row[5]
            if (codigo && !row[1] && !row[5]) {
                currentCategory = codigo;
                continue;
            }

            if (!codigo && row[1] && row[5]) sinCodigo.push(`Fila ${i + 1}: ${String(row[1]).trim()}`);
            if (!codigo || !row[1]) continue; // Si no hay código o producto, ignorar

            const parsePrice = (val) => {
                if (!val) return 0;
                if (typeof val === 'number') return val;
                const cleaned = val.toString().replace(/[$,]/g, '').trim();
                const num = parseFloat(cleaned);
                return isNaN(num) ? 0 : num;
            };

            const precioDealer = parsePrice(row[11]);

            const producto = {
                codigo: codigo,
                nombre: row[1] ? row[1].trim() : '',
                medida: row[2] ? row[2].trim() : '',
                boton: row[3] ? row[3].trim() : '',
                color: row[4] ? row[4].trim() : '',
                precio_oficina: parsePrice(row[5]),
                precio_analista: parsePrice(row[6]),
                precio_vendedor: parsePrice(row[7]),
                precio_junior: parsePrice(row[8]),
                precio_iniciante: parsePrice(row[9]),
                precio_subvende: parsePrice(row[10]),
                precio_dealer: precioDealer,
                solo_equipo_grande: precioDealer,
                precio_minimo: parsePrice(row[12]),
                precio_maximo: parsePrice(row[13]),
                categoria: currentCategory,
                sede: 'todas',
                es_activo: true,
                precio_full: 0 // Placeholder
            };

            productsToUpsert.push(producto);
        }

        // Deduplicar por código (tomando el último encontrado si hay duplicados, ej. filas ocultas)
        const uniqueProducts = {};
        const repetidos = new Set();
        productsToUpsert.forEach(p => {
            const k = normCodigo(p.codigo);
            if (uniqueProducts[k]) repetidos.add(k);
            uniqueProducts[k] = p;
        });
        const finalUniqueProductsToUpsert = Object.values(uniqueProducts);

        console.log(`[GoogleSheets Sync] Se parsearon ${finalUniqueProductsToUpsert.length} productos únicos (de ${productsToUpsert.length} filas leídas).`);

        if (finalUniqueProductsToUpsert.length > 0) {
            const { data: existingProducts, error: fetchErr } = await supabase
                .from('water_productos')
                .select('id, codigo, nombre, foto_url, es_activo');

            if (fetchErr) {
                console.error('[GoogleSheets Sync] Error fetching existing products:', fetchErr);
                return { success: false, error: fetchErr.message };
            }

            const codeToIdMap = {};
            const codeToFotoMap = {};
            if (existingProducts) {
                existingProducts.forEach(p => {
                    if (p.codigo) {
                        const k = normCodigo(p.codigo);
                        if (codeToIdMap[k] && p.es_activo === false) return; // manda el que está a la vista
                        codeToIdMap[k] = p.id;
                        if (p.foto_url) codeToFotoMap[k] = p.foto_url;
                    }
                });
            }

            // Le cambiaron el código en el Excel: mismo nombre y su código anterior ya no está → es el mismo producto
            const veces = {};
            finalUniqueProductsToUpsert.forEach(p => { const n = normNombre(p.nombre); veces[n] = (veces[n] || 0) + 1; });
            const anterior = (p) => {
                const n = normNombre(p.nombre);
                if (!n || veces[n] > 1) return null;
                const c = (existingProducts || []).filter(e => e.es_activo !== false && !String(e.id).startsWith('prec_') && normNombre(e.nombre) === n && !uniqueProducts[normCodigo(e.codigo)]);
                return c.length === 1 ? c[0] : null;
            };
            const renombrados = [];
            const nuevoOrden = {};

            const finalPayload = finalUniqueProductsToUpsert.map((p, i) => {
                const k = normCodigo(p.codigo);
                nuevoOrden[k] = i + 1; // mismo orden que el Excel
                const antes = codeToIdMap[k] ? null : anterior(p);
                if (codeToIdMap[k]) {
                    p.id = codeToIdMap[k]; // Actualiza el existente
                    if (codeToFotoMap[k]) p.foto_url = codeToFotoMap[k];
                } else if (antes) {
                    p.id = antes.id;
                    if (antes.foto_url) p.foto_url = antes.foto_url;
                    renombrados.push(`${antes.codigo || 'S/C'} → ${p.codigo} ${p.nombre}`);
                } else {
                    p.id = 'wp_' + Date.now() + '_' + Math.floor(Math.random() * 10000); // Nuevo
                }
                return p;
            });

            let filas = finalPayload;
            let { error: upsertErr } = await supabase.from('water_productos').upsert(filas, { onConflict: 'id' });

            // Si la tabla aún no tiene precio_dealer se guarda sin ella (queda solo_equipo_grande como respaldo)
            if (upsertErr?.message?.includes('precio_dealer')) {
                filas = filas.map(({ precio_dealer, ...rest }) => rest);
                ({ error: upsertErr } = await supabase.from('water_productos').upsert(filas, { onConflict: 'id' }));
            }

            if (upsertErr) {
                console.error('[GoogleSheets Sync] Error upserting to Supabase:', upsertErr);
                return { success: false, error: upsertErr.message };
            }

            ordenCodigos = nuevoOrden;
            fs.writeFile(ORDEN_FILE, JSON.stringify(nuevoOrden), (e) => { if (e) console.error('[GoogleSheets Sync] No se pudo guardar el orden:', e.message); });

            // Cleanup de productos duplicados creados por el bug anterior (id: prec_...)
            await supabase.from('water_productos').delete().like('id', 'prec_%');

            // Los que ya no están en el Excel dejan de salir en la lista, el catálogo y el inventario.
            // Solo se ocultan: no se borra nada ni se toca el stock, y si vuelven al Excel vuelven a salir.
            const enExcel = new Set(finalPayload.map(p => p.id));
            const sobran = (existingProducts || []).filter(p => !enExcel.has(p.id) && p.es_activo !== false && !String(p.id).startsWith('prec_'));
            const quitados = sobran.filter(p => esDelExcel(p.id));
            const manuales = sobran.filter(p => !esDelExcel(p.id)); // agregados a mano: se respetan y se avisan
            const ocultos = [];
            if (quitados.length > finalPayload.length) {
                // El Excel llegó casi vacío: mejor no ocultar la lista entera por una lectura mala
                console.warn(`[GoogleSheets Sync] Faltan ${quitados.length} productos en el Excel; no se oculta ninguno por seguridad.`);
            } else if (quitados.length) {
                const { error: ocErr } = await supabase.from('water_productos').update({ es_activo: false }).in('id', quitados.map(p => p.id));
                if (ocErr) console.error('[GoogleSheets Sync] No se pudieron ocultar los que ya no están:', ocErr.message);
                else ocultos.push(...quitados);
            }

            console.log(`[GoogleSheets Sync] ¡Sincronización completada con éxito! Ocultos: ${ocultos.length}. A mano: ${manuales.length}.`);
            const nombre = (p) => `${p.codigo || 'S/C'} ${p.nombre || ''}`.trim();
            return { success: true, count: finalPayload.length, ocultos: ocultos.map(nombre), manuales: manuales.map(nombre), renombrados, repetidos: [...repetidos], sinCodigo };
        } else {
            return { success: true, count: 0, message: 'No valid products found' };
        }

    } catch (err) {
        console.error('[GoogleSheets Sync] Excepción:', err);
        return { success: false, error: err.message };
    }
}

// Productos que salieron del Excel (los agregados a mano en Renew OS llevan otro tipo de id)
const esDelExcel = (id) => /^wp_(v2_.+|\d+_\d{1,4})$/.test(String(id));

module.exports = { ordenExcel, syncPreciosFromSheets };
