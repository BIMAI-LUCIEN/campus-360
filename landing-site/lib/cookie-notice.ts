export const COOKIE_NOTICE_KEY = "campus360.cookie-notice";

// Runs before the first paint, so the notice can be part of the server HTML
// (it no longer waits for the JavaScript) without flashing for returning visitors.
export const COOKIE_NOTICE_SCRIPT = `try{if(localStorage.getItem("${COOKIE_NOTICE_KEY}")==="seen")document.documentElement.dataset.cookieNotice="seen"}catch(e){}`;
