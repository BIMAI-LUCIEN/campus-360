// Address of each main screen in the web app (app.campus360b.site). No import: also loaded by the tests.
const SECTION_PATHS = {
  home: '/',
  stages: '/stages',
  applications: '/candidatures',
  documents: '/creer',
  resources: '/ressources',
  explore: '/catalogue',
  library: '/bibliotheque',
  account: '/profil',
} as const;

export type WebSection = keyof typeof SECTION_PATHS;

export const pathForSection = (section: string): string =>
  (SECTION_PATHS as Record<string, string>)[section] ?? '/';

/** Unknown addresses open the home screen. */
export const sectionForPath = (pathname: string): WebSection => {
  const clean = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const found = Object.entries(SECTION_PATHS).find(([, path]) => path === clean);
  return (found?.[0] as WebSection | undefined) ?? 'home';
};
