import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

export type ToastType = 'info' | 'success' | 'alert';

interface ToastItem {
  id: number;
  title: string;
  message?: string;
  type: ToastType;
}

interface ToastContextValue {
  toast: (title: string, message?: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const idRef = useRef(0);

  const remove = useCallback((id: number) => {
    setItems((cur) => cur.filter((i) => i.id !== id));
  }, []);

  const toast = useCallback(
    (title: string, message?: string, type: ToastType = 'info') => {
      const id = ++idRef.current;
      setItems((cur) => [...cur, { id, title, message, type }]);
      setTimeout(() => remove(id), 4500);
    },
    [remove]
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="toast-rack">
        {items.map((t) => (
          <div
            key={t.id}
            className={
              'toast' + (t.type === 'success' ? ' toast-success' : t.type === 'alert' ? ' toast-alert' : '')
            }
          >
            <span>
              <i
                className={
                  'fa ' + (t.type === 'success' ? 'fa-check-circle' : t.type === 'alert' ? 'fa-exclamation-circle' : 'fa-info-circle')
                }
              />
            </span>
            <div style={{ flex: 1 }}>
              <div style={{ font: '700 12px var(--sans)' }}>{t.title}</div>
              {t.message ? <div style={{ fontSize: 10, color: 'var(--dim)' }}>{t.message}</div> : null}
            </div>
            <button className="toast-close" onClick={() => remove(t.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
