/** Runs before the first paint: the theme that was picked, or the system's; and word that scripts run, for what waits to be revealed. */
export const FIRST = `(function(d,t){try{t=localStorage.getItem('freedive-theme')}catch(e){}d.dataset.theme=t==='light'||t==='dark'?t:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';d.classList.add('js')})(document.documentElement)`
