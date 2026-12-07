/**
 * The twelve zodiac signs. They are the symbols on the reels.
 *
 * The id of a sign is its position in the zodiac year, from 0 (Aries) to 11 (Pisces).
 * The elements repeat in the order fire, earth, air, water. Thus the element of a sign is `id % 4`.
 * The Solidity contract uses the same ids.
 */

export type Element = "fire" | "earth" | "air" | "water";

export const ELEMENTS: readonly Element[] = ["fire", "earth", "air", "water"];

export interface ZodiacSign {
  id: number;
  key: string;
  name: string;
  /** Unicode glyph. Add U+FE0E to show it as text, not as an emoji. */
  glyph: string;
  element: Element;
  dates: string;
  ruler: string;
  /** Main color for the sign, as a hex number for PixiJS. */
  color: number;
}

const raw: Array<Omit<ZodiacSign, "id" | "element">> = [
  { key: "aries", name: "Aries", glyph: "♈", dates: "Mar 21 - Apr 19", ruler: "Mars", color: 0xff5a4e },
  { key: "taurus", name: "Taurus", glyph: "♉", dates: "Apr 20 - May 20", ruler: "Venus", color: 0x7bd88f },
  { key: "gemini", name: "Gemini", glyph: "♊", dates: "May 21 - Jun 20", ruler: "Mercury", color: 0xf7e26b },
  { key: "cancer", name: "Cancer", glyph: "♋", dates: "Jun 21 - Jul 22", ruler: "Moon", color: 0x9ad0ff },
  { key: "leo", name: "Leo", glyph: "♌", dates: "Jul 23 - Aug 22", ruler: "Sun", color: 0xffb627 },
  { key: "virgo", name: "Virgo", glyph: "♍", dates: "Aug 23 - Sep 22", ruler: "Mercury", color: 0xb5e48c },
  { key: "libra", name: "Libra", glyph: "♎", dates: "Sep 23 - Oct 22", ruler: "Venus", color: 0xf4a6d7 },
  { key: "scorpio", name: "Scorpio", glyph: "♏", dates: "Oct 23 - Nov 21", ruler: "Pluto", color: 0x5e60ce },
  { key: "sagittarius", name: "Sagittarius", glyph: "♐", dates: "Nov 22 - Dec 21", ruler: "Jupiter", color: 0xff7b00 },
  { key: "capricorn", name: "Capricorn", glyph: "♑", dates: "Dec 22 - Jan 19", ruler: "Saturn", color: 0x8d99ae },
  { key: "aquarius", name: "Aquarius", glyph: "♒", dates: "Jan 20 - Feb 18", ruler: "Uranus", color: 0x4cc9f0 },
  { key: "pisces", name: "Pisces", glyph: "♓", dates: "Feb 19 - Mar 20", ruler: "Neptune", color: 0x48bfe3 },
];

export const SIGNS: readonly ZodiacSign[] = raw.map((s, id) => ({
  ...s,
  id,
  element: ELEMENTS[id % 4],
}));

export const SIGN_COUNT = SIGNS.length;

export function elementOf(signId: number): Element {
  return ELEMENTS[signId % 4];
}

export const ELEMENT_COLORS: Record<Element, number> = {
  fire: 0xff6b35,
  earth: 0x8ac926,
  air: 0xf9f871,
  water: 0x4ea8de,
};

export const ELEMENT_GLYPHS: Record<Element, string> = {
  fire: "\u{1F702}",
  earth: "\u{1F703}",
  air: "\u{1F701}",
  water: "\u{1F704}",
};
