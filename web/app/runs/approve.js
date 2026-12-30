// Re-export so ./approve resolves from runs/ as well as runs/[id]/. Keeps the build green even if
// runs/page.js is edited to import it from here. The approve control itself lives in runs/[id]/approve.js.
export { default } from "./[id]/approve";
