import "server-only";
import { randomInt } from "node:crypto";

// No look-alikes: 0 O 1 l I.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
export const TEMP_PASSWORD_LENGTH = 12;

/**
 * A temporary password for a person to pass on by hand: 12 characters without look-alikes
 * (about 70 bits). Its owner must change it at the next sign-in.
 */
export function generateTempPassword(): string {
  let out = "";
  for (let i = 0; i < TEMP_PASSWORD_LENGTH; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}
