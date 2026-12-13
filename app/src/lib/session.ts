// This tab may disallow storage. Mined bets can still be found on chain.
export function readSession(key: string): string | null {
  try {
    return window.sessionStorage.getItem(`zodiac.${key}`);
  } catch {
    return null;
  }
}

export function writeSession(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(`zodiac.${key}`);
    else window.sessionStorage.setItem(`zodiac.${key}`, value);
  } catch {
    // A storage error must never interrupt a transaction already sent to the wallet.
  }
}
