// Avisa al flujo "Recibos de pago por WhatsApp" de cada PDF o foto que llega a los 4 grupos de recibos.
// Evolution solo permite un webhook por número, y es el de este flujo. Si algo falla aquí, el agente sigue igual.
const URL_RECIBOS = 'https://n8n.renewgroup.site/webhook/recibos-whatsapp';
const GRUPOS = ['120363040004120258@g.us', '120363403079699517@g.us', '120363218591509386@g.us', '120363403671780928@g.us'];
const { body, headers } = $input.first().json;
const mensajes = [].concat(body?.data?.messages || body?.data || []);
let avisados = 0;
for (const m of mensajes) {
  if (!GRUPOS.includes(m?.key?.remoteJid)) continue;
  const x = m.message || {};
  const doc = x.documentMessage || x.documentWithCaptionMessage?.message?.documentMessage;
  const archivo = doc || x.imageMessage;
  if (!archivo) continue;
  const datos = { mimetype: archivo.mimetype, fileName: archivo.fileName };
  await this.helpers.httpRequest({
    method: 'POST', url: URL_RECIBOS, headers: { 'x-agente-token': headers?.['x-agente-token'] || '' }, json: true, timeout: 15000,
    body: { key: m.key, messageTimestamp: m.messageTimestamp, message: doc ? { documentMessage: datos } : { imageMessage: datos } },
  });
  avisados++;
}
return avisados ? [{ json: { avisados } }] : [];
