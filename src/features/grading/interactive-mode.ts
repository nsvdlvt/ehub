export function isInteractiveMode(mode: string | null | undefined) {
  return mode === "interactive" || mode === "interactive_import" || mode === "interactive_manual";
}
