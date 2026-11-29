/**
 * What goes into the request log for a URL: no query string (image URLs carry ?token=<jwt>) and the share
 * secret replaced, because for public viewers the token is part of the path.
 */
export function redactUrl(url: string): string {
  return url.split('?')[0].replace(/(\/public\/)[^/]+/, '$1[redacted]');
}
