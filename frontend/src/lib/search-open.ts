/** The name of the "open the search box" signal. Kept apart so that asking for the box does not load it. */
export const OPEN_EVENT = 'carhub:search';

/** Opens the search box from anywhere (menu button, phone header, Ctrl/Cmd + K). */
export const openCommandPalette = () => window.dispatchEvent(new Event(OPEN_EVENT));
