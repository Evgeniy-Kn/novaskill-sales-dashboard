import { workflow, node, trigger, sticky, ifElse, switchCase, expr } from '@n8n/workflow-sdk';

const tgCred = { telegramApi: { id: 'wy5gOXxMcQuelE9P', name: 'iloyou bot' } };
const gsCred = { googleApi: { id: 'JqFFPoDK0MWRQ0ih', name: 'Google Service Account Duke' } };
const docRef = { __rl: true, mode: 'id', value: '1ph_1a3mkD_XqzfEo0jKUPibgWWjv4GO3DZXJbhlqg88' };
const sheetRef = { __rl: true, mode: 'name', value: 'Задача 2' };
const chatIdExpr = expr("{{ $('Разобрать сообщение').first().json.chatId }}");
const replyOpts = { appendAttribution: false, parse_mode: 'HTML', reply_to_message_id: expr("{{ $('Разобрать сообщение').first().json.messageId }}") };
const typeRule = { caseSensitive: true, leftValue: '', typeValidation: 'strict' };

const tgTrigger = trigger({
  type: 'n8n-nodes-base.telegramTrigger',
  version: 1.5,
  config: {
    name: 'Сообщение в бот',
    parameters: { updates: ['message'] },
    credentials: tgCred,
    output: [{ update_id: 1, message: { message_id: 10, from: { id: 111, first_name: 'Иван', username: 'ivan' }, chat: { id: 111, type: 'private' }, date: 1766000000, text: 'мой email Test@Example.com' } }]
  }
});

const parseMsg = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Разобрать сообщение',
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: `// Тип сообщения: start | not_text | no_email | email
const m = $input.first().json.message || {};
const text = (m.text || m.caption || '').trim();
const from = m.from || {};
const found = text.match(/[a-z0-9._%+-]+@[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.[a-z]{2,}/gi) || [];
const emails = [...new Set(found.map(e => e.toLowerCase()))].slice(0, 10);
let type = 'no_email';
if (!text) type = 'not_text';
else if (/^\\/(start|help)\\b/i.test(text)) type = 'start';
else if (emails.length) type = 'email';
return [{ json: {
  type, emails,
  chatId: m.chat ? m.chat.id : '',
  messageId: m.message_id,
  userId: String(from.id || ''),
  username: from.username ? '@' + from.username : '',
  name: [from.first_name, from.last_name].filter(Boolean).join(' '),
} }];`
    },
    output: [{ type: 'email', emails: ['test@example.com'], chatId: 111, messageId: 10, userId: '111', username: '@ivan', name: 'Иван' }]
  }
});

const routeType = switchCase({
  version: 3.2,
  config: {
    name: 'Что прислали',
    parameters: {
      rules: {
        values: [
          { renameOutput: true, outputKey: '/start или /help', conditions: { options: typeRule, conditions: [{ leftValue: expr('{{ $json.type }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'start' }], combinator: 'and' } },
          { renameOutput: true, outputKey: 'Не текст', conditions: { options: typeRule, conditions: [{ leftValue: expr('{{ $json.type }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'not_text' }], combinator: 'and' } },
          { renameOutput: true, outputKey: 'Текст без email', conditions: { options: typeRule, conditions: [{ leftValue: expr('{{ $json.type }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'no_email' }], combinator: 'and' } },
          { renameOutput: true, outputKey: 'Есть email', conditions: { options: typeRule, conditions: [{ leftValue: expr('{{ $json.type }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'email' }], combinator: 'and' } }
        ]
      }
    },
    output: [{ type: 'email' }]
  }
});

const replyStart = node({
  type: 'n8n-nodes-base.telegram',
  version: 1.2,
  config: {
    name: 'Ответ: приветствие',
    parameters: {
      resource: 'message', operation: 'sendMessage', chatId: chatIdExpr,
      text: 'Привет! Я сохраняю email в Google-таблицу.\n\nПришлите адрес, например <code>name@example.com</code>. Можно несколько в одном сообщении — проверю каждый. Если адрес уже есть в таблице, я об этом скажу.',
      additionalFields: replyOpts
    },
    credentials: tgCred,
    output: [{ ok: true }]
  }
});

const replyNotText = node({
  type: 'n8n-nodes-base.telegram',
  version: 1.2,
  config: {
    name: 'Ответ: не текст',
    parameters: {
      resource: 'message', operation: 'sendMessage', chatId: chatIdExpr,
      text: 'Я понимаю только текст. Пришлите email сообщением, например <code>name@example.com</code>.',
      additionalFields: replyOpts
    },
    credentials: tgCred,
    output: [{ ok: true }]
  }
});

const replyNoEmail = node({
  type: 'n8n-nodes-base.telegram',
  version: 1.2,
  config: {
    name: 'Ответ: email не найден',
    parameters: {
      resource: 'message', operation: 'sendMessage', chatId: chatIdExpr,
      text: 'Не нашёл в сообщении email 🤔\nПришлите адрес в формате <code>name@example.com</code>.',
      additionalFields: replyOpts
    },
    credentials: tgCred,
    output: [{ ok: true }]
  }
});

const readSheet = node({
  type: 'n8n-nodes-base.googleSheets',
  version: 4.7,
  config: {
    name: 'Прочитать таблицу',
    executeOnce: true,
    alwaysOutputData: true,
    onError: 'continueErrorOutput',
    retryOnFail: true, maxTries: 3, waitBetweenTries: 2000,
    parameters: {
      resource: 'sheet', operation: 'read', authentication: 'serviceAccount',
      documentId: docRef, sheetName: sheetRef,
      options: { outputFormatting: { values: { general: 'FORMATTED_VALUE', date: 'FORMATTED_STRING' } } }
    },
    credentials: gsCred,
    output: [{ 'Дата': '16.12.2026 18:00', 'Email': 'old@example.com', 'Telegram': '@ivan', 'Имя': 'Иван', 'User ID': '111' }]
  }
});

const checkDup = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Сверить с таблицей',
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: `// Каждый email из сообщения → новый или уже есть (с датой первой записи)
const msg = $('Разобрать сообщение').first().json;
const seen = {};
for (const r of $input.all()) {
  const e = String(r.json['Email'] || '').trim().toLowerCase();
  if (e && !(e in seen)) seen[e] = r.json['Дата'] || '';
}
return msg.emails.map(email => ({ json: {
  email,
  isNew: !(email in seen),
  addedAt: seen[email] || '',
  userId: msg.userId, username: msg.username, name: msg.name,
} }));`
    },
    output: [{ email: 'test@example.com', isNew: true, addedAt: '', userId: '111', username: '@ivan', name: 'Иван' }]
  }
});

const isNew = ifElse({
  version: 2.2,
  config: {
    name: 'Новый email?',
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
        conditions: [{ leftValue: expr('{{ $json.isNew }}'), operator: { type: 'boolean', operation: 'true', singleValue: true } }],
        combinator: 'and'
      }
    },
    output: [{ email: 'test@example.com', isNew: true }]
  }
});

const appendRow = node({
  type: 'n8n-nodes-base.googleSheets',
  version: 4.7,
  config: {
    name: 'Добавить строку',
    onError: 'continueErrorOutput',
    retryOnFail: true, maxTries: 3, waitBetweenTries: 2000,
    parameters: {
      resource: 'sheet', operation: 'append', authentication: 'serviceAccount',
      documentId: docRef, sheetName: sheetRef,
      columns: {
        mappingMode: 'defineBelow',
        value: {
          'Дата': expr("{{ $now.setZone('Europe/Moscow').toFormat('dd.MM.yyyy HH:mm') }}"),
          'Email': expr('{{ $json.email }}'),
          'Telegram': expr('{{ $json.username }}'),
          'Имя': expr('{{ $json.name }}'),
          'User ID': expr('{{ $json.userId }}')
        },
        schema: [
          { id: 'Дата', displayName: 'Дата', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'Email', displayName: 'Email', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'Telegram', displayName: 'Telegram', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'Имя', displayName: 'Имя', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'User ID', displayName: 'User ID', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true }
        ]
      },
      options: { cellFormat: 'RAW' }
    },
    credentials: gsCred,
    output: [{ 'Дата': '16.12.2026 18:00', 'Email': 'test@example.com' }]
  }
});

const replySaved = node({
  type: 'n8n-nodes-base.telegram',
  version: 1.2,
  config: {
    name: 'Ответ: записал',
    parameters: {
      resource: 'message', operation: 'sendMessage', chatId: chatIdExpr,
      text: expr("Записал <code>{{ $('Сверить с таблицей').item.json.email }}</code> в таблицу ✅"),
      additionalFields: replyOpts
    },
    credentials: tgCred,
    output: [{ ok: true }]
  }
});

const replyDup = node({
  type: 'n8n-nodes-base.telegram',
  version: 1.2,
  config: {
    name: 'Ответ: уже есть',
    parameters: {
      resource: 'message', operation: 'sendMessage', chatId: chatIdExpr,
      text: expr('<code>{{ $json.email }}</code> уже есть в таблице{{ $json.addedAt ? " (добавлен " + $json.addedAt + ")" : "" }} — второй раз не записываю.'),
      additionalFields: replyOpts
    },
    credentials: tgCred,
    output: [{ ok: true }]
  }
});

const replyError = node({
  type: 'n8n-nodes-base.telegram',
  version: 1.2,
  config: {
    name: 'Ответ: ошибка таблицы',
    executeOnce: true,
    parameters: {
      resource: 'message', operation: 'sendMessage', chatId: chatIdExpr,
      text: 'Не получилось записать в таблицу — попробуйте ещё раз через минуту.',
      additionalFields: replyOpts
    },
    credentials: tgCred,
    output: [{ ok: true }]
  }
});

const note = sticky('## Бот @iloyou → лист «Задача 2»\nИщет email в тексте или подписи, приводит к нижнему регистру, проверяет дубли по колонке Email и отвечает в чат. Колонки листа: Дата | Email | Telegram | Имя | User ID.', [parseMsg, routeType], { color: 4 });

export default workflow('iloyou-email-bot', 'Тестовое · Бот email → Google Sheets')
  .add(tgTrigger)
  .to(parseMsg)
  .to(routeType
    .onCase(0, replyStart)
    .onCase(1, replyNotText)
    .onCase(2, replyNoEmail)
    .onCase(3, readSheet
      .to(checkDup)
      .to(isNew
        .onTrue(appendRow.to(replySaved))
        .onFalse(replyDup))))
  .add(readSheet.onError(replyError))
  .add(appendRow.onError(replyError))
  .add(note);
