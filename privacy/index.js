import page from './policy.html';

export default {
  fetch(request) {
    const url = new URL(request.url);
    if (!['/', '/privacy', '/privacy/'].includes(url.pathname)) return new Response('Not found', { status: 404 });
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
    return new Response(request.method === 'HEAD' ? null : page, { headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff'
    } });
  }
};
