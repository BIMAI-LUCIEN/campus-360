import { NavbarClient } from "./navbar-client";

// Never read the session here: it would make every public page render on each visit.
// The browser asks /api/session after the page is displayed.
export function Navbar() {
  return <NavbarClient />;
}
