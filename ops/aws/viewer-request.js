// CloudFront Function (cloudfront-js-2.0) on every request, before the cache.
// edge.tf puts the site's name where SITE_HOST is. tests/aws.test.mjs runs it.
var APEX = '${site_host}';
// Scanners looking for WordPress, PHP and secrets: refused before the bucket
// or the function is asked.
var PROBE = /^\/(wp-(admin|login|content|includes)|\.git\/|\.env|\.aws\/|phpmyadmin|xmlrpc\.php)|\.(php|aspx?|jsp|cgi)$/;

function query(request) {
  var pairs = [];
  for (var key in request.querystring) {
    var q = request.querystring[key];
    var values = q.multiValue ? q.multiValue : [q];
    for (var i = 0; i < values.length; i++) pairs.push(values[i].value === '' ? key : key + '=' + values[i].value);
  }
  return pairs.length ? '?' + pairs.join('&') : '';
}

function redirect(to) {
  return { statusCode: 308, statusDescription: 'Permanent Redirect', headers: { location: { value: to } } };
}

function handler(event) {
  var request = event.request;
  var uri = request.uri;
  var host = request.headers.host ? request.headers.host.value : '';
  if (host === 'www.' + APEX) return redirect('https://' + APEX + uri + query(request));
  if (PROBE.test(uri)) {
    return { statusCode: 403, statusDescription: 'Forbidden',
      headers: { 'content-type': { value: 'text/plain; charset=utf-8' } }, body: 'Forbidden\n' };
  }
  // For the function (handler.mjs): the name asked for and whether it is an MCP
  // client opening a stream, which CloudFront does not pass on. Whatever a
  // client sent is replaced.
  var accept = request.headers.accept ? request.headers.accept.value : '';
  var stream = accept.indexOf('text/event-stream') >= 0 && !/text\/html|application\/json/.test(accept);
  request.headers['x-ste-host'] = { value: host + (stream ? ' stream' : '') };
  // A page is a folder: /eventos is /eventos/. A name with a dot is a file, and
  // /mcp and /api/ are the function's.
  if (/^\/([^\/.]+\/)*[^\/.]+$/.test(uri) && uri !== '/mcp' && uri.indexOf('/api/') !== 0)
    return redirect(uri + '/' + query(request));
  if (uri !== '/mcp/' && uri.charAt(uri.length - 1) === '/') request.uri = uri + 'index.html';
  return request;
}
