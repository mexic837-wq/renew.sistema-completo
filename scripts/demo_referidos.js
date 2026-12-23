// Demo local con datos inventados (sin Supabase ni WhatsApp): node scripts/demo_referidos.js → http://localhost:3055/referidos.html
// Cualquier teléfono sirve; el código sale en esta consola. Pedro: 813 555 1000. Pases del personal en las pruebas: "u1" (vendedor) y "u2" (CEO).
const { montar } = require('./referidos_prueba.js');
const DIA = 864e5, hace = (d) => new Date(Date.now() - d * DIA).toISOString();
const NOMBRES = ['María López', 'Carlos Ruiz', 'Daniela Mora', 'José Herrera', 'Lucía Santos', 'Andrés Vega', 'Paola Núñez', 'Miguel Torres', 'Elena Castro'];

function datos(ganados = 5) {
    const fila = (n, i) => ({ id: 'ref' + i, referidor_id: 'r1', nombre: n, telefono: '813555' + (3000 + i), direccion: `${i + 1} Oak Ave, Tampa, FL 33610`, estado: i < ganados ? (i < ganados - 1 ? 'Premio ganado' : 'Instalado') : i === ganados ? 'En proceso' : 'Registrado', vendedor_id: 'u1', vendedor_nombre: 'Luis Pérez', created_at: hace(90 - i * 9), vence_en: hace(-275), cliente_id: i <= ganados ? 'c' + i : null });
    const monto = (i) => (i === 1 ? 200 : i < 5 ? 500 : i < 9 ? 700 : 1000);
    return {
        referidores: [{ id: 'r1', nombre: 'Pedro Gómez', telefono: '8135551000', direccion: '100 Main St, Tampa, FL 33602', codigo: 'PEDRO77', vendedor_id: 'u1', vendedor_nombre: 'Luis Pérez', idioma: 'es', created_at: hace(100) },
            { id: 'r2', nombre: 'Rosa Díaz', telefono: '8135551001', direccion: '9 Pine Rd, Tampa', codigo: 'R4SAD22', vendedor_id: 'u1', vendedor_nombre: 'Luis Pérez', idioma: 'es', created_at: hace(20) }],
        referidos: [...NOMBRES.slice(0, ganados + 2).map(fila), { id: 'x1', referidor_id: 'r2', nombre: 'Jorge Peña', telefono: '8135556000', direccion: '7 Elm St, Tampa', estado: 'No cuenta', motivo: 'Ya era cliente o prospecto de Renew', vendedor_id: 'u1', vendedor_nombre: 'Luis Pérez', created_at: hace(3), vence_en: hace(-360) }],
        referidos_premios: NOMBRES.slice(0, ganados).map((n, i) => ({ id: 'pr' + i, referido_id: 'ref' + i, referidor_id: 'r1', proyecto_id: 'p' + i, numero: i + 1, equipo: i === 1 ? 'osmosis' : 'sistema', monto_sistema: monto(i === 1 ? 0 : i), monto_osmosis: 200, monto: monto(i), venta: 6500 + i * 400, opcion: i < ganados - 1 ? 'dinero' : null, opcion_nombre: 'Dinero', estado: i < ganados - 2 ? 'Pagado' : i < ganados - 1 ? 'Aprobado' : 'Por aprobar', created_at: hace(60 - i * 8) })),
        referidos_config: [{ id: 'general', datos: { opciones: { especial: { activo: true, nombre: 'TV de 65 pulgadas', nombre_en: '65-inch TV', descripcion: 'Premio especial de este mes', descripcion_en: 'This month\'s special reward', foto: '', desde: 1 } } } }],
    };
}
if (require.main === module) {
    const e = montar({ db: datos(Number(process.env.GANADOS || 5)), estatico: true });
    const push = e.whatsapp.push.bind(e.whatsapp);
    e.whatsapp.push = (m) => { console.log(`[WhatsApp a ${m.whatsapp}] ${m.texto.replace(/\n+/g, ' / ')}`); return push(m); };
    e.app.listen(process.env.PORT || 3055, () => console.log('Demo en http://localhost:' + (process.env.PORT || 3055) + '/referidos.html'));
}
module.exports = { datos };
