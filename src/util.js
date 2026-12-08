export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];

