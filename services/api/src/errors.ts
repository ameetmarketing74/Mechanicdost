/** An expected failure. `code` is stable and translated by the clients. */
export class AppError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message = code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const notFound = () => new AppError(404, 'not_found');
export const forbidden = (code = 'forbidden') => new AppError(403, code);
export const conflict = (code: string) => new AppError(409, code);
export const gone = () => new AppError(410, 'link_expired');
export const unavailable = (code: string) => new AppError(503, code);
export const invalid = (code: string) => new AppError(422, code);
