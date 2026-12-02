import { config } from './config.js';
import { chamar } from './destinos/telegram.js';
import { publicarStatusWhatsApp } from './destinos/whatsapp.js';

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
  const ajuste = config.statusTelegram;
  const chat = mensagem.chat;
  if (!ajuste.ativo || !ajuste.grupo || !ajuste.contatos.length ||
      String(chat?.id) !== ajuste.grupo || !['group', 'supergroup'].includes(chat?.type) ||
      mensagem.has_protected_content || chat.has_protected_content) return;

  const foto = mensagem.photo?.at(-1);
  if (!foto) return;

  fila = fila.then(async () => {
    if (config.statusTelegram !== ajuste) return;
    const imagem = await baixarFoto(foto);
    if (config.statusTelegram !== ajuste) return;
    const destinatarios = ajuste.contatos.map((numero) => `${numero}@s.whatsapp.net`);
    await publicarStatusWhatsApp({ imagem, texto: mensagem.caption || '', destinatarios });
  }).catch((erro) => {
    console.error('[status-telegram] Falha ao publicar a foto', mensagem.message_id, erro.name);
  });
  return fila;
}
