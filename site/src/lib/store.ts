// The visitor's choices (theme, language, framework) are kept in localStorage. Storage can be missing or blocked
// (private mode, a strict browser setting); then a choice simply lasts for the current page.

export function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Nothing to do: the choice is already applied to the page.
  }
}
