import { ref } from 'vue';

export type StudioTheme = 'lightning' | 'moonshadow' | 'daylight';

const STORAGE_KEY = 'vision-studio-theme-v2';

function loadInitialTheme(): StudioTheme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'lightning' || saved === 'moonshadow' || saved === 'daylight') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'lightning';
}

const currentTheme = ref<StudioTheme>(loadInitialTheme());

function applyThemeToDom(theme: StudioTheme) {
  const html = document.documentElement;
  html.setAttribute('data-theme', theme);
  if (theme === 'moonshadow') {
    html.classList.add('dark');
  } else {
    html.classList.remove('dark');
  }
}

// Apply immediately on module load to avoid flash
applyThemeToDom(currentTheme.value);

export function useTheme() {
  function setTheme(theme: StudioTheme) {
    currentTheme.value = theme;
    applyThemeToDom(theme);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }

  return {
    theme: currentTheme,
    setTheme
  };
}
