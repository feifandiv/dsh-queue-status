/**
 * Host half of the queue-status bundle; the Client module owns the rendering.
 * All data is fetched by the Client directly from the local queue proxy
 * (http://127.0.0.1:8788/__proxy/stats), so the Host needs no timer, no
 * storage, and no tool.
 */
export function apply() {}
