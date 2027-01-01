// Fonction serverless Vercel : récupère une page de recette côté serveur
// (remplace les proxies CORS publics, qui ne fonctionnent plus).
// Usage : GET /api/fetch?url=https://jow.fr/recipes/...

const MAX_BYTES = 3 * 1024 * 1024; // 3 Mo

// Refuse les adresses locales / privées (évite que la fonction serve de porte d'entrée vers un réseau interne)
function isForbiddenHost(hostname) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.)/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80')) return true;
  return false;
}

module.exports = async (req, res) => {
  const raw = req.query?.url;
  let target;
  try {
    target = new URL(raw);
  } catch (_) {
    return res.status(400).json({ error: 'Paramètre url invalide' });
  }
  if (!/^https?:$/.test(target.protocol) || isForbiddenHost(target.hostname)) {
    return res.status(400).json({ error: 'URL non autorisée' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const upstream = await fetch(target.href, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8'
      }
    });
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > MAX_BYTES) return res.status(413).json({ error: 'Page trop volumineuse' });

    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 's-maxage=3600');
    return res.status(upstream.status).send(buf);
  } catch (e) {
    return res.status(502).json({ error: 'Récupération impossible : ' + (e.name === 'AbortError' ? 'délai dépassé' : e.message) });
  } finally {
    clearTimeout(timer);
  }
};
