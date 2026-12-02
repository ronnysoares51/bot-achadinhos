import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('Status salva o grupo de origem e pausa sem mudar o clone de ofertas', async (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'achadinhos-status-'));
  process.env.PASTA_DADOS = pasta;
  process.env.PAINEL_PORTA = '0';
  process.env.PAINEL_SENHA = 'teste-status';
  process.env.TELEGRAM_MONITORAR = '-100101';
  process.env.STATUS_TELEGRAM_ATIVO = 'false';
  const { iniciarPainelWeb } = await import('../src/painel.js');
  const { config, lerConfigSalva } = await import('../src/config.js');
  const { registrarChatTelegram } = await import('../src/telegramChats.js');
  registrarChatTelegram({ type: 'supergroup', id: -100202, title: 'Fotos & Ofertas' });
  registrarChatTelegram({ type: 'channel', id: -100303, title: 'Canal de saída' });

  const servidor = iniciarPainelWeb();
  t.after(async () => {
    await new Promise((resolve, reject) => servidor.close((erro) => erro ? reject(erro) : resolve()));
    fs.rmSync(pasta, { recursive: true, force: true });
  });
  if (!servidor.listening) await once(servidor, 'listening');
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const anonimo = await fetch(base + '/status-telegram', { method: 'POST', body: 'ativo=true' });
  assert.match(await anonimo.text(), /Senha do painel/);
  assert.deepEqual(lerConfigSalva(), {});

  const login = await fetch(base + '/login', {
    method: 'POST', body: new URLSearchParams({ senha: 'teste-status' }), redirect: 'manual',
  });
  const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
  const inicio = await (await fetch(base, { headers })).text();
  assert.match(inicio, /href="\/status-telegram"/);
  const pagina = await (await fetch(base + '/status-telegram', { headers })).text();
  assert.match(pagina, /Fotos &amp; Ofertas/);
  assert.doesNotMatch(pagina, /Canal de saída/);

  const salvar = (body) => fetch(base + '/status-telegram', {
    method: 'POST', headers, body: new URLSearchParams(body), redirect: 'manual',
  });
  const dados = { grupo: '-100202', contatos: '+55 (11) 99999-9999' };
  assert.equal((await salvar({ ...dados, grupo: '-100303', ativo: 'true' })).status, 400);
  assert.equal((await salvar({ ...dados, contatos: 'abc', ativo: 'true' })).status, 400);
  assert.equal((await salvar({ ...dados, ativo: 'true' })).status, 303);
  assert.deepEqual(config.statusTelegram, {
    ativo: true, grupo: '-100202', contatos: ['5511999999999'],
  });
  assert.equal((await salvar(dados)).status, 303);
  assert.equal(config.statusTelegram.ativo, false);
  assert.equal(lerConfigSalva().STATUS_TELEGRAM_ATIVO, 'false');
  assert.deepEqual(config.clone.gruposTelegram, ['-100101']);
});
