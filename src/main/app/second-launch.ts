/**
 * What another launch asks of the running app (Opensky linux.md). Where the desktop gives an app no
 * global shortcut (GNOME on Wayland), bind desktop shortcuts to `freedive --listen` (the hotkey: start,
 * or stop while running) and `freedive --stop` (end the session). A plain launch opens the window.
 */
export function secondLaunchAction(argv: readonly string[] | undefined): 'stop' | 'listen' | 'open' {
  if (argv?.includes('--stop')) return 'stop'
  if (argv?.includes('--listen')) return 'listen'
  return 'open'
}
