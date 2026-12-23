// Keep multipart requests and binary responses small, including after gateway base64 encoding.
export const PQR_PART = 2 * 1024 * 1024;
export const PQR_LIMIT = 20 * 1024 * 1024;
