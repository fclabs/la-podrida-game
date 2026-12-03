// Spanish first names for the AI seats. A game takes distinct names from this list, chosen from
// its seed, so the same game always shows the same names.
import { createHash } from 'node:crypto';

export const AI_NAMES: readonly string[] = [
  'Alejandro',
  'Valentina',
  'Mateo',
  'Camila',
  'Santiago',
  'Lucía',
  'Joaquín',
  'Sofía',
  'Nicolás',
  'Martina',
  'Facundo',
  'Julieta',
  'Tomás',
  'Agustina',
  'Ignacio',
  'Florencia',
  'Bautista',
  'Catalina',
  'Lautaro',
  'Milagros',
  'Emiliano',
  'Rocío',
  'Gonzalo',
  'Carolina',
  'Rodrigo',
  'Paula',
  'Federico',
  'Mariana',
  'Ramiro',
  'Inés',
];

/**
 * `count` distinct names from `AI_NAMES`, in an order set by `seed`, none equal (ignoring case)
 * to `taken` (the human's name).
 */
export function pickAiNames(seed: string, count: number, taken: string): string[] {
  const takenKey = taken.trim().toLowerCase();
  const pool = AI_NAMES.filter((n) => n.toLowerCase() !== takenKey);
  const keyed = pool.map((name) => ({
    name,
    key: createHash('sha256').update(`${seed}:${name}`).digest('hex'),
  }));
  keyed.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return keyed.slice(0, count).map((k) => k.name);
}
