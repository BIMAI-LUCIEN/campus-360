// The app's windows are phone sheets: on a computer they would stretch over the whole screen.
// This finds the card of each open window and marks it; public/index.html gives it a width.
const WIDE_SCREEN = 1024;
const SHEET_WIDTH = 720;

const isCard = (element: Element): boolean => {
  const { backgroundColor, backgroundImage } = getComputedStyle(element);
  // "rgb(...)" is solid; "rgba(...)" is the dimmed backdrop or nothing at all.
  return backgroundColor.startsWith('rgb(') || backgroundImage !== 'none';
};

const markCards = (parent: Element) => {
  for (const child of Array.from(parent.children)) {
    if (!isCard(child)) markCards(child);
    else if (child.getBoundingClientRect().width > SHEET_WIDTH) child.setAttribute('data-web-sheet', '');
  }
};

/** Full-screen windows are centred too, except those showing a page (PDF reader, previews). */
export const centerSheetsOnWideScreens = (): void => {
  let queued = false;
  const run = () => {
    queued = false;
    if (window.innerWidth < WIDE_SCREEN) return;
    document.querySelectorAll('[aria-modal="true"]').forEach((dialog) => {
      if (!isCard(dialog)) markCards(dialog);
      else dialog.toggleAttribute('data-web-sheet', !dialog.querySelector('iframe'));
    });
  };
  new MutationObserver(() => {
    if (queued || !document.querySelector('[aria-modal="true"]')) return;
    queued = true;
    requestAnimationFrame(run);
  }).observe(document.body, { childList: true, subtree: true });
};
