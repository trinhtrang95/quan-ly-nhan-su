import { useEffect, useState } from 'react';
import {
  getConfiguredDefaultPageSize,
  THEME_CONFIG_CHANGE_EVENT,
  ThemeConfig,
} from '../utils/themeManager';

export function useConfiguredPageSize(): [
  number,
  React.Dispatch<React.SetStateAction<number>>,
] {
  const [pageSize, setPageSize] = useState<number>(() =>
    getConfiguredDefaultPageSize()
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleConfigChange = (ev: Event) => {
      const custom = ev as CustomEvent<ThemeConfig>;
      const nextDefault =
        custom?.detail?.defaultPageSize ?? getConfiguredDefaultPageSize();
      setPageSize(nextDefault);
    };
    window.addEventListener(THEME_CONFIG_CHANGE_EVENT, handleConfigChange);
    return () => {
      window.removeEventListener(THEME_CONFIG_CHANGE_EVENT, handleConfigChange);
    };
  }, []);

  return [pageSize, setPageSize];
}
