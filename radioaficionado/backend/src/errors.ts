/** Error carrying the HTTP status and the machine-readable code of the API error body. */
export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    /** Extra fields of the error body. */
    public readonly detalle: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'HttpError';
  }
}
