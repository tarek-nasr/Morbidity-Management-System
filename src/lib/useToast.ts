import { createContext, useContext } from 'react';

export type ToastType = 'info' | 'success' | 'alert';

export interface ToastContextValue {
  toast: (title: string, message?: string, type?: ToastType) => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
