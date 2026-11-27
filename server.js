import express from 'express';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 10000;
const API_KEY = process.env.DEEPSEEK_API_KEY;

app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use('/api/', rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: true, legacyHeaders: false }));
app.use(express.static(__dirname));

app.get('/health', (_req, res) => res.json({ ok: true, service: 'DeepMind AI' }));

app.post('/api/chat', async (req, res) => {
  if (!API_KEY) return res.status(503).json({ error: 'На сервере ещё не настроен ключ DeepSeek.' });
  const { messages, thinking = false } = req.body ?? {};
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 20) {
    return res.status(400).json({ error: 'Передай от 1 до 20 сообщений.' });
  }
  const cleanMessages = [];
  for (const m of messages) {
    if (!m || !['user', 'assistant'].includes(m.role) || typeof m.content !== 'string' || m.content.length > 6000) {
      return res.status(400).json({ error: 'Некорректный формат сообщения.' });
    }
    cleanMessages.push({ role: m.role, content: m.content });
  }
  try {
    const upstream = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'deepseek-flash',
        messages: [{ role: 'system', content: 'Ты — DeepMind AI, дружелюбный и полезный русскоязычный помощник. Отвечай ясно и безопасно.' }, ...cleanMessages],
        thinking: { type: thinking ? 'enabled' : 'disabled' },
        stream: false,
        max_tokens: 2000
      })
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error('DeepSeek API error:', upstream.status, data?.error?.message || 'unknown');
      return res.status(502).json({ error: 'DeepSeek не смог обработать запрос. Проверь API-аккаунт и настройки ключа.' });
    }
    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== 'string') return res.status(502).json({ error: 'ИИ вернул пустой ответ.' });
    res.json({ reply });
  } catch (err) {
    console.error('Request failed:', err.message);
    res.status(500).json({ error: 'Не удалось связаться с DeepSeek. Попробуй ещё раз.' });
  }
});

app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.listen(PORT, '0.0.0.0', () => console.log(`DeepMind AI listening on ${PORT}`));
