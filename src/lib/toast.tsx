import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ToastContext, type ToastType } from './useToast';
import Icon, { type IconName } from '../components/Icon';

interface ToastItem {
  id: number;
  title: string;
  message?: string;
  type: ToastType;
}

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
            <span className="toast-icon">
              <Icon name={(t.type === 'success' ? 'checkCircle' : t.type === 'alert' ? 'alertTriangle' : 'infoCircle') as IconName} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="toast-title">{t.title}</div>
              {t.message ? <div className="toast-msg">{t.message}</div> : null}
            </div>
            <button className="toast-close" onClick={() => remove(t.id)} aria-label="Dismiss" title="Dismiss">
              <Icon name="close" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
