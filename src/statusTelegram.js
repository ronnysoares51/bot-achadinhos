import { config } from './config.js';
import { chamar } from './destinos/telegram.js';
import { publicarStatusWhatsApp } from './destinos/whatsapp.js';

const origem = process.env.STATUS_TELEGRAM_GRUPO?.trim();
const destinatarios = (process.env.STATUS_WHATSAPP_CONTATOS || '').split(',')
  .map((numero) => numero.trim().replace(/^\+/, ''))
  .filter((numero) => /^[1-9]\d{7,14}$/.test(numero))
  .map((numero) => `${numero}@s.whatsapp.net`);
const limiteFoto = 5 * 1024 * 1024;

let fila = Promise.resolve();

async function baixarFoto(foto) {
  if (foto.file_size > limiteFoto) throw new Error('Foto acima do limite de 5 MB.');
  const arquivo = await chamar('getFile', { file_id: foto.file_id });
  if (!arquivo?.file_path || arquivo.file_size > limiteFoto) {
    throw new Error('Foto indisponível ou acima do limite de 5 MB.');
  }
  const caminho = arquivo.file_path.split('/').map(encodeURIComponent).join('/');
  // Erros de rede podem conter a URL com o token. Registre apenas a falha genérica.
  const resposta = await fetch(`https://api.telegram.org/file/bot${config.telegram.token}/${caminho}`, {
    redirect: 'error', signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  if (!resposta?.ok) throw new Error('Falha ao baixar a foto do Telegram.');
  const dados = Buffer.from(await resposta.arrayBuffer().catch(() => {
    throw new Error('Falha ao ler a foto do Telegram.');
  }));
  if (!dados.length || dados.length > limiteFoto) throw new Error('Foto vazia ou acima do limite de 5 MB.');
  return dados;
}

export function encaminharParaStatus(mensagem) {
  const chat = mensagem.chat;
  if (!origem || !destinatarios.length || String(chat?.id) !== origem ||
      !['group', 'supergroup'].includes(chat?.type) ||
      mensagem.has_protected_content || chat.has_protected_content) return;

  const foto = mensagem.photo?.at(-1);
  const texto = (foto ? mensagem.caption : mensagem.text)?.trim() || '';
  if (!foto && (!texto || texto.startsWith('/'))) return;

  fila = fila.then(async () => {
    const imagem = foto ? await baixarFoto(foto) : undefined;
    await publicarStatusWhatsApp({ imagem, texto, destinatarios });
  }).catch((erro) => {
    console.error('[status-telegram] Falha ao publicar a mensagem', mensagem.message_id, erro.name);
  });
  return fila;
}
